import { IsString, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';

export class SendNotificationDto {
  @IsString()
  @IsNotEmpty()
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
  fcmToken!: string;

  @IsString()
  @IsOptional()
  deviceType?: 'ANDROID' | 'IOS' | 'WEB';
}

export class UnsubscribeDto {
  @IsString()
  @IsNotEmpty()
  fcmToken!: string;
}
