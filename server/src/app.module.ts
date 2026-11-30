import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  createThrottlerOptions,
  GLOBAL_THROTTLER_GUARD,
} from './common/security/throttling';
import { RedisService } from './redis/redis.service';
import { UserStatusModule } from './common/security/user-status.service';
import { AuditModule } from './common/audit/audit';
import { HttpFoundationModule } from './common/http/http-foundation.module';
import { RequestIdMiddleware } from './common/http/request-id.middleware';
import { validateInfrastructureConfig } from './config/infrastructure.config';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CustomersModule } from './customers/customers.module';
import { PackagesModule } from './packages/packages.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { InvoicesModule } from './invoices/invoices.module';
import { PaymentsModule } from './payments/payments.module';
import { ComplaintsModule } from './complaints/complaints.module';
import { TechniciansModule } from './technicians/technicians.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { MikroTikModule } from './integrations/mikrotik/mikrotik.module';
import { RedisModule } from './redis/redis.module';
import { AdminModule } from './admin/admin.module';
import { BillingAutomationModule } from './billing/billing-automation.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // Production configuration must come from the deployment environment or
      // its managed secret injector, never from a repository-local .env file.
      ignoreEnvFile: process.env.NODE_ENV === 'production',
      validate: validateInfrastructureConfig,
    }),
    ThrottlerModule.forRootAsync({
      inject: [RedisService, JwtService, ConfigService],
      useFactory: createThrottlerOptions,
    }),
    JwtModule.register({ global: true }),
    HttpFoundationModule,
    PrismaModule,
    RedisModule,
    UserStatusModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    CustomersModule,
    PackagesModule,
    SubscriptionsModule,
    InvoicesModule,
    PaymentsModule,
    ComplaintsModule,
    TechniciansModule,
    WorkOrdersModule,
    NotificationsModule,
    ReportsModule,
    MikroTikModule,
    AdminModule,
    BillingAutomationModule,
  ],
  // Every route is rate limited; see common/security/throttling.ts.
  providers: [GLOBAL_THROTTLER_GUARD],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('{*path}');
  }
}
