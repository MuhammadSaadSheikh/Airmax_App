import { resolveAirmaxApiUrl } from './config';

export type Envelope<T> = {
  data: T;
  meta: {
    requestId?: string;
    pagination?: { nextCursor: string | null; hasMore: boolean };
  };
  errors?: { message: string; code: string }[];
};
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function backend<T>(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<Envelope<T>> {
  let response: Response;
  try {
    response = await fetch(`${resolveAirmaxApiUrl()}${path}`, {
      ...init,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      // Caller headers first, so they can never replace auth or request id.
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        'Content-Type': 'application/json',
        'X-Request-Id': crypto.randomUUID(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    throw new ApiError(503, 'The API is unavailable. Please retry.');
  }
  if (response.status === 204) return { data: undefined as T, meta: {} };
  let body: Envelope<T>;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(502, 'Invalid API response');
  }
  if (!response.ok)
    throw new ApiError(
      response.status,
      response.status >= 500
        ? 'The API is unavailable. Please retry.'
        : (body.errors?.[0]?.message ?? 'Request failed'),
    );
  if (!body || !('data' in body) || !body.meta)
    throw new ApiError(502, 'Invalid API response');
  return body;
}
