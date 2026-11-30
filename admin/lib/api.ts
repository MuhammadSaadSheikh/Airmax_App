import type { Envelope } from './backend';
export async function api<T>(
  path: string,
  init?: RequestInit,
): Promise<Envelope<T>> {
  const response = await fetch(`/api/backend${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init?.headers as Record<string, string> | undefined),
      'Content-Type': 'application/json',
    },
  });
  const body = await response.json();
  // 403 can be a business rule refusal; only a lost session needs sign-in.
  if (response.status === 401) {
    window.location.assign('/login');
    throw new Error('Administrator sign-in required');
  }
  if (!response.ok)
    throw new Error(body.errors?.[0]?.message ?? 'Request failed');
  return body;
}
