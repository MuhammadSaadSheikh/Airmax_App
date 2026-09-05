import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(config: ConfigService) {
    super(config.getOrThrow<string>('REDIS_URL'), {
      connectTimeout: 5_000,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      retryStrategy: attempts =>
        attempts <= 5 ? Math.min(attempts * 200, 2_000) : null,
    });
    this.on('error', error => {
      this.logger.warn(
        JSON.stringify({
          event: 'redis.connection_failed',
          error: error.name,
        }),
      );
    });
  }

  async onModuleDestroy() {
    if (this.status === 'end') return;
    await this.quit().catch(() => this.disconnect(false));
  }
}
