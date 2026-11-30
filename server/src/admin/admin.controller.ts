import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
import { CursorPageQueryDto } from '../common/pagination/cursor-page-query.dto';
import { UpdateComplaintStatusDto } from '../complaints/dto/complaint.dto';
import {
  CreatePackageDto,
  UpdatePackageDto,
} from '../packages/dto/package.dto';
import { AdminService } from './admin.service';
import {
  AdminAuditQueryDto,
  AdminCustomerQueryDto,
  AdminInvoiceQueryDto,
} from './dto/admin-audit-query.dto';
import {
  AdminCreateCustomerDto,
  AdminUpdateCustomerDto,
} from './dto/admin-customer.dto';
import { Audited } from '../common/audit/audit';
import {
  complaintUpdated,
  NotifyCustomer,
} from '../notifications/notify-customer';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('customers')
  listCustomers(@Query() query: AdminCustomerQueryDto) {
    return this.admin.listCustomers(query);
  }

  @Post('customers')
  @Audited('CUSTOMER_CREATED', 'CUSTOMER')
  createCustomer(@Body() input: AdminCreateCustomerDto) {
    return this.admin.createCustomer(input);
  }

  @Patch('customers/:id')
  @Audited('CUSTOMER_UPDATED', 'CUSTOMER')
  updateCustomer(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: AdminUpdateCustomerDto,
  ) {
    return this.admin.updateCustomer(id, input);
  }

  @Get('invoices')
  listInvoices(@Query() query: AdminInvoiceQueryDto) {
    return this.admin.listInvoices(query);
  }

  @Get('billing/summary')
  billingSummary() {
    return this.admin.billingSummary();
  }

  @Get('customers/:id')
  getCustomer(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.admin.getCustomer(id);
  }

  @Get('packages')
  listPackages(@Query() query: CursorPageQueryDto) {
    return this.admin.listPackages(query);
  }

  @Post('packages')
  @Audited('PACKAGE_CREATED', 'PACKAGE')
  createPackage(@Body() input: CreatePackageDto) {
    return this.admin.createPackage(input);
  }

  @Patch('packages/:id')
  @Audited('PACKAGE_UPDATED', 'PACKAGE')
  updatePackage(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: UpdatePackageDto,
  ) {
    return this.admin.updatePackage(id, input);
  }

  @Get('subscriptions')
  listSubscriptions(@Query() query: CursorPageQueryDto) {
    return this.admin.listSubscriptions(query);
  }

  @Get('payments')
  listPayments(@Query() query: CursorPageQueryDto) {
    return this.admin.listPayments(query);
  }

  @Get('complaints')
  listComplaints(@Query() query: CursorPageQueryDto) {
    return this.admin.listComplaints(query);
  }

  @Get('complaints/:id')
  getComplaint(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.admin.getComplaint(id, actor);
  }

  @Patch('complaints/:id/status')
  @Audited('COMPLAINT_STATUS_CHANGED', 'COMPLAINT')
  @NotifyCustomer(complaintUpdated)
  updateComplaintStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: UpdateComplaintStatusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.admin.updateComplaintStatus(id, input, actor);
  }

  @Get('audit')
  listAudit(@Query() query: AdminAuditQueryDto) {
    return this.admin.listAudit(query);
  }

  @Get('audit/recent')
  recentAudit() {
    return this.admin.recentAudit();
  }

  @Get('audit/entity/:entityType/:entityId')
  entityAudit(
    @Param('entityType') entityType: string,
    @Param('entityId') entityId: string,
  ) {
    if (!/^[A-Z][A-Z_]{0,63}$/.test(entityType) || entityId.length > 64) {
      throw new BadRequestException('Invalid audit entity');
    }
    return this.admin.entityAudit(entityType, entityId);
  }
}
