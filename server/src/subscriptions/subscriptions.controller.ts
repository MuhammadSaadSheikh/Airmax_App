import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  ChangeSubscriptionPackageDto,
  CancelSubscriptionDto,
  CreateSubscriptionDto,
  LinkNetworkAccountDto,
} from './dto/subscription.dto';
import { SubscriptionsService } from './subscriptions.service';
import { Audited } from '../common/audit/audit';

@Controller('subscriptions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}
  @Audited('SUBSCRIPTION_ASSIGNED', 'SUBSCRIPTION')
  @Post()
  create(@Body() input: CreateSubscriptionDto, @CurrentUser() actor: AuthUser) {
    return this.subscriptions.createSubscription(input, actor);
  }
  @Get(':id') getById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.subscriptions.getSubscriptionById(id, actor);
  }
  @Patch(':id/package')
  @Audited('CUSTOMER_PACKAGE_CHANGED', 'SUBSCRIPTION')
  changePackage(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: ChangeSubscriptionPackageDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.subscriptions.changeSubscriptionPackage(id, input, actor);
  }
  @Patch(':id/cancel')
  @Audited('SUBSCRIPTION_CANCELLED', 'SUBSCRIPTION')
  cancel(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: CancelSubscriptionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.subscriptions.cancelSubscription(id, input.reason, actor);
  }
  @Patch(':id/activate')
  @Roles(Role.ADMIN)
  @Audited('SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION')
  activate(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.subscriptions.activateSubscription(id, actor);
  }
  @Patch(':id/suspend')
  @Roles(Role.ADMIN)
  @Audited('SUBSCRIPTION_SUSPENDED', 'SUBSCRIPTION')
  suspend(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.subscriptions.suspendSubscription(id, actor);
  }
  @Patch(':id/network')
  @Roles(Role.ADMIN)
  @Audited('SUBSCRIPTION_NETWORK_LINKED', 'SUBSCRIPTION')
  linkNetwork(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: LinkNetworkAccountDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.subscriptions.linkNetworkAccount(
      id,
      input.pppoeUsername,
      actor,
    );
  }
}

@Controller('customers')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CustomerSubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}
  @Get(':id/subscriptions')
  list(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.subscriptions.getCustomerSubscriptions(id, actor);
  }
}
