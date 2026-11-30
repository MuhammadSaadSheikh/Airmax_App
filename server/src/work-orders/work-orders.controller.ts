import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import {
  UpdateWorkOrderStatusDto,
  WorkOrderActionDto,
} from './dto/work-order.dto';
import { WorkOrdersService } from './work-orders.service';
import { Audited } from '../common/audit/audit';

@Controller('work-orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class WorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersService) {}

  @Get()
  list(@Query() query: CursorPageQueryDto) {
    return this.workOrders.listWorkOrders(query);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.CUSTOMER)
  getById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.workOrders.getWorkOrderById(id, actor);
  }

  @Patch(':id/accept')
  @Audited('WORK_ORDER_ACCEPTED', 'WORK_ORDER')
  accept(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: WorkOrderActionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.workOrders.acceptWorkOrder(id, input.notes, actor);
  }

  @Patch(':id/start')
  @Audited('WORK_ORDER_STARTED', 'WORK_ORDER')
  start(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: WorkOrderActionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.workOrders.startWorkOrder(id, input.notes, actor);
  }

  @Patch(':id/complete')
  @Audited('WORK_ORDER_COMPLETED', 'WORK_ORDER')
  complete(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: WorkOrderActionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.workOrders.completeWorkOrder(id, input.notes, actor);
  }

  @Patch(':id/cancel')
  @Audited('WORK_ORDER_CANCELLED', 'WORK_ORDER')
  cancel(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: WorkOrderActionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.workOrders.cancelWorkOrder(id, input.notes, actor);
  }

  @Patch(':id/status')
  @Audited('WORK_ORDER_STATUS_CHANGED', 'WORK_ORDER')
  updateStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: UpdateWorkOrderStatusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.workOrders.updateWorkOrderStatus(
      id,
      input.status,
      input.notes,
      actor,
    );
  }
}
