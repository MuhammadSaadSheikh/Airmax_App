import {
  IsBoolean,
  IsOptional,
  IsPhoneNumber,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Prisma, TechnicianStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateTechnicianStatusDto {
  @IsEnum(TechnicianStatus)
  status!: TechnicianStatus;
}

export const technicianInclude = {
  serviceArea: true,
  skills: { include: { skill: true }, orderBy: { createdAt: 'asc' as const } },
  _count: { select: { assignments: true, workOrders: true } },
} satisfies Prisma.TechnicianInclude;

export type TechnicianRecord = Prisma.TechnicianGetPayload<{
  include: typeof technicianInclude;
}>;

export class TechnicianResponseDto {
  readonly id!: string;
  readonly employeeNumber!: string;
  readonly name!: string;
  readonly phone!: string;
  readonly serviceAreaId!: string | null;
  readonly status!: TechnicianStatus;
  readonly serviceArea!: TechnicianRecord['serviceArea'];
  readonly skills!: TechnicianRecord['skills'];
  readonly assignmentCount!: number;
  readonly workOrderCount!: number;
  readonly createdAt!: Date;
  readonly updatedAt!: Date;

  constructor(record: TechnicianRecord) {
    const { _count, ...technician } = record;
    Object.assign(this, technician, {
      assignmentCount: _count.assignments,
      workOrderCount: _count.workOrders,
    });
  }
}

export class CreateTechnicianDto {
  @IsString() @MinLength(1) @MaxLength(32) employeeNumber!: string;
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsPhoneNumber() @MaxLength(32) phone!: string;
  @IsOptional() @IsUUID('4') serviceAreaId?: string;
}

export class UpdateTechnicianDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @IsPhoneNumber() @MaxLength(32) phone?: string;
  @IsOptional() @IsUUID('4') serviceAreaId?: string;
}

export class CreateServiceAreaDto {
  @IsString() @MinLength(2) @MaxLength(80) city!: string;
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
}

export class UpdateServiceAreaDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}
