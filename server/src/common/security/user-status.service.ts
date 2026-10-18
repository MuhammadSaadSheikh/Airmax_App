import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { Role, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';

export type UserAccessState = { role: Role; status: UserStatus };

const CACHE_TTL_SECONDS = 30;
const cacheKey = (userId: string) => `auth:user-state:${userId}`;

/**
 * Current role and status for access-token checks. Tokens carry the role and
 * status at issue time; this lets suspension or a role change take effect
 * within CACHE_TTL_SECONDS (immediately when invalidate() is called).
 */
@Injectable()
export class UserStatusService {
  private readonly logger = new Logger(UserStatusService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async get(userId: string): Promise<UserAccessState | null> {
    const cached = await this.redis.get(cacheKey(userId)).catch(() => null);
    if (cached) {
      try {
        return JSON.parse(cached) as UserAccessState;
      } catch {
        // Corrupt entry: fall through to the database.
      }
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, status: true },
    });
    if (user) {
      await this.redis
        .set(cacheKey(userId), JSON.stringify(user), 'EX', CACHE_TTL_SECONDS)
        .catch(() => this.warn());
    }
    return user;
  }

  async invalidate(userId: string): Promise<void> {
    await this.redis.del(cacheKey(userId)).catch(() => this.warn());
  }

  private warn() {
    this.logger.warn(JSON.stringify({ event: 'auth.user_state_cache_failed' }));
  }
}

@Global()
@Module({ providers: [UserStatusService], exports: [UserStatusService] })
export class UserStatusModule {}
