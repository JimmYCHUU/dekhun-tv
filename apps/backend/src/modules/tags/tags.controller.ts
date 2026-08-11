import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { TagsService } from './tags.service.js';
import { CreateTagDto, UpdateTagDto } from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';

// ─── PUBLIC ENDPOINTS ──────────────────────────────────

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
@Controller('tags')
export class TagsPublicController {
  constructor(private readonly tagsService: TagsService) {}

  /** GET /api/tags?category=politics — public tag list */
  @Get()
  async findAll(@Query('category') categorySlug?: string) {
    const tags = categorySlug
      ? await this.tagsService.findByCategory(categorySlug)
      : await this.tagsService.findAll();
    return { data: tags, error: null, meta: null };
  }

  /** GET /api/tags/:slug — public tag detail */
  @Get(':slug')
  async findBySlug(@Param('slug') slug: string) {
    const tag = await this.tagsService.findBySlug(slug);
    return { data: tag, error: null, meta: null };
  }
}

// ─── ADMIN ENDPOINTS ───────────────────────────────────

@Controller('admin/tags')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Post()
  async create(@Body() dto: CreateTagDto) {
    const tag = await this.tagsService.create(dto);
    return { data: tag, error: null, meta: null };
  }

  @Get()
  async findAll() {
    const tags = await this.tagsService.findAll();
    return { data: tags, error: null, meta: null };
  }

  @Put(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTagDto,
  ) {
    const tag = await this.tagsService.update(id, dto);
    return { data: tag, error: null, meta: null };
  }

  @Delete('unused')
  async removeUnused() {
    const result = await this.tagsService.removeUnused();
    return { data: result, error: null, meta: null };
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.tagsService.remove(id);
    return { data: result, error: null, meta: null };
  }
}
