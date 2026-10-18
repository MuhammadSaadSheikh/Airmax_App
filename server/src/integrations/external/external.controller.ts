import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ExternalPaymentService } from './external-payment.service';
import { WebhookService } from './webhook.service';
@Controller('integrations/payments')
@UseGuards(JwtAuthGuard, RolesGuard, ThrottlerGuard)
@Roles(Role.ADMIN)
export class ExternalPaymentController {
  constructor(private readonly payments: ExternalPaymentService) {}
  @Post(':id/create')
  create(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.payments.createPayment(id);
  }
  @Post(':id/refund')
  refund(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.payments.refundPayment(id);
  }
}
@Controller('checkout')
@UseGuards(JwtAuthGuard, RolesGuard, ThrottlerGuard)
export class CustomerCheckoutController {
  constructor(private readonly payments: ExternalPaymentService) {}
  @Get('config')
  config() {
    return this.payments.checkoutConfig();
  }
  @Post('invoices/:id')
  @Roles(Role.CUSTOMER)
  @HttpCode(200)
  start(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.payments.createCustomerCheckout(id, actor);
  }
}
@Controller('integrations/webhooks')
@UseGuards(ThrottlerGuard)
export class ExternalWebhookController {
  constructor(private readonly webhooks: WebhookService) {}
  @Post('stripe')
  @HttpCode(200)
  receive(
    @Req() request: { rawBody: Buffer },
    @Headers('stripe-signature') signature: string,
  ) {
    return this.webhooks.process(request.rawBody, signature);
  }
}
