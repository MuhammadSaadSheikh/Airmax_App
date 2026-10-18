import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { CursorPageQueryDto } from '../../common/pagination/cursor-page-query.dto';

const AUDIT_NAME = /^[A-Z][A-Z_]{0,63}$/;

export class AdminAuditQueryDto extends CursorPageQueryDto {
  @IsOptional()
  @Matches(AUDIT_NAME)
  entityType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityId?: string;

  @IsOptional()
  @IsUUID('4')
  actorId?: string;

  @IsOptional()
  @Matches(AUDIT_NAME)
  action?: string;
}
