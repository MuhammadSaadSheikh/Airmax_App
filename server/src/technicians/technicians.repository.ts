import { Injectable } from '@nestjs/common';
import {
  Prisma,
  TechnicianAssignmentStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { technicianInclude } from './dto/technician.dto';

const serviceAreaSelect = {
  id: true,
  city: true,
  name: true,
  active: true,
  _count: { select: { technicians: true } },
} satisfies Prisma.ServiceAreaSelect;

@Injectable()
export class TechniciansRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.technician.findMany({
      include: technicianInclude,
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });
  }

  create(data: Prisma.TechnicianUncheckedCreateInput) {
    return this.prisma.technician.create({ data, include: technicianInclude });
  }
  findServiceAreas() {
    return this.prisma.serviceArea.findMany({
      select: serviceAreaSelect,
      orderBy: [{ active: 'desc' }, { city: 'asc' }, { name: 'asc' }],
    });
  }
  createServiceArea(data: Prisma.ServiceAreaCreateInput) {
    return this.prisma.serviceArea.create({ data, select: serviceAreaSelect });
  }
  updateServiceArea(id: string, data: Prisma.ServiceAreaUpdateInput) {
    return this.prisma.serviceArea.update({
      where: { id },
      data,
      select: serviceAreaSelect,
    });
  }
  findById(id: string) {
    return this.prisma.technician.findUnique({
      where: { id },
      include: technicianInclude,
    });
  }

  countActiveWork(id: string) {
    return this.prisma.workOrder.count({
      where: {
        technicianId: id,
        status: {
          in: [
            WorkOrderStatus.ASSIGNED,
            WorkOrderStatus.ACCEPTED,
            WorkOrderStatus.IN_PROGRESS,
          ],
        },
        assignment: {
          status: {
            in: [
              TechnicianAssignmentStatus.ASSIGNED,
              TechnicianAssignmentStatus.ACCEPTED,
              TechnicianAssignmentStatus.ACTIVE,
            ],
          },
        },
      },
    });
  }

  update(id: string, data: Prisma.TechnicianUncheckedUpdateInput) {
    return this.prisma.technician.update({
      where: { id },
      data,
      include: technicianInclude,
    });
  }
}
