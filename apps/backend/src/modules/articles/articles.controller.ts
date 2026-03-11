import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ArticleStatus, Role } from '@prisma/client';
import { ArticlesService } from './articles.service.js';
import {
  CreateArticleDto,
  UpdateArticleDto,
  UpdateStatusDto,
  ToggleBreakingDto,
} from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';
import { CurrentUser } from '../auth/decorators/index.js';
import type { JwtPayload } from '../auth/interfaces/index.js';
import { CacheService } from '../cache/cache.service.js';

// ─── CACHE TTL CONSTANTS (seconds) ─────────────────────
const CACHE_TTL_HOMEPAGE = 60; // 60s for published articles
const CACHE_TTL_BREAKING = 30; // 30s for breaking news
const CACHE_TTL_MOST_READ = 60; // 60s for most-read

// ─── PUBLIC ENDPOINTS ──────────────────────────────────

@Controller('articles')
export class ArticlesPublicController {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly cacheService: CacheService,
  ) {}

  /** GET /api/articles?category&lang&tag&page — public article list */
  @Get()
  async findPublished(
    @Query('category') categorySlug?: string,
    @Query('tag') tagSlug?: string,
    @Query('lang') lang?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') _status?: string,
    @Query('sort') _sort?: string,
    @Query('order') _order?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    const cacheKey = `articles:pub:${categorySlug ?? 'all'}:${tagSlug ?? 'all'}:${lang ?? 'all'}:p${pageNum}:l${limitNum}`;

    const result = await this.cacheService.getOrSet(
      cacheKey,
      CACHE_TTL_HOMEPAGE,
      () =>
        this.articlesService.findPublished({
          categorySlug,
          tagSlug,
          lang,
          page: pageNum,
          limit: limitNum,
        }),
    );

    return { data: result.articles, error: null, meta: result.meta };
  }

  /** GET /api/articles/breaking — breaking news (max 5) */
  @Get('breaking')
  async findBreaking() {
    const articles = await this.cacheService.getOrSet(
      'articles:breaking',
      CACHE_TTL_BREAKING,
      () => this.articlesService.findBreaking(),
    );
    return { data: articles, error: null, meta: null };
  }

  /** GET /api/articles/most-read — top 5 most viewed (24h) */
  @Get('most-read')
  async findMostRead() {
    const articles = await this.cacheService.getOrSet(
      'articles:most-read',
      CACHE_TTL_MOST_READ,
      () => this.articlesService.findMostRead(),
    );
    return { data: articles, error: null, meta: null };
  }

  /** GET /api/articles/:slug — single article by slug */
  @Get(':slug')
  async findBySlug(@Param('slug') slug: string) {
    const article = await this.articlesService.findBySlug(slug);
    // Increment view count in the background
    this.articlesService.incrementViews(article.id).catch(() => {});
    return { data: article, error: null, meta: null };
  }
}

// ─── ADMIN ENDPOINTS (JWT + RBAC) ─────────────────────

@Controller('admin/articles')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ArticlesAdminController {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly cacheService: CacheService,
  ) {}

  /** Bust all article-related caches after mutations */
  private async bustArticleCaches(): Promise<void> {
    await Promise.all([
      this.cacheService.del('articles:breaking'),
      this.cacheService.del('articles:most-read'),
      this.cacheService.delByPrefix('articles:pub:'),
    ]);
  }

  /** POST /api/admin/articles — create article (REPORTER+) */
  @Post()
  @Roles('REPORTER' as Role, 'EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async create(
    @Body() dto: CreateArticleDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const article = await this.articlesService.create(dto, user.sub);
    await this.bustArticleCaches();
    return { data: article, error: null, meta: null };
  }

  /** GET /api/admin/articles — admin article list with filters */
  @Get()
  @Roles('REPORTER' as Role, 'EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: ArticleStatus,
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
    @CurrentUser() user?: JwtPayload,
  ) {
    const result = await this.articlesService.findAll({
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
      status,
      categoryId,
      search,
      // Reporters only see their own articles
      authorId: user?.role === 'REPORTER' ? user.sub : undefined,
    });
    return { data: result.articles, error: null, meta: result.meta };
  }

  /** GET /api/admin/articles/:id — get single article by ID */
  @Get(':id')
  @Roles('REPORTER' as Role, 'EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    const article = await this.articlesService.findById(id);
    return { data: article, error: null, meta: null };
  }

  /** PUT /api/admin/articles/:id — update article (REPORTER own / EDITOR any) */
  @Put(':id')
  @Roles('REPORTER' as Role, 'EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateArticleDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const article = await this.articlesService.update(
      id,
      dto,
      user.sub,
      user.role as Role,
    );
    await this.bustArticleCaches();
    return { data: article, error: null, meta: null };
  }

  /** PATCH /api/admin/articles/:id/status — change status (EDITOR+) */
  @Patch(':id/status')
  @Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusDto,
  ) {
    const article = await this.articlesService.updateStatus(id, dto);
    await this.bustArticleCaches();
    return { data: article, error: null, meta: null };
  }

  /** PATCH /api/admin/articles/:id/breaking — toggle breaking (EDITOR+) */
  @Patch(':id/breaking')
  @Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async toggleBreaking(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleBreakingDto,
  ) {
    const article = await this.articlesService.toggleBreaking(id, dto);
    await this.bustArticleCaches();
    return { data: article, error: null, meta: null };
  }

  /** DELETE /api/admin/articles/:id — delete article (EDITOR+) */
  @Delete(':id')
  @Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const result = await this.articlesService.remove(id, user.sub);
    await this.bustArticleCaches();
    return { data: result, error: null, meta: null };
  }
}
