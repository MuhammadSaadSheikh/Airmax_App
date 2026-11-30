import { ExecutionContext, Logger } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { createHash } from 'node:crypto';
import { loadSecurityConfig } from '../../config/security.config';
import type { RedisService } from '../../redis/redis.service';
import { AUTH_RATE_LIMITS, AUTH_THROTTLER_NAME } from './auth-rate-limits';

/** Registered once in AppModule so each request is counted once per throttler. */
export const GLOBAL_THROTTLER_GUARD = {
  provide: APP_GUARD,
  useClass: ThrottlerGuard,
};

export const DEFAULT_RATE_LIMIT = { ttl: 60_000, limit: 120 } as const;

// Fixed window counter plus a separate block key, atomically in one round trip.
const INCREMENT_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then return {hits, ttl, 1, blocked} end
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return {hits, ttl, 1, tonumber(ARGV[3])}
end
return {hits, ttl, 0, 0}
`;

/**
 * Shares rate-limit counters across API replicas. If Redis is unreachable,
 * authentication limits fail closed and general limits fail open, so a Redis
 * outage cannot open brute-force access but does not take down the API.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger('Throttler');

  constructor(private readonly redis: Pick<RedisService, 'eval'>) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ) {
    const base = `throttle:${throttlerName}:${key}`;
    try {
      const [hits, ttlMs, blocked, blockMs] = (await this.redis.eval(
        INCREMENT_SCRIPT,
        2,
        base,
        `${base}:blocked`,
        String(ttl),
        String(limit),
        String(blockDuration > 0 ? blockDuration : ttl),
      )) as [number, number, number, number];
      return {
        totalHits: Number(hits),
        timeToExpire: Math.max(0, Math.ceil(Number(ttlMs) / 1_000)),
        isBlocked: Number(blocked) === 1,
        timeToBlockExpire: Math.max(0, Math.ceil(Number(blockMs) / 1_000)),
      };
    } catch {
      this.logger.warn(
        JSON.stringify({ event: 'throttle.storage_failed', throttlerName }),
      );
      const failClosed = throttlerName === AUTH_THROTTLER_NAME;
      const seconds = Math.ceil(ttl / 1_000);
      return {
        totalHits: failClosed ? limit + 1 : 0,
        timeToExpire: seconds,
        isBlocked: failClosed,
        timeToBlockExpire: failClosed ? seconds : 0,
      };
    }
  }
}

type TrackedRequest = {
  ip?: string;
  headers?: { authorization?: string };
  body?: unknown;
};

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex').slice(0, 32);

function clientIp(request: TrackedRequest): string {
  return request.ip ?? 'unknown';
}

/** Per account and IP, so a shared server IP (the admin dashboard) is not one bucket. */
export function authTracker(request: TrackedRequest): string {
  const body =
    request.body && typeof request.body === 'object'
      ? (request.body as Record<string, unknown>)
      : {};
  const identity = [body.identifier, body.phone].find(
    value => typeof value === 'string' && value.trim(),
  ) as string | undefined;
  const ip = clientIp(request);
  return identity ? `${ip}:${digest(identity.trim().toLowerCase())}` : ip;
}

/** Authenticated callers are limited per user; anonymous callers per IP. */
export function createDefaultTracker(jwt: JwtService, config: ConfigService) {
  const security = loadSecurityConfig(config);
  return async (request: TrackedRequest): Promise<string> => {
    const token = request.headers?.authorization?.replace(/^Bearer\s+/i, '');
    if (token) {
      try {
        const payload = await jwt.verifyAsync<{
          sub?: string;
          tokenType?: string;
        }>(token, {
          secret: security.accessTokenSecret,
          issuer: security.jwtIssuer,
          audience: security.jwtAudience,
          algorithms: ['HS256'],
        });
        if (payload.tokenType === 'access' && payload.sub)
          return `user:${payload.sub}`;
      } catch {
        // Fall through: an invalid token is limited like an anonymous caller.
      }
    }
    return `ip:${clientIp(request)}`;
  };
}

/** Only routes that declare an auth limit (@Throttle({ auth })) use that bucket. */
export function hasAuthLimit(context: ExecutionContext): boolean {
  return (
    Reflect.getMetadata(
      `THROTTLER:LIMIT${AUTH_THROTTLER_NAME}`,
      context.getHandler(),
    ) !== undefined
  );
}

export function createThrottlerOptions(
  redis: RedisService,
  jwt: JwtService,
  config: ConfigService,
): ThrottlerModuleOptions {
  return {
    storage: new RedisThrottlerStorage(redis),
    throttlers: [
      {
        name: 'default',
        ...DEFAULT_RATE_LIMIT,
        getTracker: createDefaultTracker(jwt, config),
      },
      {
        name: AUTH_THROTTLER_NAME,
        ttl: AUTH_RATE_LIMITS.login.ttl,
        limit: AUTH_RATE_LIMITS.login.limit,
        skipIf: context => !hasAuthLimit(context),
        getTracker: authTracker,
      },
    ],
  };
}
