import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ActivityLogService } from './activity-log.service.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';

@Controller('admin/activity-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
export class ActivityLogController {
  constructor(private readonly activityLogService: ActivityLogService) {}

  /** GET /api/admin/activity-logs — audit trail */
  @Get()
  async findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('userId') userId?: string,
    @Query('action') action?: string,
    @Query('targetType') targetType?: string,
  ) {
    const result = await this.activityLogService.findAll({
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
      userId,
      action,
      targetType,
    });
    return { data: result.logs, error: null, meta: result.meta };
  }
}
