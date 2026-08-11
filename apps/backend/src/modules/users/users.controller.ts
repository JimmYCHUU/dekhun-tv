import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { UsersService } from './users.service.js';
import {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
} from './dto/index.js';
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
  async findAll(@Query() query: ListUsersQueryDto) {
    const result = await this.usersService.findAll({
      page: query.pageNumber,
      limit: query.pageSize,
      search: query.search,
    });
    return { data: result.users, error: null, meta: result.meta };
  }

  /** POST /api/admin/users — create a user (SUPER_ADMIN only) */
  @Post()
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const created = await this.usersService.create(dto, user.sub);
    return { data: created, error: null, meta: null };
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
