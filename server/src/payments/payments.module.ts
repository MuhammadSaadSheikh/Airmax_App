import { Module } from '@nestjs/common';
import { ExternalModule } from '../integrations/external/external.module';
import { MikroTikModule } from '../integrations/mikrotik/mikrotik.module';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  InvoicePaymentsController,
  PaymentsController,
} from './payments.controller';
import { PaymentsRepository } from './payments.repository';
import { PaymentsService } from './payments.service';

@Module({
  imports: [ExternalModule, MikroTikModule],
  controllers: [PaymentsController, InvoicePaymentsController],
  providers: [PaymentsService, PaymentsRepository, JwtAuthGuard, RolesGuard],
})
export class PaymentsModule {}
