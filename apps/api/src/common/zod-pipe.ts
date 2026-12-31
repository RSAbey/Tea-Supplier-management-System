import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { ApiError } from './api-error.ts';

export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const parsed = this.schema.safeParse(value);
    if (parsed.success) return parsed.data;
    const fields = Object.fromEntries(
      parsed.error.issues.map((issue) => [issue.path.join('.') || 'body', issue.message]),
    );
    throw new ApiError(400, 'VALIDATION_FAILED', 'Check the details and try again', fields);
  }
}

export const idPipe = new ZodPipe(z.string().regex(/^[0-9a-f]{24}$/));
