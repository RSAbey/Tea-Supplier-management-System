import type { ApiErrorBody, ErrorCode } from '@tea/shared';

export class RequestError extends Error {
  constructor(
    readonly code: ErrorCode | 'OFFLINE',
    readonly fields: Record<string, string> = {},
  ) {
    super(code);
  }
}

async function send<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch {
    throw new RequestError('OFFLINE');
  }
  if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;
  const error = (await response.json().catch(() => null)) as ApiErrorBody | null;
  throw new RequestError(error?.code ?? 'SERVER_ERROR', error?.fields);
}

type Query = Record<string, string | number | null | undefined>;
const withQuery = (path: string, query: Query = {}) => {
  const set = Object.entries(query).flatMap(([k, v]) => (v == null || v === '' ? [] : [[k, String(v)]]));
  return set.length ? `${path}?${new URLSearchParams(set)}` : path;
};

export const api = {
  get: <T>(path: string, query?: Query) => send<T>('GET', withQuery(path, query)),
  post: <T>(path: string, body: unknown = {}, headers?: Record<string, string>) => send<T>('POST', path, body, headers),
  put: <T>(path: string, body: unknown) => send<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => send<T>('PATCH', path, body),
};
