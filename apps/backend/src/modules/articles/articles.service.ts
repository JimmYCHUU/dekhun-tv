import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ArticleStatus, Prisma, Role } from '@prisma/client';
import { slugify, ensureUniqueSlug } from '../../common/slug.util.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SearchService } from '../search/search.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import { CacheService } from '../cache/cache.service.js';
import type {
  CreateArticleDto,
  UpdateArticleDto,
  UpdateStatusDto,
  ToggleBreakingDto,
} from './dto/index.js';

/** Max simultaneous breaking articles (SRS §5.3.3) */
const MAX_BREAKING = 5;

/** Views recorded but not yet written to Postgres, keyed by article id. */
/**
 * Prefix for per-article pending-view counters (`views:pending:{id}`).
 * One key per article so increments are atomic and independent.
 */
const PENDING_VIEWS_PREFIX = 'views:pending:';

/**
 * TTL on the pending-views key — long enough that a skipped flush cycle does not
 * silently discard counts, short enough that the key cannot outlive the process
 * that was supposed to drain it.
 */
const PENDING_VIEWS_TTL = 3600;

/** How often buffered views are written back to Postgres. */
const VIEW_FLUSH_INTERVAL_MS = 30_000;

/**
 * Columns the list endpoints return: every scalar *except* bodyBn/bodyEn.
 *
 * Those two are TipTap documents with no upper bound, and the previous
 * `include` pulled them for all 20 rows of every page — which the controller
 * then serialised into a 256MB Redis. Nothing that renders an article card or an
 * admin table row reads the body; only findById/findBySlug do.
 */
const ARTICLE_LIST_SELECT = {
  id: true,
  slug: true,
  titleBn: true,
  titleEn: true,
  subHeadline: true,
  subHeadlineEn: true,
  featuredImageUrl: true,
  featuredImageAltBn: true,
  featuredImageAltEn: true,
  // Cards show a play affordance and a duration, so the video fields belong in
  // the list projection even though the body does not.
  videoUrl: true,
  videoThumbnailUrl: true,
  videoDurationSec: true,
  categoryId: true,
  authorId: true,
  status: true,
  isBreaking: true,
  viewsCount: true,
  seoTitle: true,
  seoDescription: true,
  publishedAt: true,
  scheduledAt: true,
  createdAt: true,
  updatedAt: true,
  category: true,
  author: { select: { id: true, name: true, avatarUrl: true } },
  articleTags: { select: { tagId: true, tag: true } },
} satisfies Prisma.ArticleSelect;

/**
 * What SearchService.indexArticle needs to build a document.
 *
 * The bodies are here on purpose: `addDocuments` replaces a document wholesale,
 * and `toDocument` treats a missing body as empty text — so re-indexing from a
 * body-less row would silently blank `bodyTextBn`/`bodyTextEn` and drop the
 * article out of full-text search. Only the rare eviction path reads this.
 */
const ARTICLE_SEARCH_SELECT = {
  id: true,
  slug: true,
  titleBn: true,
  titleEn: true,
  subHeadline: true,
  bodyBn: true,
  bodyEn: true,
  categoryId: true,
  status: true,
  isBreaking: true,
  featuredImageUrl: true,
  publishedAt: true,
  createdAt: true,
  category: { select: { slug: true, nameBn: true } },
  author: { select: { name: true } },
} satisfies Prisma.ArticleSelect;

@Injectable()
export class ArticlesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ArticlesService.name);

  /** Handle for the periodic view-count flush; see onModuleInit(). */
  private flushTimer: NodeJS.Timeout | null = null;
  private flushing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly searchService: SearchService,
    private readonly activityLogService: ActivityLogService,
    private readonly cacheService: CacheService,
  ) {}

  // ─── SLUG GENERATION ────────────────────────────────

  /** True when some *other* article already owns this slug. */
  private async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const found = await this.prisma.article.findUnique({
      where: { slug },
      select: { id: true },
    });
    return Boolean(found && found.id !== exceptId);
  }

  /**
   * Build a unique slug for a new article.
   *
   * Uniqueness comes from probing the database, not from a timestamp suffix.
   * The old implementation appended `Date.now().toString(36)`, which meant an
   * article's URL changed on every save — silently 404ing every shared link
   * and every indexed URL for that story.
   */
  private async buildSlug(titleBn: string, exceptId?: string): Promise<string> {
    const base = slugify(titleBn, 'article');
    return ensureUniqueSlug(base, (s) => this.slugTaken(s, exceptId));
  }

  // ─── CREATE ─────────────────────────────────────────

  async create(dto: CreateArticleDto, authorId: string) {
    const slug = await this.buildSlug(dto.titleBn);

    const article = await this.prisma.article.create({
      data: {
        slug,
        titleBn: dto.titleBn,
        titleEn: dto.titleEn,
        subHeadline: dto.subHeadline,
        subHeadlineEn: dto.subHeadlineEn,
        featuredImageAltBn: dto.featuredImageAltBn,
        featuredImageAltEn: dto.featuredImageAltEn,
        featuredImageCaptionBn: dto.featuredImageCaptionBn,
        featuredImageCaptionEn: dto.featuredImageCaptionEn,
        featuredImageCredit: dto.featuredImageCredit,
        videoUrl: dto.videoUrl,
        videoThumbnailUrl: dto.videoThumbnailUrl,
        videoDurationSec: dto.videoDurationSec,
        bodyBn: dto.bodyBn as Prisma.InputJsonValue,
        bodyEn: dto.bodyEn as Prisma.InputJsonValue,
        featuredImageUrl: dto.featuredImageUrl,
        categoryId: dto.categoryId,
        authorId,
        seoTitle: dto.seoTitle,
        seoTitleEn: dto.seoTitleEn,
        seoDescriptionEn: dto.seoDescriptionEn,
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
        select: ARTICLE_LIST_SELECT,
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
        select: ARTICLE_LIST_SELECT,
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
    return this.withPendingViews(article);
  }

  // ─── FIND BY SLUG (public) ──────────────────────────

  /**
   * Public single-article lookup.
   *
   * MUST stay filtered to PUBLISHED. This endpoint is unauthenticated and
   * slugs are derived from headlines, so an unfiltered lookup exposes drafts,
   * embargoed pieces and retracted (ARCHIVED) stories to anyone who guesses
   * or retains a URL.
   */
  async findBySlug(slug: string) {
    const article = await this.prisma.article.findFirst({
      where: { slug, status: ArticleStatus.PUBLISHED },
      include: {
        category: true,
        author: { select: { id: true, name: true, avatarUrl: true } },
        articleTags: { include: { tag: true } },
      },
    });

    if (!article) throw new NotFoundException('Article not found');
    return this.withPendingViews(article);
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
        ...(dto.subHeadlineEn !== undefined && {
          subHeadlineEn: dto.subHeadlineEn,
        }),
        ...(dto.featuredImageAltBn !== undefined && {
          featuredImageAltBn: dto.featuredImageAltBn,
        }),
        ...(dto.featuredImageAltEn !== undefined && {
          featuredImageAltEn: dto.featuredImageAltEn,
        }),
        ...(dto.featuredImageCaptionBn !== undefined && {
          featuredImageCaptionBn: dto.featuredImageCaptionBn,
        }),
        ...(dto.featuredImageCaptionEn !== undefined && {
          featuredImageCaptionEn: dto.featuredImageCaptionEn,
        }),
        ...(dto.featuredImageCredit !== undefined && {
          featuredImageCredit: dto.featuredImageCredit,
        }),
        ...(dto.videoUrl !== undefined && { videoUrl: dto.videoUrl }),
        ...(dto.videoThumbnailUrl !== undefined && {
          videoThumbnailUrl: dto.videoThumbnailUrl,
        }),
        ...(dto.videoDurationSec !== undefined && {
          videoDurationSec: dto.videoDurationSec,
        }),
        ...(dto.bodyBn !== undefined && { bodyBn: dto.bodyBn as Prisma.InputJsonValue }),
        ...(dto.bodyEn !== undefined && { bodyEn: dto.bodyEn as Prisma.InputJsonValue }),
        ...(dto.featuredImageUrl !== undefined && { featuredImageUrl: dto.featuredImageUrl }),
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
        ...(dto.seoTitleEn !== undefined && { seoTitleEn: dto.seoTitleEn }),
        ...(dto.seoDescriptionEn !== undefined && {
          seoDescriptionEn: dto.seoDescriptionEn,
        }),
        ...(dto.seoDescription !== undefined && { seoDescription: dto.seoDescription }),
        ...(dto.scheduledAt !== undefined && {
          scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
        }),
        // Regenerate slug if Bengali title changed
        // Deliberately NOT regenerating the slug here. An article's URL is a
        // permanent public identifier: rewriting it on a routine copy edit
        // breaks every inbound link, share and search-engine entry for the
        // story. Slug changes, if ever needed, belong behind an explicit
        // editor action plus a redirect record.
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

    // Re-index edits. Indexing used to happen only on a status change, so a
    // corrected headline or standfirst never reached search.
    if (updated.status === ArticleStatus.PUBLISHED) {
      this.searchService.indexArticle(updated).catch(() => {});
    }

    return updated;
  }

  // ─── UPDATE STATUS ──────────────────────────────────

  async updateStatus(id: string, dto: UpdateStatusDto, userId: string) {
    const article = await this.findById(id);

    const data: Prisma.ArticleUpdateInput = { status: dto.status };

    if (dto.status === ArticleStatus.PUBLISHED) {
      // Stamp only the first publication — re-publishing keeps the original date.
      if (!article.publishedAt) data.publishedAt = new Date();
    } else if (article.publishedAt && dto.status !== ArticleStatus.ARCHIVED) {
      // Back to DRAFT/PENDING/SCHEDULED means the story is not published, so the
      // stamp has to go; otherwise it keeps a publication date it no longer has
      // and sorts among live stories the moment it returns. ARCHIVED keeps its
      // date because it genuinely was published — archiving is a retraction.
      data.publishedAt = null;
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
        // The acting editor, not the article's author. This endpoint is EDITOR+,
        // so logging `updated.authorId` credited a reporter with the publish
        // decision made about their story.
        userId,
        action: dto.status === ArticleStatus.PUBLISHED
          ? 'ARTICLE_PUBLISHED'
          : `ARTICLE_STATUS_${dto.status}`,
        targetType: 'Article',
        targetId: updated.id,
        metadata: { slug: updated.slug, newStatus: dto.status },
      })
      .catch(() => {});

    // The index must mirror publication state exactly. Only ARCHIVED used to be
    // removed, so a PUBLISHED → DRAFT retraction left the story in the index
    // still labelled PUBLISHED — and therefore still publicly searchable.
    if (dto.status === ArticleStatus.PUBLISHED) {
      this.searchService.indexArticle(updated).catch(() => {});
    } else {
      this.searchService.deleteArticle(updated.id).catch(() => {});
    }

    return updated;
  }

  // ─── TOGGLE BREAKING NEWS ───────────────────────────

  /**
   * Drop the breaking flag from as many articles as it takes to leave one free
   * slot for `keepId`, and return the ones that were dropped.
   *
   * Runs inside the caller's transaction — reading the cap outside one is how
   * two editors both saw four flagged articles and both added a fifth.
   */
  private async evictSurplusBreaking(
    tx: Prisma.TransactionClient,
    keepId: string,
  ) {
    const others = await tx.article.findMany({
      where: {
        isBreaking: true,
        // findBreaking() only surfaces PUBLISHED articles, so counting drafts
        // let an article nobody can see hold a slot on the ticker.
        status: ArticleStatus.PUBLISHED,
        id: { not: keepId },
      },
      // publishedAt is the story's own timeline. updatedAt moves on *any* edit,
      // so ordering by it meant fixing a typo in an old breaking story promoted
      // it to "newest" and evicted a genuinely fresher one instead. createdAt
      // only breaks ties between rows with no publication date.
      orderBy: [{ publishedAt: 'asc' }, { createdAt: 'asc' }],
      select: ARTICLE_SEARCH_SELECT,
    });

    // Evict enough to converge, not just one: earlier non-transactional toggles
    // can have left more than MAX_BREAKING flagged, and removing a single row
    // would never bring that back under the cap.
    const surplus = others.length - (MAX_BREAKING - 1);
    if (surplus <= 0) return [];

    const evicted = others.slice(0, surplus);
    await tx.article.updateMany({
      where: { id: { in: evicted.map((a) => a.id) } },
      data: { isBreaking: false },
    });
    this.logger.warn(
      `Auto-removed breaking flag from: ${evicted.map((a) => a.slug).join(', ')}`,
    );
    return evicted;
  }

  async toggleBreaking(id: string, dto: ToggleBreakingDto, userId: string) {
    const { updated, evicted, wasBreaking } = await this.prisma.$transaction(
      async (tx) => {
        const current = await tx.article.findUnique({
          where: { id },
          select: { isBreaking: true },
        });
        if (!current) throw new NotFoundException('Article not found');

        const evicted =
          dto.isBreaking && !current.isBreaking
            ? await this.evictSurplusBreaking(tx, id)
            : [];

        const updated = await tx.article.update({
          where: { id },
          data: { isBreaking: dto.isBreaking },
          include: {
            category: true,
            author: { select: { id: true, name: true, avatarUrl: true } },
          },
        });

        return { updated, evicted, wasBreaking: current.isBreaking };
      },
    );

    this.logger.log(
      `Article ${updated.slug} breaking → ${dto.isBreaking}`,
    );

    // Only a genuine false → true transition is news. Firing on every toggle
    // meant re-saving an already-breaking article pushed to every subscriber
    // again. `sentBy` is the acting editor, not the article's author.
    if (
      dto.isBreaking &&
      !wasBreaking &&
      updated.status === ArticleStatus.PUBLISHED
    ) {
      this.notificationsService
        .sendBreakingNews(updated.titleBn, updated.slug, userId)
        .catch((err) =>
          this.logger.error('Failed to send breaking news push', err),
        );
    }

    // isBreaking is a filterable search attribute, so both this article and
    // anything the cap evicted are stale in the index until re-written.
    if (updated.status === ArticleStatus.PUBLISHED) {
      this.searchService.indexArticle(updated).catch(() => {});
    }
    for (const article of evicted) {
      this.searchService
        .indexArticle({ ...article, isBreaking: false })
        .catch(() => {});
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

  // ─── VIEW COUNTS ────────────────────────────────────

  /**
   * Start draining the view buffer.
   *
   * Nothing else drains it: ScheduleModule is a dependency but is registered
   * nowhere, so without this timer buffered views never reach Postgres — the
   * most-read list would freeze at whatever counts predate the buffer, and every
   * pending count would be discarded when the Redis key's TTL expired.
   */
  onModuleInit(): void {
    this.flushTimer = setInterval(() => {
      void this.flushViewCountsSafely();
    }, VIEW_FLUSH_INTERVAL_MS);
    // A view counter must never be the reason the process refuses to exit.
    this.flushTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    // Last chance to persist what is still buffered.
    await this.flushViewCountsSafely();
  }

  /**
   * One flush at a time, and never a rejection: this runs from a timer, where an
   * unhandled rejection takes down the process.
   */
  private async flushViewCountsSafely(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    try {
      await this.flushViewCounts();
    } catch (err) {
      this.logger.error('Failed to flush view counts', err);
    } finally {
      this.flushing = false;
    }
  }

  /** Pending counts; an unreachable Redis reads as "nothing pending". */
  private async readPendingViews(): Promise<Record<string, number>> {
    return this.cacheService.readCounters(PENDING_VIEWS_PREFIX);
  }

  /**
   * Record a view.
   *
   * This used to be one `UPDATE … viewsCount + 1` per article read, so during a
   * traffic spike every reader of the hot story serialised behind a single row
   * lock, and each view cost a WAL record and a dead tuple. Views now accumulate
   * in Redis and reach Postgres in batches via flushViewCounts().
   *
   * One atomic INCR per article, not a read-modify-write over a shared blob:
   * the shared-blob approach loses increments precisely when concurrency is
   * highest, which is the traffic spike this buffer exists to absorb.
   * CacheService swallows Redis failures, so an outage costs counts, never the
   * read itself.
   */
  async incrementViews(id: string): Promise<void> {
    await this.cacheService.increment(
      `${PENDING_VIEWS_PREFIX}${id}`,
      1,
      PENDING_VIEWS_TTL,
    );
  }

  /**
   * Write pending view counts to Postgres and clear what was written.
   *
   * Driven by the timer above; public so a caller (a future @Cron, an admin
   * endpoint, a test) can force a drain.
   */
  async flushViewCounts(): Promise<number> {
    // Drain read-and-deletes each counter atomically, so a view recorded while
    // the batch is in flight opens a fresh window rather than being lost to a
    // subtract-what-we-wrote reconciliation.
    const drained = Object.entries(
      await this.cacheService.drainCounters(PENDING_VIEWS_PREFIX),
    ).filter(([, count]) => count > 0);

    if (drained.length === 0) return 0;

    await Promise.all(
      drained.map(([id, count]) =>
        this.prisma.article
          .update({
            where: { id },
            data: { viewsCount: { increment: count } },
            select: { id: true },
          })
          // An article deleted since its last view must not abort the batch.
          .catch(() => undefined),
      ),
    );

    this.logger.log(`Flushed view counts for ${drained.length} article(s)`);
    return drained.length;
  }

  /**
   * Add not-yet-flushed views to a stored count, so a story's view number keeps
   * moving between flushes instead of appearing frozen.
   */
  private async withPendingViews<T extends { id: string; viewsCount: number }>(
    article: T,
  ): Promise<T> {
    const pending = (await this.readPendingViews())[article.id] ?? 0;
    return pending > 0
      ? { ...article, viewsCount: article.viewsCount + pending }
      : article;
  }

  // ─── BREAKING NEWS (public) ─────────────────────────

  async findBreaking() {
    return this.prisma.article.findMany({
      where: { isBreaking: true, status: ArticleStatus.PUBLISHED },
      // Publication order, not updatedAt — otherwise a copy edit on an old
      // story reshuffles it to the front of the ticker.
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: MAX_BREAKING,
      // Same reason as the list endpoints: this response is cached in Redis and
      // the ticker never renders a body.
      select: ARTICLE_LIST_SELECT,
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
      select: ARTICLE_LIST_SELECT,
    });
  }
}
