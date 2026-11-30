import { Controller, Module, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Audited } from '../common/audit/audit';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { MikroTikModule } from '../integrations/mikrotik/mikrotik.module';
import { BillingAutomationService } from './billing-automation.service';

@Controller('admin/billing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class BillingAutomationController {
  constructor(private readonly automation: BillingAutomationService) {}

  /** Runs one automation pass now; returns what it changed. */
  @Post('run')
  @Audited('BILLING_AUTOMATION_RUN', 'BILLING')
  run() {
    return this.automation.runOnce();
  }
}

@Module({
  imports: [MikroTikModule],
  controllers: [BillingAutomationController],
  providers: [BillingAutomationService, JwtAuthGuard, RolesGuard],
})
export class BillingAutomationModule {}
