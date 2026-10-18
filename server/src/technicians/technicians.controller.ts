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
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CursorPageQueryDto } from '../common/pagination/cursor-page-query.dto';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import { UpdateTechnicianStatusDto } from './dto/technician.dto';
import { TechniciansService } from './technicians.service';
import { Audited } from '../common/audit/audit';

@Controller('technicians')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class TechniciansController {
  constructor(
    private readonly technicians: TechniciansService,
    private readonly workOrders: WorkOrdersService,
  ) {}

  @Get('work-orders')
  listWorkOrders(@Query() query: CursorPageQueryDto) {
    return this.workOrders.listWorkOrders(query);
  }

  @Get()
  list() {
    return this.technicians.listTechnicians();
  }

  @Get(':id')
  getById(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.technicians.getTechnicianById(id);
  }

  @Patch(':id/status')
  @Audited('TECHNICIAN_STATUS_CHANGED', 'TECHNICIAN')
  changeStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: UpdateTechnicianStatusDto,
  ) {
    return this.technicians.updateTechnicianStatus(id, input.status);
  }
}
