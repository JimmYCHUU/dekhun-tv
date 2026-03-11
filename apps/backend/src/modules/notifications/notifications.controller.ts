import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { NotificationsService } from './notifications.service.js';
import {
  SendNotificationDto,
  SubscribeDto,
  UnsubscribeDto,
} from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';
import { CurrentUser } from '../auth/decorators/index.js';
import type { JwtPayload } from '../auth/interfaces/index.js';

// ─── PUBLIC: subscribe / unsubscribe ───────────────────

@Controller('push')
export class PushPublicController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /** POST /api/push/subscribe — register FCM token */
  @Post('subscribe')
  async subscribe(@Body() dto: SubscribeDto) {
    const subscriber = await this.notificationsService.subscribe(dto);
    return { data: subscriber, error: null, meta: null };
  }

  /** DELETE /api/push/unsubscribe — remove FCM token */
  @Delete('unsubscribe')
  async unsubscribe(@Body() dto: UnsubscribeDto) {
    const result = await this.notificationsService.unsubscribe(dto.fcmToken);
    return { data: result, error: null, meta: null };
  }
}

// ─── ADMIN: send & history ─────────────────────────────

@Controller('admin/notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
export class NotificationsAdminController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /** POST /api/admin/notifications/send — send push notification */
  @Post('send')
  async send(
    @Body() dto: SendNotificationDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const notification = await this.notificationsService.send(dto, user.sub);
    return { data: notification, error: null, meta: null };
  }

  /** GET /api/admin/notifications/history — notification log */
  @Get('history')
  async findHistory(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.notificationsService.findHistory({
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return {
      data: result.notifications,
      error: null,
      meta: result.meta,
    };
  }
}
