import {
  IsEmail,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

// Null clears an optional field; an omitted field is left unchanged.
export class AdminUpdateCustomerDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsPhoneNumber()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  serviceAddress?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  cnic?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  connectionId?: string | null;
}

// Onboards a customer the office signs up in person: the user account is
// created ACTIVE and signs in with a phone OTP, so no password is shared.
export class AdminCreateCustomerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsPhoneNumber()
  @MaxLength(32)
  phone!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  serviceAddress?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  cnic?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  connectionId?: string | null;
}
