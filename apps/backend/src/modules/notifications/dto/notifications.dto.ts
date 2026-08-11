import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { DeviceType } from '@prisma/client';

/**
 * FCM registration tokens are around 150–350 characters. The column is `Text`,
 * so without a ceiling an unauthenticated caller can store megabytes per row.
 */
const MAX_FCM_TOKEN_LENGTH = 1024;

export class SendNotificationDto {
  @IsString()
  @IsNotEmpty()
  // Matches Notification.title VarChar(255) — otherwise the overflow only
  // surfaces as a Prisma P2000 with no field name attached.
  @MaxLength(255)
  title!: string;

  @IsString()
  @IsOptional()
  body?: string;

  @IsUUID()
  @IsOptional()
  articleId?: string;
}

export class SubscribeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_FCM_TOKEN_LENGTH)
  fcmToken!: string;

  /**
   * Validated against the real Prisma enum. The previous `@IsString()` paired
   * with a TypeScript union was no validation at all — the union is erased at
   * runtime, so any string passed and was then cast straight into the enum
   * column, where Postgres rejected it as a 500.
   */
  @IsEnum(DeviceType)
  @IsOptional()
  deviceType?: DeviceType;
}

export class UnsubscribeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_FCM_TOKEN_LENGTH)
  fcmToken!: string;
}
