import { IsIn, IsString, Length, Matches } from 'class-validator';

export const PUSH_TOKEN_PATTERN = /^[A-Za-z0-9_:.-]+$/;

export class RegisterPushDeviceDto {
  @IsString()
  @Length(16, 4096)
  @Matches(PUSH_TOKEN_PATTERN)
  token!: string;

  @IsIn(['android', 'ios'])
  platform!: 'android' | 'ios';
}
