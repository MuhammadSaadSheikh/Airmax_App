import { Module } from '@nestjs/common';
import { MikroTikModule } from '../integrations/mikrotik/mikrotik.module';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  CustomerSubscriptionsController,
  SubscriptionsController,
} from './subscriptions.controller';
import { SubscriptionsRepository } from './subscriptions.repository';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  imports: [MikroTikModule],
  controllers: [SubscriptionsController, CustomerSubscriptionsController],
  providers: [
    SubscriptionsService,
    SubscriptionsRepository,
    JwtAuthGuard,
    RolesGuard,
  ],
})
export class SubscriptionsModule {}
