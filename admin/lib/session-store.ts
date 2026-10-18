import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import Redis from 'ioredis';

export type SessionUser = {
  id: string;
  name: string;
  role: string;
  status: string;
};
export type StoredSession = {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
  expiresAt: number;
  /** Last time the backend confirmed this is still an active administrator. */
  verifiedAt: number;
};

export interface SessionStore {
  get(id: string): Promise<StoredSession | undefined>;
  set(id: string, session: StoredSession): Promise<void>;
  delete(id: string): Promise<void>;
  /** Cross-process lock so only one refresh-token rotation runs per session. */
  lock(id: string, ttlMs: number): Promise<(() => Promise<void>) | null>;
}

const MEMORY_CAPACITY = 10_000;

/** Development and tests only: sessions end when the process restarts. */
export class MemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, StoredSession>();
  private readonly locks = new Set<string>();

  async get(id: string) {
    const session = this.sessions.get(id);
    return session ? { ...session } : undefined;
  }

  async set(id: string, session: StoredSession) {
    for (const [key, value] of this.sessions)
      if (value.expiresAt <= Date.now()) this.sessions.delete(key);
    if (!this.sessions.has(id) && this.sessions.size >= MEMORY_CAPACITY)
      throw new Error('Session capacity reached');
    this.sessions.set(id, { ...session });
  }

  async delete(id: string) {
    this.sessions.delete(id);
  }

  async lock(id: string) {
    if (this.locks.has(id)) return null;
    this.locks.add(id);
    return async () => {
      this.locks.delete(id);
    };
  }
}

const RELEASE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;

/**
 * Shared across dashboard replicas and restarts. Session ids are hashed in
 * key names, and the stored tokens are encrypted with AES-256-GCM.
 */
export class RedisSessionStore implements SessionStore {
  private readonly key: Buffer;

  constructor(
    private readonly redis: Pick<Redis, 'get' | 'set' | 'del' | 'eval'>,
    secret: string,
  ) {
    this.key = createHash('sha256').update(secret).digest();
  }

  private name(id: string, suffix = '') {
    return `admin:session:${createHash('sha256').update(id).digest('hex')}${suffix}`;
  }

  private seal(session: StoredSession): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([
      cipher.update(JSON.stringify(session), 'utf8'),
      cipher.final(),
    ]);
    return [iv, cipher.getAuthTag(), body]
      .map(part => part.toString('base64'))
      .join('.');
  }

  private open(value: string): StoredSession | undefined {
    try {
      const [iv, tag, body] = value
        .split('.')
        .map(part => Buffer.from(part, 'base64'));
      const decipher = createDecipheriv('aes-256-gcm', this.key, iv!);
      decipher.setAuthTag(tag!);
      return JSON.parse(
        Buffer.concat([decipher.update(body!), decipher.final()]).toString(
          'utf8',
        ),
      ) as StoredSession;
    } catch {
      return undefined;
    }
  }

  async get(id: string) {
    const value = await this.redis.get(this.name(id));
    return value ? this.open(value) : undefined;
  }

  async set(id: string, session: StoredSession) {
    const ttl = Math.max(1, session.expiresAt - Date.now());
    await this.redis.set(this.name(id), this.seal(session), 'PX', ttl);
  }

  async delete(id: string) {
    await this.redis.del(this.name(id));
  }

  async lock(id: string, ttlMs: number) {
    const token = randomBytes(16).toString('hex');
    const key = this.name(id, ':lock');
    if ((await this.redis.set(key, token, 'PX', ttlMs, 'NX')) !== 'OK')
      return null;
    return async () => {
      await this.redis.eval(RELEASE, 1, key, token);
    };
  }
}

const globalStore = globalThis as typeof globalThis & {
  airmaxSessionStore?: SessionStore;
};

/** Production requires Redis so sessions survive deploys and scale out. */
export function createSessionStore(
  environment: Record<string, string | undefined> = process.env,
): SessionStore {
  const url = environment.ADMIN_SESSION_REDIS_URL?.trim();
  if (!url) {
    if (environment.NODE_ENV === 'production')
      throw new Error(
        'ADMIN_SESSION_REDIS_URL must be configured in production',
      );
    return new MemorySessionStore();
  }
  const secret = environment.ADMIN_SESSION_SECRET ?? '';
  if (secret.length < 32)
    throw new Error('ADMIN_SESSION_SECRET must be at least 32 characters');
  if (environment.NODE_ENV === 'production' && !url.startsWith('rediss://'))
    throw new Error('ADMIN_SESSION_REDIS_URL must use rediss:// in production');
  return new RedisSessionStore(
    new Redis(url, { maxRetriesPerRequest: 2, connectTimeout: 5_000 }),
    secret,
  );
}

export function sessionStore(): SessionStore {
  return (globalStore.airmaxSessionStore ??= createSessionStore());
}
