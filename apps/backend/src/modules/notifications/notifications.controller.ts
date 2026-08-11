import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { NotificationsService } from './notifications.service.js';
import {
  SendNotificationDto,
  SubscribeDto,
  UnsubscribeDto,
} from './dto/index.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';
import { CurrentUser } from '../auth/decorators/index.js';
import type { JwtPayload } from '../auth/interfaces/index.js';

// ─── PUBLIC: subscribe / unsubscribe ───────────────────

/**
 * Both routes are unauthenticated and accept any string as an FCM token, so
 * they are write primitives exposed to the internet: subscribe can be replayed
 * to inflate the subscriber table (and therefore every future fan-out), and
 * unsubscribe silently disables any token an attacker has harvested from a
 * service worker.
 *
 * The throttle below only raises the cost. A real fix needs the token proven to
 * belong to the caller — FCM's installation-auth token verified server-side —
 * which is a client-side change as well and is not attempted here.
 */
@Controller('push')
export class PushPublicController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /** POST /api/push/subscribe — register FCM token */
  @Post('subscribe')
  // A browser subscribes once per device and re-registers only when FCM
  // rotates the token, so a handful an hour is generous for a real client.
  @Throttle({ default: { ttl: 3_600_000, limit: 10 } })
  async subscribe(@Body() dto: SubscribeDto) {
    const subscriber = await this.notificationsService.subscribe(dto);
    return { data: subscriber, error: null, meta: null };
  }

  /** DELETE /api/push/unsubscribe — remove FCM token */
  @Delete('unsubscribe')
  // Tighter than subscribe: mass-unsubscribing harvested tokens is the more
  // damaging of the two, and is irreversible from the user's side.
  @Throttle({ default: { ttl: 3_600_000, limit: 5 } })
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
  async findHistory(@Query() query: PaginationQueryDto) {
    const result = await this.notificationsService.findHistory({
      page: query.pageNumber,
      limit: query.pageSize,
    });
    return {
      data: result.notifications,
      error: null,
      meta: result.meta,
    };
  }
}
