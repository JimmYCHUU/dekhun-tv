import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { UsersService } from './users.service.js';
import { UpdateUserRoleDto, UpdateUserStatusDto } from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';
import { CurrentUser } from '../auth/decorators/index.js';
import type { JwtPayload } from '../auth/interfaces/index.js';

@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN' as Role)
export class UsersAdminController {
  constructor(private readonly usersService: UsersService) {}

  /** GET /api/admin/users — list all users (SUPER_ADMIN only) */
  @Get()
  async findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
  ) {
    const result = await this.usersService.findAll({
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
      search,
    });
    return { data: result.users, error: null, meta: result.meta };
  }

  /** PATCH /api/admin/users/:id/role — change user role */
  @Patch(':id/role')
  async updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const updated = await this.usersService.updateRole(id, dto.role, user.sub);
    return { data: updated, error: null, meta: null };
  }

  /** PATCH /api/admin/users/:id/status — toggle active/inactive */
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const updated = await this.usersService.updateStatus(
      id,
      dto.isActive,
      user.sub,
    );
    return { data: updated, error: null, meta: null };
  }
}
