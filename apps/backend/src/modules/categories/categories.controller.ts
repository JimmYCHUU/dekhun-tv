import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { CategoriesService } from './categories.service.js';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';
import { CurrentUser } from '../auth/decorators/index.js';
import type { JwtPayload } from '../auth/interfaces/index.js';

// ─── PUBLIC ────────────────────────────────────────────

/**
 * Public read endpoint — exempt from the global throttler.
 *
 * Server-side rendering means one visitor's page view arrives as several
 * requests from a single origin (the frontend container), so a shared per-IP
 * bucket would cap the entire site at a handful of renders per minute and
 * serve 429s — which the frontend turns into 404s for crawlers. Read traffic
 * is protected by caching and by the edge, not by this guard.
 */
@SkipThrottle()
@Controller('categories')
export class CategoriesPublicController {
  constructor(private readonly categoriesService: CategoriesService) {}

  /** GET /api/categories */
  @Get()
  async findAll() {
    const categories = await this.categoriesService.findAll();
    return { data: categories, error: null, meta: null };
  }

  /** GET /api/categories/:slug */
  @Get(':slug')
  async findBySlug(@Param('slug') slug: string) {
    const category = await this.categoriesService.findBySlug(slug);
    return { data: category, error: null, meta: null };
  }
}

// ─── ADMIN ─────────────────────────────────────────────

@Controller('admin/categories')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
export class CategoriesAdminController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Post()
  async create(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const category = await this.categoriesService.create(dto, user.sub);
    return { data: category, error: null, meta: null };
  }

  @Put(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const category = await this.categoriesService.update(id, dto, user.sub);
    return { data: category, error: null, meta: null };
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const result = await this.categoriesService.remove(id, user.sub);
    return { data: result, error: null, meta: null };
  }
}
