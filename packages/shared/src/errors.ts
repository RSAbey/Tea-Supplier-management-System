/** Stable error codes. Clients translate the code and never show the raw message. */
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'NOT_SIGNED_IN',
  'WRONG_SIGN_IN',
  'TOO_MANY_ATTEMPTS',
  'TEMPORARY_PASSWORD_EXPIRED',
  'PASSWORD_CHANGE_REQUIRED',
  'WRONG_PASSWORD',
  'PASSWORD_IS_NIC',
  'NOT_ALLOWED',
  'NOT_FOUND',
  'ALREADY_EXISTS',
  'WRONG_FACTORY',
  'NOT_ON_YOUR_ROUND',
  'TOO_LATE',
  'ALREADY_WEIGHED',
  'ALREADY_CONFIRMED',
  'CHANGED_SINCE_VIEWED',
  'DEDUCTIONS_TOO_LARGE',
  'REASON_REQUIRED',
  'CHOOSE_A_READING',
  'PRICE_ALREADY_IN_FORCE',
  'NO_COLLECTOR',
  'ALREADY_REQUESTED',
  'COLLECTOR_ON_THE_WAY',
  'LOAD_LIST_CHANGED',
  'TRIP_ALREADY_STARTED',
  'NO_ACTIVE_TRIP',
  'STOPS_LEFT',
  'IDEMPOTENCY_KEY_REQUIRED',
  'SERVER_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  fields?: Record<string, string>;
  requestId: string;
}
