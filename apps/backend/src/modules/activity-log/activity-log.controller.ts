import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ActivityLogService } from './activity-log.service.js';
import { ActivityLogQueryDto } from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';

@Controller('admin/activity-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
export class ActivityLogController {
  constructor(private readonly activityLogService: ActivityLogService) {}

  /**
   * GET /api/admin/activity-logs — audit trail.
   * Filterable by user, action, target and `createdAt` range.
   */
  @Get()
  async findAll(@Query() query: ActivityLogQueryDto) {
    const result = await this.activityLogService.findAll({
      page: query.pageNumber,
      limit: query.pageSize,
      userId: query.userId,
      action: query.action,
      targetType: query.targetType,
      targetId: query.targetId,
      from: query.from,
      to: query.to,
    });
    return { data: result.logs, error: null, meta: result.meta };
  }
}
