import { Type } from 'class-transformer';
import { IsDate, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';

/**
 * Filters for the audit trail.
 *
 * These were previously loose `@Query('userId')` strings passed straight into
 * a Prisma `where`, so `?userId=notauuid` reached Postgres and came back as a
 * 500 rather than a 400, and there was no way at all to scope a search to a
 * time window — the one thing an audit trail is actually read for.
 */
export class ActivityLogQueryDto extends PaginationQueryDto {
  @IsUUID(undefined, { message: 'userId must be a valid UUID' })
  @IsOptional()
  userId?: string;

  // Matches ActivityLog.action VarChar(100).
  @IsString()
  @MaxLength(100)
  @IsOptional()
  action?: string;

  @IsString()
  @MaxLength(100)
  @IsOptional()
  targetType?: string;

  @IsUUID(undefined, { message: 'targetId must be a valid UUID' })
  @IsOptional()
  targetId?: string;

  /** Inclusive lower bound on `createdAt` (any value `new Date()` accepts). */
  @Type(() => Date)
  @IsDate({ message: 'from must be a valid ISO date' })
  @IsOptional()
  from?: Date;

  /** Inclusive upper bound on `createdAt`. */
  @Type(() => Date)
  @IsDate({ message: 'to must be a valid ISO date' })
  @IsOptional()
  to?: Date;
}
