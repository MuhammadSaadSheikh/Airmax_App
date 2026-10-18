import { randomBytes } from 'node:crypto';
import { ApiError, backend } from './backend';
import {
  sessionStore,
  type SessionUser,
  type StoredSession,
} from './session-store';

type Tokens = { accessToken: string; refreshToken: string; user: SessionUser };
export const SESSION_COOKIE = 'airmax_session';
export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 8 * 60 * 60,
};
/** How long a confirmed administrator role is trusted before re-checking. */
export const ROLE_RECHECK_MS = 60_000;
const REFRESH_LOCK_MS = 10_000;
const REFRESH_WAIT_MS = 5_000;

// Concurrent requests in this process share one rotation per session.
const inFlight = new Map<string, Promise<void>>();

function assertAdmin(tokens: Tokens) {
  if (
    !tokens?.accessToken ||
    !tokens.refreshToken ||
    tokens.user?.role !== 'ADMIN' ||
    tokens.user.status !== 'ACTIVE'
  )
    throw new ApiError(403, 'An active administrator account is required');
}

export async function getSession(id?: string): Promise<StoredSession> {
  const session = id ? await sessionStore().get(id) : undefined;
  if (!session || session.expiresAt <= Date.now()) {
    if (id) await sessionStore().delete(id);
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
  const id = randomBytes(32).toString('hex');
  try {
    await sessionStore().set(id, {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
      expiresAt: Date.now() + cookieOptions.maxAge * 1000,
      verifiedAt: Date.now(),
    });
  } catch {
    throw new ApiError(503, 'Sessions are unavailable. Please retry.');
  }
  return id;
}

async function rotate(id: string, attemptedToken: string) {
  const store = sessionStore();
  const release = await store.lock(id, REFRESH_LOCK_MS);
  if (!release) {
    // Another dashboard replica is rotating; wait for its new token.
    const deadline = Date.now() + REFRESH_WAIT_MS;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 100));
      const current = await getSession(id);
      if (current.accessToken !== attemptedToken) return;
    }
    throw new ApiError(503, 'Session refresh timed out. Please retry.');
  }
  try {
    const session = await getSession(id);
    if (session.accessToken !== attemptedToken) return;
    const { data } = await backend<Tokens>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    assertAdmin(data);
    await store.set(id, {
      ...session,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
      verifiedAt: Date.now(),
    });
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.status === 403)
    )
      await store.delete(id);
    throw error;
  } finally {
    await release();
  }
}

async function authenticated<T>(id: string, path: string, init?: RequestInit) {
  const attemptedToken = (await getSession(id)).accessToken;
  try {
    return await backend<T>(path, init, attemptedToken);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
  }
  let pending = inFlight.get(id);
  if (!pending) {
    pending = rotate(id, attemptedToken).finally(() => inFlight.delete(id));
    inFlight.set(id, pending);
  }
  await pending;
  const session = await getSession(id);
  return backend<T>(path, init, session.accessToken);
}

/**
 * The API enforces roles on every request; this periodic check additionally
 * ends a dashboard session promptly when an administrator is demoted.
 */
export async function adminRequest<T>(
  id: string,
  path: string,
  init?: RequestInit,
) {
  const session = await getSession(id);
  if (Date.now() - session.verifiedAt >= ROLE_RECHECK_MS) {
    const { data: user } = await authenticated<SessionUser>(id, '/users/me');
    if (user.role !== 'ADMIN' || user.status !== 'ACTIVE') {
      await sessionStore().delete(id);
      throw new ApiError(403, 'Administrator access required');
    }
    const latest = await getSession(id);
    await sessionStore().set(id, { ...latest, user, verifiedAt: Date.now() });
  }
  return authenticated<T>(id, path, init);
}

export async function logout(id?: string) {
  const session = id ? await sessionStore().get(id) : undefined;
  if (id) {
    await inFlight.get(id)?.catch(() => undefined);
    await sessionStore().delete(id);
  }
  if (session) {
    await backend('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
  }
}
