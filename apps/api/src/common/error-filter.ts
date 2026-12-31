import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { WeightError, type ApiErrorBody } from '@tea/shared';
import type { Response } from 'express';
import { mongo } from 'mongoose';
import { ApiError } from './api-error.ts';

export const isDuplicateKey = (error: unknown): error is mongo.MongoServerError =>
  error instanceof mongo.MongoServerError && error.code === 11000;

/** Turns every failure into the one error shape, and keeps internal details in the log. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(error: unknown, host: ArgumentsHost): void {
    const requestId = randomUUID();
    const { status, ...body } = this.describe(error);
    if (status >= 500) {
      // Driver messages can quote documents (NIC, phone), so only the stack frames are logged.
      const stack = error instanceof Error ? error.stack?.split('\n').filter((l) => /^\s+at /.test(l)) : [];
      const name = error instanceof Error ? error.name : typeof error;
      this.logger.error(`${requestId} ${name}\n${stack?.join('\n')}`);
    }
    host.switchToHttp().getResponse<Response>().status(status).json({ ...body, requestId });
  }

  private describe(error: unknown): { status: number } & Omit<ApiErrorBody, 'requestId'> {
    if (error instanceof ApiError) {
      const { status, code, message, fields } = error;
      return { status, code, message, ...(fields && { fields }) };
    }
    if (error instanceof WeightError) {
      return { status: 422, code: 'DEDUCTIONS_TOO_LARGE', message: error.message };
    }
    if (isDuplicateKey(error)) {
      const field = Object.keys(error['keyPattern'] ?? {})[0];
      const fields = field ? { fields: { [field]: 'Already in use' } } : {};
      return { status: 409, code: 'ALREADY_EXISTS', message: 'Already registered', ...fields };
    }
    if (error instanceof HttpException && error.getStatus() < 500) {
      const status = error.getStatus();
      return status === 404
        ? { status, code: 'NOT_FOUND', message: 'Not found' }
        : { status, code: 'VALIDATION_FAILED', message: 'The request could not be read' };
    }
    return { status: 500, code: 'SERVER_ERROR', message: 'Something went wrong' };
  }
}
