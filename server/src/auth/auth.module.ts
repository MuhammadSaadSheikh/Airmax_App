import { Module } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import {
  AUTH_THROTTLER_NAME,
  AUTH_RATE_LIMITS,
} from '../common/security/auth-rate-limits';
import { ExternalModule } from '../integrations/external/external.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    ExternalModule,
    ThrottlerModule.forRoot([
      {
        name: AUTH_THROTTLER_NAME,
        ttl: AUTH_RATE_LIMITS.login.ttl,
        limit: AUTH_RATE_LIMITS.login.limit,
      },
    ]),
  ],
  controllers: [AuthController],
  providers: [AuthService, ThrottlerGuard],
})
export class AuthModule {}
