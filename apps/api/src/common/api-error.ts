import type { ErrorCode } from '@tea/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError(404, 'NOT_FOUND', `${what} was not found`);
export const notAllowed = () => new ApiError(403, 'NOT_ALLOWED', 'You cannot do this');
