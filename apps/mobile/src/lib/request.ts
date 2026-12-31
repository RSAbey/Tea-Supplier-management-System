import type { ApiErrorBody, ErrorCode } from '@tea/shared';

export class RequestError extends Error {
  constructor(
    readonly code: ErrorCode | 'OFFLINE',
    readonly fields: Record<string, string> = {},
  ) {
    super(code);
  }
}

/** The same request may work later, so nothing should be thrown away. */
const TEMPORARY = new Set(['OFFLINE', 'SERVER_ERROR', 'NOT_SIGNED_IN', 'PASSWORD_CHANGE_REQUIRED', 'TOO_MANY_ATTEMPTS']);
export const isTemporary = (error: unknown): boolean => !(error instanceof RequestError) || TEMPORARY.has(error.code);

/** On a weak signal a request can hang for minutes. After this, it counts as no signal. */
const TIMEOUT_MS = 20_000;

export interface RequestOptions {
  token?: string | undefined;
  body?: unknown;
  headers?: Record<string, string>;
}

export async function request<T>(base: string, method: 'GET' | 'POST', path: string, { token, body, headers }: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${base}/api/v1${path}`, {
      method,
      signal: controller.signal,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (response.ok) return (text ? JSON.parse(text) : undefined) as T;
    // Something between the phone and the API may answer with a page of its own.
    let error: Partial<ApiErrorBody> = {};
    try {
      error = JSON.parse(text) as ApiErrorBody;
    } catch {}
    throw new RequestError(error.code ?? 'SERVER_ERROR', error.fields);
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(error instanceof SyntaxError ? 'SERVER_ERROR' : 'OFFLINE');
  } finally {
    clearTimeout(timer);
  }
}
