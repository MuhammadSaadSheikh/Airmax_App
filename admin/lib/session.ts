import { randomBytes } from 'node:crypto';
import { ApiError, backend } from './backend';

type User = { id: string; name: string; role: string; status: string };
type Tokens = { accessToken: string; refreshToken: string; user: User };
type Session = Tokens & { expiresAt: number; refreshing?: Promise<void> };
// One server process owns sessions. Restarting it invalidates all sessions.
const globalStore = globalThis as typeof globalThis & {
  airmaxSessions?: Map<string, Session>;
};
const sessions = (globalStore.airmaxSessions ??= new Map<string, Session>());
export const SESSION_COOKIE = 'airmax_session';
export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 8 * 60 * 60,
};
function assertAdmin(tokens: Tokens) {
  if (
    !tokens?.accessToken ||
    !tokens.refreshToken ||
    tokens.user?.role !== 'ADMIN' ||
    tokens.user.status !== 'ACTIVE'
  )
    throw new ApiError(403, 'An active administrator account is required');
}
export function getSession(id?: string) {
  const session = id ? sessions.get(id) : undefined;
  if (!session || session.expiresAt <= Date.now()) {
    if (id) sessions.delete(id);
    throw new ApiError(401, 'Please sign in again');
  }
  return session;
}
export async function login(identifier: string, password: string) {
  const { data } = await backend<Tokens>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
  try {
    assertAdmin(data);
  } catch (error) {
    if (data?.refreshToken)
      await backend('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: data.refreshToken }),
      }).catch(() => undefined);
    throw error;
  }
  for (const [id, session] of sessions)
    if (session.expiresAt <= Date.now()) sessions.delete(id);
  if (sessions.size >= 10000)
    throw new ApiError(503, 'Session capacity reached');
  const id = randomBytes(32).toString('hex');
  sessions.set(id, {
    ...data,
    expiresAt: Date.now() + cookieOptions.maxAge * 1000,
  });
  return id;
}
async function authenticated<T>(id: string, path: string, init?: RequestInit) {
  const session = getSession(id);
  const attemptedToken = session.accessToken;
  try {
    return await backend<T>(path, init, attemptedToken);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
  }
  // Concurrent requests share rotation; a late 401 reuses the newly issued token.
  if (session.accessToken === attemptedToken) {
    session.refreshing ??= (async () => {
      try {
        const { data } = await backend<Tokens>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
        assertAdmin(data);
        Object.assign(session, data);
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        )
          sessions.delete(id);
        throw error;
      }
    })().finally(() => {
      session.refreshing = undefined;
    });
    await session.refreshing;
  }
  getSession(id);
  return backend<T>(path, init, session.accessToken);
}
export async function adminRequest<T>(
  id: string,
  path: string,
  init?: RequestInit,
) {
  const { data: user } = await authenticated<User>(id, '/users/me');
  if (user.role !== 'ADMIN' || user.status !== 'ACTIVE') {
    sessions.delete(id);
    throw new ApiError(403, 'Administrator access required');
  }
  return authenticated<T>(id, path, init);
}
export async function logout(id?: string) {
  const session = id ? sessions.get(id) : undefined;
  if (id) sessions.delete(id);
  if (session) {
    await session.refreshing?.catch(() => undefined);
    await backend('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
  }
}
