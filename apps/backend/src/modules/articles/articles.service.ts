import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ArticleStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SearchService } from '../search/search.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import type {
  CreateArticleDto,
  UpdateArticleDto,
  UpdateStatusDto,
  ToggleBreakingDto,
} from './dto/index.js';

/** Max simultaneous breaking articles (SRS §5.3.3) */
const MAX_BREAKING = 5;

@Injectable()
export class ArticlesService {
  private readonly logger = new Logger(ArticlesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly searchService: SearchService,
    private readonly activityLogService: ActivityLogService,
  ) {}

  // ─── SLUG GENERATION ────────────────────────────────

  /**
   * Generate a URL-safe slug from a Bengali headline.
   * Uses romanised transliteration via simple mapping + timestamp suffix
   * to guarantee uniqueness.
   */
  private generateSlug(titleBn: string): string {
    const romanised = titleBn
      .trim()
      .toLowerCase()
      // Replace Bengali characters with rough romanisation
      .replace(/[\u0980-\u09FF]+/g, (match) => {
        // Simple transliteration: map common Bengali chars
        return match
          .replace(/অ/g, 'a').replace(/আ/g, 'aa').replace(/ই/g, 'i')
          .replace(/ঈ/g, 'ii').replace(/উ/g, 'u').replace(/ঊ/g, 'uu')
          .replace(/এ/g, 'e').replace(/ঐ/g, 'oi').replace(/ও/g, 'o')
          .replace(/ঔ/g, 'ou').replace(/ক/g, 'k').replace(/খ/g, 'kh')
          .replace(/গ/g, 'g').replace(/ঘ/g, 'gh').replace(/ঙ/g, 'ng')
          .replace(/চ/g, 'ch').replace(/ছ/g, 'chh').replace(/জ/g, 'j')
          .replace(/ঝ/g, 'jh').replace(/ঞ/g, 'ny').replace(/ট/g, 't')
          .replace(/ঠ/g, 'th').replace(/ড/g, 'd').replace(/ঢ/g, 'dh')
          .replace(/ণ/g, 'n').replace(/ত/g, 't').replace(/থ/g, 'th')
          .replace(/দ/g, 'd').replace(/ধ/g, 'dh').replace(/ন/g, 'n')
          .replace(/প/g, 'p').replace(/ফ/g, 'ph').replace(/ব/g, 'b')
          .replace(/ভ/g, 'bh').replace(/ম/g, 'm').replace(/য/g, 'j')
          .replace(/র/g, 'r').replace(/ল/g, 'l').replace(/শ/g, 'sh')
          .replace(/ষ/g, 'sh').replace(/স/g, 's').replace(/হ/g, 'h')
          .replace(/ড়/g, 'r').replace(/ঢ়/g, 'rh').replace(/য়/g, 'y')
          .replace(/ৎ/g, 't').replace(/ং/g, 'ng').replace(/ঃ/g, 'h')
          .replace(/ঁ/g, 'n')
          // Remove remaining Bengali diacritics/vowel signs
          .replace(/[\u09BE-\u09CC\u09CD\u09D7]/g, '');
      })
      // Replace non-alphanumeric with hyphens
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 180);

    const timestamp = Date.now().toString(36);
    return `${romanised}-${timestamp}`;
  }

  // ─── CREATE ─────────────────────────────────────────

  async create(dto: CreateArticleDto, authorId: string) {
    const slug = this.generateSlug(dto.titleBn);

    const article = await this.prisma.article.create({
      data: {
        slug,
        titleBn: dto.titleBn,
        titleEn: dto.titleEn,
        subHeadline: dto.subHeadline,
        bodyBn: dto.bodyBn as Prisma.InputJsonValue,
        bodyEn: dto.bodyEn as Prisma.InputJsonValue,
        featuredImageUrl: dto.featuredImageUrl,
        categoryId: dto.categoryId,
        authorId,
        seoTitle: dto.seoTitle,
        seoDescription: dto.seoDescription,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
        articleTags: dto.tagIds?.length
          ? {
              create: dto.tagIds.map((tagId) => ({ tagId })),
            }
          : undefined,
      },
      include: {
        category: true,
        author: { select: { id: true, name: true, email: true, avatarUrl: true } },
        articleTags: { include: { tag: true } },
      },
    });

    this.logger.log(`Article created: ${article.slug} by ${authorId}`);

    this.activityLogService
      .log({
        userId: authorId,
        action: 'ARTICLE_CREATED',
        targetType: 'Article',
        targetId: article.id,
        metadata: { slug: article.slug, titleBn: article.titleBn },
      })
      .catch(() => {});

    return article;
  }

  // ─── FIND ALL (admin list with filters) ─────────────

  async findAll(params: {
    page?: number;
    limit?: number;
    status?: ArticleStatus;
    categoryId?: string;
    authorId?: string;
    search?: string;
  }) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ArticleWhereInput = {};

    if (params.status) where.status = params.status;
    if (params.categoryId) where.categoryId = params.categoryId;
    if (params.authorId) where.authorId = params.authorId;
    if (params.search) {
      where.OR = [
        { titleBn: { contains: params.search, mode: 'insensitive' } },
        { titleEn: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          category: true,
          author: { select: { id: true, name: true, avatarUrl: true } },
          articleTags: { include: { tag: true } },
        },
      }),
      this.prisma.article.count({ where }),
    ]);

    return {
      articles,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ─── PUBLIC: find published articles (for frontend) ──

  async findPublished(params: {
    page?: number;
    limit?: number;
    categorySlug?: string;
    tagSlug?: string;
    lang?: string;
  }) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ArticleWhereInput = {
      status: ArticleStatus.PUBLISHED,
    };

    if (params.categorySlug) {
      where.category = { slug: params.categorySlug };
    }

    if (params.tagSlug) {
      where.articleTags = {
        some: { tag: { slug: params.tagSlug } },
      };
    }

    const [articles, total] = await Promise.all([
      this.prisma.article.findMany({
        where,
        skip,
        take: limit,
        orderBy: { publishedAt: 'desc' },
        include: {
          category: true,
          author: { select: { id: true, name: true, avatarUrl: true } },
          articleTags: { include: { tag: true } },
        },
      }),
      this.prisma.article.count({ where }),
    ]);

    return {
      articles,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  // ─── FIND BY ID ─────────────────────────────────────

  async findById(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
      include: {
        category: true,
        author: { select: { id: true, name: true, email: true, avatarUrl: true } },
        articleTags: { include: { tag: true } },
      },
    });

    if (!article) throw new NotFoundException('Article not found');
    return article;
  }

  // ─── FIND BY SLUG (public) ──────────────────────────

  async findBySlug(slug: string) {
    const article = await this.prisma.article.findUnique({
      where: { slug },
      include: {
        category: true,
        author: { select: { id: true, name: true, avatarUrl: true } },
        articleTags: { include: { tag: true } },
      },
    });

    if (!article) throw new NotFoundException('Article not found');
    return article;
  }

  // ─── UPDATE ─────────────────────────────────────────

  async update(
    id: string,
    dto: UpdateArticleDto,
    userId: string,
    userRole: Role,
  ) {
    const article = await this.findById(id);

    // REPORTER can only edit own articles
    if (userRole === Role.REPORTER && article.authorId !== userId) {
      throw new ForbiddenException('Reporters can only edit their own articles');
    }

    // Handle tag updates: delete existing, create new
    const tagUpdate = dto.tagIds !== undefined
      ? {
          articleTags: {
            deleteMany: {},
            create: dto.tagIds.map((tagId) => ({ tagId })),
          },
        }
      : {};

    const updated = await this.prisma.article.update({
      where: { id },
      data: {
        ...(dto.titleBn !== undefined && { titleBn: dto.titleBn }),
        ...(dto.titleEn !== undefined && { titleEn: dto.titleEn }),
        ...(dto.subHeadline !== undefined && { subHeadline: dto.subHeadline }),
        ...(dto.bodyBn !== undefined && { bodyBn: dto.bodyBn as Prisma.InputJsonValue }),
        ...(dto.bodyEn !== undefined && { bodyEn: dto.bodyEn as Prisma.InputJsonValue }),
        ...(dto.featuredImageUrl !== undefined && { featuredImageUrl: dto.featuredImageUrl }),
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
        ...(dto.seoDescription !== undefined && { seoDescription: dto.seoDescription }),
        ...(dto.scheduledAt !== undefined && {
          scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
        }),
        // Regenerate slug if Bengali title changed
        ...(dto.titleBn && { slug: this.generateSlug(dto.titleBn) }),
        ...tagUpdate,
      },
      include: {
        category: true,
        author: { select: { id: true, name: true, email: true, avatarUrl: true } },
        articleTags: { include: { tag: true } },
      },
    });

    this.logger.log(`Article updated: ${updated.slug} by ${userId}`);

    this.activityLogService
      .log({
        userId,
        action: 'ARTICLE_UPDATED',
        targetType: 'Article',
        targetId: updated.id,
        metadata: { slug: updated.slug },
      })
      .catch(() => {});

    return updated;
  }

  // ─── UPDATE STATUS ──────────────────────────────────

  async updateStatus(id: string, dto: UpdateStatusDto) {
    const article = await this.findById(id);

    const data: Prisma.ArticleUpdateInput = { status: dto.status };

    // Set publishedAt when publishing
    if (dto.status === ArticleStatus.PUBLISHED && !article.publishedAt) {
      data.publishedAt = new Date();
    }

    const updated = await this.prisma.article.update({
      where: { id },
      data,
      include: {
        category: true,
        author: { select: { id: true, name: true, avatarUrl: true } },
      },
    });

    this.logger.log(`Article ${updated.slug} status → ${dto.status}`);

    this.activityLogService
      .log({
        userId: updated.authorId,
        action: dto.status === ArticleStatus.PUBLISHED
          ? 'ARTICLE_PUBLISHED'
          : `ARTICLE_STATUS_${dto.status}`,
        targetType: 'Article',
        targetId: updated.id,
        metadata: { slug: updated.slug, newStatus: dto.status },
      })
      .catch(() => {});

    // Index in MeiliSearch when published, remove when archived
    if (dto.status === ArticleStatus.PUBLISHED) {
      this.searchService.indexArticle(updated).catch(() => {});
    } else if (dto.status === ArticleStatus.ARCHIVED) {
      this.searchService.deleteArticle(updated.id).catch(() => {});
    }

    return updated;
  }

  // ─── TOGGLE BREAKING NEWS ───────────────────────────

  async toggleBreaking(id: string, dto: ToggleBreakingDto) {
    if (dto.isBreaking) {
      // Enforce max 5 breaking articles cap (SRS §5.3.3)
      const breakingCount = await this.prisma.article.count({
        where: { isBreaking: true },
      });

      if (breakingCount >= MAX_BREAKING) {
        // Auto-remove oldest breaking flag
        const oldest = await this.prisma.article.findFirst({
          where: { isBreaking: true },
          orderBy: { updatedAt: 'asc' },
        });

        if (oldest) {
          await this.prisma.article.update({
            where: { id: oldest.id },
            data: { isBreaking: false },
          });
          this.logger.warn(`Auto-removed breaking flag from: ${oldest.slug}`);
        }
      }
    }

    const updated = await this.prisma.article.update({
      where: { id },
      data: { isBreaking: dto.isBreaking },
      include: {
        category: true,
        author: { select: { id: true, name: true, avatarUrl: true } },
      },
    });

    this.logger.log(
      `Article ${updated.slug} breaking → ${dto.isBreaking}`,
    );

    // Auto-trigger push notification when breaking news is enabled
    if (dto.isBreaking && updated.status === 'PUBLISHED') {
      this.notificationsService
        .sendBreakingNews(updated.titleBn, updated.slug, updated.authorId)
        .catch((err) =>
          this.logger.error('Failed to send breaking news push', err),
        );
    }

    return updated;
  }

  // ─── DELETE ─────────────────────────────────────────

  async remove(id: string, userId?: string) {
    const article = await this.findById(id); // Ensure exists
    await this.prisma.article.delete({ where: { id } });
    this.logger.log(`Article deleted: ${id}`);

    // Remove from MeiliSearch index
    this.searchService.deleteArticle(id).catch(() => {});

    if (userId) {
      this.activityLogService
        .log({
          userId,
          action: 'ARTICLE_DELETED',
          targetType: 'Article',
          targetId: id,
          metadata: { slug: article.slug, titleBn: article.titleBn },
        })
        .catch(() => {});
    }

    return { message: 'Article deleted successfully' };
  }

  // ─── INCREMENT VIEWS (atomic) ───────────────────────

  async incrementViews(id: string) {
    return this.prisma.article.update({
      where: { id },
      data: { viewsCount: { increment: 1 } },
      select: { id: true, viewsCount: true },
    });
  }

  // ─── BREAKING NEWS (public) ─────────────────────────

  async findBreaking() {
    return this.prisma.article.findMany({
      where: { isBreaking: true, status: ArticleStatus.PUBLISHED },
      orderBy: { updatedAt: 'desc' },
      take: MAX_BREAKING,
      include: {
        category: true,
        author: { select: { id: true, name: true, avatarUrl: true } },
      },
    });
  }

  // ─── MOST READ (public) ─────────────────────────────

  async findMostRead(hours: number = 24, limit: number = 5) {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    return this.prisma.article.findMany({
      where: {
        status: ArticleStatus.PUBLISHED,
        publishedAt: { gte: since },
      },
      orderBy: { viewsCount: 'desc' },
      take: limit,
      include: {
        category: true,
        author: { select: { id: true, name: true, avatarUrl: true } },
      },
    });
  }
}
