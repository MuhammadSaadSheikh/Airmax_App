import {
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
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CursorPageQueryDto } from '../common/pagination/cursor-page-query.dto';
import { WorkOrdersService } from '../work-orders/work-orders.service';
import {
  CreateServiceAreaDto,
  CreateTechnicianDto,
  UpdateServiceAreaDto,
  UpdateTechnicianDto,
  UpdateTechnicianStatusDto,
} from './dto/technician.dto';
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

  // Declared before ':id' so the path is not parsed as a technician id.
  @Get('service-areas')
  listServiceAreas() {
    return this.technicians.listServiceAreas();
  }

  @Post('service-areas')
  @Audited('SERVICE_AREA_CREATED', 'SERVICE_AREA')
  createServiceArea(@Body() input: CreateServiceAreaDto) {
    return this.technicians.createServiceArea(input);
  }

  @Patch('service-areas/:id')
  @Audited('SERVICE_AREA_UPDATED', 'SERVICE_AREA')
  updateServiceArea(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: UpdateServiceAreaDto,
  ) {
    return this.technicians.updateServiceArea(id, input);
  }

  @Post()
  @Audited('TECHNICIAN_CREATED', 'TECHNICIAN')
  create(@Body() input: CreateTechnicianDto) {
    return this.technicians.createTechnician(input);
  }

  @Patch(':id')
  @Audited('TECHNICIAN_UPDATED', 'TECHNICIAN')
  update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() input: UpdateTechnicianDto,
  ) {
    return this.technicians.updateTechnician(id, input);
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
