import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ExternalModule } from '../integrations/external/external.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import { PushDevicesService } from './push-devices.service';
import { NotifyCustomerInterceptor } from './notify-customer';

@Global()
@Module({
  imports: [ExternalModule],
  controllers: [NotificationsController],
  providers: [
    JwtAuthGuard,
    NotificationsGateway,
    NotificationsService,
    PushDevicesService,
    { provide: APP_INTERCEPTOR, useClass: NotifyCustomerInterceptor },
  ],
  exports: [NotificationsGateway, NotificationsService],
})
export class NotificationsModule {}
