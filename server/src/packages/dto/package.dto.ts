import { BillingPeriod, PackageStatus, Prisma } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

// The PPP profile name exactly as configured on the MikroTik router.
const ROUTER_PROFILE = /^[A-Za-z0-9_.@-]{1,64}$/;
const ROUTER_PROFILE_MESSAGE =
  'routerProfile must be 1-64 letters, digits, . _ @ or -';

export class CreatePackageDto {
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsInt() @Min(1) @Max(100_000) speedMbps!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) price!: number;
  @IsEnum(BillingPeriod) billingPeriod!: BillingPeriod;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  features?: string[];
  @IsOptional()
  @Matches(ROUTER_PROFILE, { message: ROUTER_PROFILE_MESSAGE })
  routerProfile?: string;
}

export class UpdatePackageDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100_000) speedMbps?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) price?: number;
  @IsOptional() @IsEnum(BillingPeriod) billingPeriod?: BillingPeriod;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  features?: string[];
  /** null clears the profile; omitted leaves it unchanged. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(ROUTER_PROFILE, { message: ROUTER_PROFILE_MESSAGE })
  routerProfile?: string | null;
}

export type PackageRecord = Prisma.PackageGetPayload<Record<string, never>>;

export class PackageResponseDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly speedMbps: number;
  readonly price: string;
  readonly billingPeriod: BillingPeriod;
  readonly features: string[];
  readonly status: PackageStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(record: PackageRecord) {
    this.id = record.id;
    this.name = record.name;
    this.description = record.description;
    this.speedMbps = record.speedMbps;
    this.price = record.price.toString();
    this.billingPeriod = record.billingPeriod;
    this.features = record.features;
    this.status = record.status;
    this.createdAt = record.createdAt;
    this.updatedAt = record.updatedAt;
  }
}
