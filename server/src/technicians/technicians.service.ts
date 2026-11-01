import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TechnicianStatus } from '@prisma/client';
import {
  CreateTechnicianDto,
  TechnicianResponseDto,
  UpdateTechnicianDto,
} from './dto/technician.dto';
import { TechniciansRepository } from './technicians.repository';

@Injectable()
export class TechniciansService {
  constructor(private readonly technicians: TechniciansRepository) {}

  async listTechnicians() {
    return (await this.technicians.findAll()).map(
      technician => new TechnicianResponseDto(technician),
    );
  }

  listServiceAreas() {
    return this.technicians.findServiceAreas();
  }

  async createTechnician(input: CreateTechnicianDto) {
    try {
      return new TechnicianResponseDto(await this.technicians.create(input));
    } catch (error) {
      this.rethrowConflict(error);
    }
  }

  async updateTechnician(id: string, input: UpdateTechnicianDto) {
    const technician = await this.technicians.findById(id);
    if (!technician) throw new NotFoundException('Technician not found');
    try {
      return new TechnicianResponseDto(
        await this.technicians.update(id, input),
      );
    } catch (error) {
      this.rethrowConflict(error);
    }
  }

  // Duplicate employee number or phone, or an unknown service area.
  private rethrowConflict(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002')
        throw new ConflictException(
          'A technician with this employee number or phone already exists',
        );
      if (error.code === 'P2003')
        throw new NotFoundException('Service area not found');
    }
    throw error;
  }

  async getTechnicianById(id: string) {
    const technician = await this.technicians.findById(id);
    if (!technician) throw new NotFoundException('Technician not found');
    return new TechnicianResponseDto(technician);
  }

  async updateTechnicianStatus(id: string, status: TechnicianStatus) {
    const technician = await this.technicians.findById(id);
    if (!technician) throw new NotFoundException('Technician not found');
    if (technician.status === status)
      return new TechnicianResponseDto(technician);
    const activeWork = await this.technicians.countActiveWork(id);
    if (activeWork > 0 && status !== TechnicianStatus.BUSY) {
      throw new ConflictException(
        'Technician with active work must remain BUSY',
      );
    }
    return new TechnicianResponseDto(
      await this.technicians.update(id, { status }),
    );
  }
}
