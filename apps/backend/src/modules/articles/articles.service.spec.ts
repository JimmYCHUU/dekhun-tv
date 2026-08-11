import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ArticleStatus, Role } from '@prisma/client';
import { ArticlesService } from './articles.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SearchService } from '../search/search.service.js';
import { ActivityLogService } from './../activity-log/activity-log.service';
import { CacheService } from '../cache/cache.service.js';

/* ── Mock factories ──────────────────────────────────── */
const mockArticle = (overrides = {}) => ({
  id: 'article-uuid-1',
  slug: 'test-slug-abc123',
  titleBn: 'পরীক্ষা শিরোনাম',
  titleEn: 'Test headline',
  subHeadline: null,
  bodyBn: { type: 'doc', content: [] },
  bodyEn: null,
  featuredImageUrl: null,
  categoryId: 'cat-uuid-1',
  authorId: 'user-uuid-1',
  status: ArticleStatus.DRAFT,
  isBreaking: false,
  viewsCount: 0,
  seoTitle: null,
  seoDescription: null,
  publishedAt: null,
  scheduledAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  category: { id: 'cat-uuid-1', slug: 'politics', nameBn: 'রাজনীতি', nameEn: 'Politics' },
  author: { id: 'user-uuid-1', name: 'Test User', email: 'test@dekhun.tv', avatarUrl: null },
  articleTags: [],
  ...overrides,
});

const mockPrisma = () => {
  const client = {
    article: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    // toggleBreaking now reads the cap and writes inside one interactive
    // transaction, so the mock has to hand the callback a client.
    $transaction: jest.fn(),
  };
  client.$transaction.mockImplementation((cb: (tx: unknown) => unknown) =>
    cb(client),
  );
  return client;
};

const mockNotificationsService = () => ({
  sendBreakingNews: jest.fn().mockResolvedValue(undefined),
});

const mockSearchService = () => ({
  indexArticle: jest.fn().mockResolvedValue(undefined),
  deleteArticle: jest.fn().mockResolvedValue(undefined),
});

/**
 * Every constructor dependency must be provided explicitly. Omitting
 * ActivityLogService made `TestingModule.compile()` throw for every test in this
 * file — @Global() on the module does not reach a bare TestingModule, which is
 * why CacheService is listed here too.
 */
const mockActivityLogService = () => ({
  log: jest.fn().mockResolvedValue(undefined),
});

/**
 * View counts are buffered in Redis as one atomic counter per article
 * (`views:pending:{id}`) and drained in batches, so the mock exposes the
 * counter surface as well as the cache surface.
 */
const mockCacheService = () => ({
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue(undefined),
  del: jest.fn().mockResolvedValue(undefined),
  delByPrefix: jest.fn().mockResolvedValue(undefined),
  getOrSet: jest.fn(),
  increment: jest.fn().mockResolvedValue(1),
  readCounter: jest.fn().mockResolvedValue(0),
  readCounters: jest.fn().mockResolvedValue({}),
  drainCounters: jest.fn().mockResolvedValue({}),
});

describe('ArticlesService', () => {
  let service: ArticlesService;
  let prisma: ReturnType<typeof mockPrisma>;
  let notificationsService: ReturnType<typeof mockNotificationsService>;
  let searchService: ReturnType<typeof mockSearchService>;
  let activityLogService: ReturnType<typeof mockActivityLogService>;
  let cacheService: ReturnType<typeof mockCacheService>;

  beforeEach(async () => {
    prisma = mockPrisma();
    notificationsService = mockNotificationsService();
    searchService = mockSearchService();
    activityLogService = mockActivityLogService();
    cacheService = mockCacheService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ArticlesService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: SearchService, useValue: searchService },
        { provide: ActivityLogService, useValue: activityLogService },
        { provide: CacheService, useValue: cacheService },
      ],
    }).compile();

    service = module.get<ArticlesService>(ArticlesService);
  });

  afterEach(() => jest.clearAllMocks());

  /* ── CREATE ──────────────────────────────────────── */

  describe('create()', () => {
    it('should create an article and auto-generate slug', async () => {
      const dto = {
        titleBn: 'নতুন পরীক্ষা নিবন্ধ',
        bodyBn: { type: 'doc', content: [] },
        categoryId: 'cat-uuid-1',
      };

      prisma.article.create.mockResolvedValue(
        mockArticle({ titleBn: dto.titleBn }),
      );

      const result = await service.create(dto as any, 'user-uuid-1');

      expect(prisma.article.create).toHaveBeenCalledTimes(1);
      const createCall = prisma.article.create.mock.calls[0][0];
      // Slug is auto-generated and should be a non-empty string
      expect(createCall.data.slug).toBeTruthy();
      expect(typeof createCall.data.slug).toBe('string');
      expect(createCall.data.slug.length).toBeGreaterThan(0);
      // Author ID should be forwarded
      expect(createCall.data.authorId).toBe('user-uuid-1');
      expect(result).toBeDefined();
    });

    it('should create article tags when tagIds are provided', async () => {
      const dto = {
        titleBn: 'ট্যাগ সহ নিবন্ধ',
        bodyBn: { type: 'doc', content: [] },
        categoryId: 'cat-uuid-1',
        tagIds: ['tag-1', 'tag-2'],
      };

      prisma.article.create.mockResolvedValue(
        mockArticle({
          articleTags: [
            { tagId: 'tag-1', tag: { id: 'tag-1', nameBn: 'ট্যাগ-১' } },
            { tagId: 'tag-2', tag: { id: 'tag-2', nameBn: 'ট্যাগ-২' } },
          ],
        }),
      );

      await service.create(dto as any, 'user-uuid-1');

      const createCall = prisma.article.create.mock.calls[0][0];
      expect(createCall.data.articleTags.create).toHaveLength(2);
      expect(createCall.data.articleTags.create[0].tagId).toBe('tag-1');
    });

    it('should set scheduledAt when provided', async () => {
      const scheduledAt = '2026-06-01T10:00:00Z';
      const dto = {
        titleBn: 'নির্ধারিত নিবন্ধ',
        bodyBn: {},
        categoryId: 'cat-uuid-1',
        scheduledAt,
      };

      prisma.article.create.mockResolvedValue(mockArticle());

      await service.create(dto as any, 'user-uuid-1');

      const createCall = prisma.article.create.mock.calls[0][0];
      expect(createCall.data.scheduledAt).toEqual(new Date(scheduledAt));
    });
  });

  /* ── FIND BY SLUG ────────────────────────────────── */

  describe('findBySlug()', () => {
    it('should return an article when slug exists', async () => {
      prisma.article.findFirst.mockResolvedValue(mockArticle());

      const result = await service.findBySlug('test-slug-abc123');

      expect(result.id).toBe('article-uuid-1');
    });

    it('should throw NotFoundException for unknown slug', async () => {
      prisma.article.findFirst.mockResolvedValue(null);

      await expect(service.findBySlug('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    /**
     * Regression test for the public draft leak.
     *
     * This endpoint is unauthenticated, so an unfiltered lookup by slug served
     * DRAFT, PENDING and ARCHIVED articles — including their full body — to
     * anyone who guessed or retained a URL. The status filter must be part of
     * the query itself, not applied by the caller.
     */
    it('should query with a PUBLISHED status filter so drafts cannot leak', async () => {
      prisma.article.findFirst.mockResolvedValue(mockArticle());

      await service.findBySlug('test-slug-abc123');

      expect(prisma.article.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            slug: 'test-slug-abc123',
            status: ArticleStatus.PUBLISHED,
          }),
        }),
      );
    });

    it('should not fall back to an unfiltered lookup', async () => {
      prisma.article.findFirst.mockResolvedValue(null);

      await expect(service.findBySlug('a-draft-slug')).rejects.toThrow(
        NotFoundException,
      );
      // An unfiltered findUnique would have found the draft.
      expect(prisma.article.findUnique).not.toHaveBeenCalled();
    });

    /** Otherwise the counter looks frozen between flushes. */
    it('should add not-yet-flushed views to the stored count', async () => {
      prisma.article.findFirst.mockResolvedValue(mockArticle({ viewsCount: 100 }));
      cacheService.readCounters.mockResolvedValue({ 'article-uuid-1': 7 });

      const result = await service.findBySlug('test-slug-abc123');

      expect(result.viewsCount).toBe(107);
    });
  });

  /* ── TOGGLE BREAKING ─────────────────────────────── */

  describe('toggleBreaking()', () => {
    /** N already-breaking PUBLISHED articles other than the one being toggled. */
    const otherBreaking = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        mockArticle({
          id: `breaking-${i}`,
          slug: `breaking-${i}`,
          isBreaking: true,
          status: ArticleStatus.PUBLISHED,
        }),
      );

    it('should set isBreaking=true when under cap', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: false });
      prisma.article.findMany.mockResolvedValue(otherBreaking(3));
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      const result = await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      expect(result.isBreaking).toBe(true);
      expect(prisma.article.updateMany).not.toHaveBeenCalled();
      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { isBreaking: true },
        }),
      );
    });

    /**
     * The cap used to be read outside a transaction (count → findFirst → update
     * → update), so two editors could both observe four flagged articles and
     * both add a fifth.
     */
    it('should read the cap and write inside a single transaction', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: false });
      prisma.article.findMany.mockResolvedValue(otherBreaking(2));
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should only count PUBLISHED articles against the cap', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: false });
      prisma.article.findMany.mockResolvedValue(otherBreaking(1));
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      // A DRAFT holding a slot would display nothing on the ticker.
      expect(prisma.article.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            isBreaking: true,
            status: ArticleStatus.PUBLISHED,
            id: { not: 'article-uuid-1' },
          }),
        }),
      );
    });

    it('should evict every surplus article, not just one, when over cap', async () => {
      // Six others already flagged — a legacy of the non-transactional toggle.
      prisma.article.findUnique.mockResolvedValue({ isBreaking: false });
      prisma.article.findMany.mockResolvedValue(otherBreaking(6));
      prisma.article.updateMany.mockResolvedValue({ count: 2 });
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      // 6 others + the new one = 7; MAX is 5, so two must go.
      expect(prisma.article.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['breaking-0', 'breaking-1'] } },
        data: { isBreaking: false },
      });
    });

    it('should evict by publication date, not updatedAt', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: false });
      prisma.article.findMany.mockResolvedValue(otherBreaking(5));
      prisma.article.updateMany.mockResolvedValue({ count: 1 });
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      // updatedAt moves on any edit, so a typo fix on an old story used to make
      // it the "newest" and evict a genuinely fresher one.
      expect(prisma.article.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ publishedAt: 'asc' }, { createdAt: 'asc' }],
        }),
      );
    });

    it('should set isBreaking=false without a cap check', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: true });
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: false }),
      );

      const result = await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: false },
        'editor-uuid-1',
      );

      expect(result.isBreaking).toBe(false);
      expect(prisma.article.findMany).not.toHaveBeenCalled();
    });

    it('should notify with the acting editor as sender, not the author', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: false });
      prisma.article.findMany.mockResolvedValue(otherBreaking(2));
      prisma.article.update.mockResolvedValue(
        mockArticle({
          isBreaking: true,
          status: ArticleStatus.PUBLISHED,
          titleBn: 'ব্রেকিং নিউজ',
          slug: 'breaking-slug',
          authorId: 'reporter-uuid-9',
        }),
      );

      await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      expect(notificationsService.sendBreakingNews).toHaveBeenCalledWith(
        'ব্রেকিং নিউজ',
        'breaking-slug',
        'editor-uuid-1',
      );
    });

    /** Re-saving an already-breaking article used to re-push to every subscriber. */
    it('should not notify when the article is already breaking', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: true });
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      expect(notificationsService.sendBreakingNews).not.toHaveBeenCalled();
    });

    it('should re-index so the search document reflects the new isBreaking', async () => {
      prisma.article.findUnique.mockResolvedValue({ isBreaking: false });
      prisma.article.findMany.mockResolvedValue(otherBreaking(1));
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      await service.toggleBreaking(
        'article-uuid-1',
        { isBreaking: true },
        'editor-uuid-1',
      );

      expect(searchService.indexArticle).toHaveBeenCalledWith(
        expect.objectContaining({ isBreaking: true }),
      );
    });

    it('should throw NotFoundException for an unknown article', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await expect(
        service.toggleBreaking(
          'nonexistent',
          { isBreaking: true },
          'editor-uuid-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  /* ── UPDATE STATUS ───────────────────────────────── */

  describe('updateStatus()', () => {
    it('should set publishedAt when publishing for the first time', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ publishedAt: null }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED, publishedAt: new Date() }),
      );

      await service.updateStatus(
        'article-uuid-1',
        { status: ArticleStatus.PUBLISHED },
        'editor-uuid-1',
      );

      const updateCall = prisma.article.update.mock.calls[0][0];
      expect(updateCall.data.publishedAt).toBeInstanceOf(Date);
    });

    it('should keep the original publishedAt when re-publishing', async () => {
      const firstPublished = new Date('2026-02-02');
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ publishedAt: firstPublished }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );

      await service.updateStatus(
        'article-uuid-1',
        { status: ArticleStatus.PUBLISHED },
        'editor-uuid-1',
      );

      expect(
        prisma.article.update.mock.calls[0][0].data.publishedAt,
      ).toBeUndefined();
    });

    /** publishedAt used only ever to be set, never cleared. */
    it('should clear publishedAt when moving back to DRAFT', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({
          status: ArticleStatus.PUBLISHED,
          publishedAt: new Date('2026-02-02'),
        }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.DRAFT, publishedAt: null }),
      );

      await service.updateStatus(
        'article-uuid-1',
        { status: ArticleStatus.DRAFT },
        'editor-uuid-1',
      );

      expect(prisma.article.update.mock.calls[0][0].data.publishedAt).toBeNull();
    });

    it('should keep publishedAt when archiving, since the story really was published', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({
          status: ArticleStatus.PUBLISHED,
          publishedAt: new Date('2026-02-02'),
        }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.ARCHIVED }),
      );

      await service.updateStatus(
        'article-uuid-1',
        { status: ArticleStatus.ARCHIVED },
        'editor-uuid-1',
      );

      expect(
        prisma.article.update.mock.calls[0][0].data.publishedAt,
      ).toBeUndefined();
    });

    it('should index in MeiliSearch when publishing', async () => {
      prisma.article.findUnique.mockResolvedValue(mockArticle());
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );

      await service.updateStatus(
        'article-uuid-1',
        { status: ArticleStatus.PUBLISHED },
        'editor-uuid-1',
      );

      expect(searchService.indexArticle).toHaveBeenCalled();
    });

    it('should remove from MeiliSearch when archiving', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.ARCHIVED }),
      );

      await service.updateStatus(
        'article-uuid-1',
        { status: ArticleStatus.ARCHIVED },
        'editor-uuid-1',
      );

      expect(searchService.deleteArticle).toHaveBeenCalledWith('article-uuid-1');
    });

    /**
     * A retraction to DRAFT hit neither branch before, so the story stayed in
     * the index labelled PUBLISHED and remained publicly searchable.
     */
    it.each([
      ArticleStatus.DRAFT,
      ArticleStatus.PENDING,
      ArticleStatus.SCHEDULED,
    ])('should remove from MeiliSearch when moving to %s', async (status) => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );
      prisma.article.update.mockResolvedValue(mockArticle({ status }));

      await service.updateStatus('article-uuid-1', { status }, 'editor-uuid-1');

      expect(searchService.deleteArticle).toHaveBeenCalledWith('article-uuid-1');
      expect(searchService.indexArticle).not.toHaveBeenCalled();
    });

    /**
     * updateStatus is EDITOR+, so logging the article's authorId blamed the
     * reporter for a publish decision an editor made.
     */
    it('should audit the acting editor, not the article author', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ authorId: 'reporter-uuid-9' }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({
          status: ArticleStatus.PUBLISHED,
          authorId: 'reporter-uuid-9',
        }),
      );

      await service.updateStatus(
        'article-uuid-1',
        { status: ArticleStatus.PUBLISHED },
        'editor-uuid-1',
      );

      expect(activityLogService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'editor-uuid-1',
          action: 'ARTICLE_PUBLISHED',
        }),
      );
    });
  });

  /* ── UPDATE ──────────────────────────────────────── */

  describe('update()', () => {
    /** Indexing used to happen only on a status change. */
    it('should re-index a published article so edits reach search', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({
          status: ArticleStatus.PUBLISHED,
          titleBn: 'সংশোধিত শিরোনাম',
        }),
      );

      await service.update(
        'article-uuid-1',
        { titleBn: 'সংশোধিত শিরোনাম' },
        'editor-uuid-1',
        Role.EDITOR,
      );

      expect(searchService.indexArticle).toHaveBeenCalledWith(
        expect.objectContaining({ titleBn: 'সংশোধিত শিরোনাম' }),
      );
    });

    it('should not index an article that is not published', async () => {
      prisma.article.findUnique.mockResolvedValue(mockArticle());
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.DRAFT }),
      );

      await service.update(
        'article-uuid-1',
        { titleBn: 'খসড়া' },
        'editor-uuid-1',
        Role.EDITOR,
      );

      expect(searchService.indexArticle).not.toHaveBeenCalled();
    });
  });

  /* ── INCREMENT VIEWS ─────────────────────────────── */

  describe('incrementViews()', () => {
    /**
     * Every read used to fire a row-locking UPDATE, so all readers of a hot
     * story serialised behind one lock and each view left a dead tuple.
     */
    it('should buffer the view in Redis instead of writing to Postgres', async () => {
      await service.incrementViews('article-uuid-1');

      expect(prisma.article.update).not.toHaveBeenCalled();
      expect(cacheService.increment).toHaveBeenCalledWith(
        'views:pending:article-uuid-1',
        1,
        expect.any(Number),
      );
    });

    /**
     * One key per article, incremented atomically. A shared blob updated with
     * read-modify-write loses increments exactly when concurrency is highest —
     * which is the traffic spike the buffer exists to absorb.
     */
    it('should use a per-article key so concurrent views cannot clobber each other', async () => {
      await service.incrementViews('a-1');
      await service.incrementViews('a-2');

      const keys = cacheService.increment.mock.calls.map((c) => c[0]);
      expect(keys).toEqual(['views:pending:a-1', 'views:pending:a-2']);
      expect(cacheService.set).not.toHaveBeenCalled();
    });

    it('should not fail the read when Redis is down', async () => {
      // CacheService degrades to null on Redis errors rather than throwing.
      cacheService.increment.mockResolvedValue(null);

      await expect(
        service.incrementViews('article-uuid-1'),
      ).resolves.toBeUndefined();
    });
  });

  /* ── FLUSH VIEW COUNTS ───────────────────────────── */

  describe('flushViewCounts()', () => {
    it('should apply pending counts as a single increment per article', async () => {
      cacheService.drainCounters.mockResolvedValue({ 'a-1': 12, 'a-2': 3 });
      prisma.article.update.mockResolvedValue({ id: 'a-1' });

      const flushed = await service.flushViewCounts();

      expect(flushed).toBe(2);
      expect(prisma.article.update).toHaveBeenCalledWith({
        where: { id: 'a-1' },
        data: { viewsCount: { increment: 12 } },
        select: { id: true },
      });
      expect(prisma.article.update).toHaveBeenCalledWith({
        where: { id: 'a-2' },
        data: { viewsCount: { increment: 3 } },
        select: { id: true },
      });
    });

    it('should do nothing when there is nothing pending', async () => {
      cacheService.drainCounters.mockResolvedValue({});

      expect(await service.flushViewCounts()).toBe(0);
      expect(prisma.article.update).not.toHaveBeenCalled();
    });

    it('should survive an article deleted since its last view', async () => {
      cacheService.drainCounters.mockResolvedValue({ 'gone-1': 4, 'a-2': 1 });
      prisma.article.update
        .mockRejectedValueOnce(new Error('P2025'))
        .mockResolvedValueOnce({ id: 'a-2' });

      await expect(service.flushViewCounts()).resolves.toBe(2);
    });

    /**
     * Draining read-and-deletes each counter atomically, so a view arriving
     * mid-flush opens a fresh window instead of being double-counted by a
     * subtract-what-we-wrote reconciliation.
     */
    it('should drain counters rather than rewriting a shared key', async () => {
      cacheService.drainCounters.mockResolvedValue({ 'a-1': 5 });
      prisma.article.update.mockResolvedValue({ id: 'a-1' });

      await service.flushViewCounts();

      expect(cacheService.drainCounters).toHaveBeenCalledWith('views:pending:');
      expect(cacheService.set).not.toHaveBeenCalled();
      expect(cacheService.del).not.toHaveBeenCalled();
    });

    /**
     * The service owns its own drain timer. Without it, buffered views would
     * never reach Postgres and would be discarded when the counters expired.
     */
    it('should drain the buffer on shutdown', async () => {
      cacheService.drainCounters.mockResolvedValue({ 'a-1': 3 });
      prisma.article.update.mockResolvedValue({ id: 'a-1' });

      service.onModuleInit();
      await service.onModuleDestroy();

      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { viewsCount: { increment: 3 } } }),
      );
    });
  });

  /* ── FIND BREAKING ───────────────────────────────── */

  describe('findBreaking()', () => {
    it('should return only published breaking articles (max 5)', async () => {
      const breakingArticles = Array.from({ length: 5 }, (_, i) =>
        mockArticle({ id: `breaking-${i}`, isBreaking: true }),
      );
      prisma.article.findMany.mockResolvedValue(breakingArticles);

      const result = await service.findBreaking();

      expect(prisma.article.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { isBreaking: true, status: ArticleStatus.PUBLISHED },
          take: 5,
        }),
      );
      expect(result).toHaveLength(5);
    });
  });

  /* ── FIND MOST READ ──────────────────────────────── */

  describe('findMostRead()', () => {
    it('should return articles ordered by view count descending', async () => {
      prisma.article.findMany.mockResolvedValue([
        mockArticle({ viewsCount: 100 }),
        mockArticle({ viewsCount: 50, id: 'article-uuid-2' }),
      ]);

      const result = await service.findMostRead(24, 5);

      expect(prisma.article.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { viewsCount: 'desc' },
          take: 5,
        }),
      );
      expect(result).toHaveLength(2);
    });
  });

  /* ── FIND PUBLISHED ──────────────────────────────── */

  describe('findPublished()', () => {
    it('should filter by category slug when provided', async () => {
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(0);

      await service.findPublished({ categorySlug: 'sports' });

      const call = prisma.article.findMany.mock.calls[0][0];
      expect(call.where.category).toEqual({ slug: 'sports' });
    });

    it('should return correct pagination meta', async () => {
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(50);

      const result = await service.findPublished({ page: 2, limit: 10 });

      expect(result.meta).toEqual({
        total: 50,
        page: 2,
        limit: 10,
        totalPages: 5,
      });
    });

    /**
     * Bodies are unbounded TipTap JSON. Returning them for 20 rows a page — and
     * then caching that in Redis — was the single biggest cost on this path.
     */
    it('should select card fields and never the article bodies', async () => {
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(0);

      await service.findPublished({});

      const { select } = prisma.article.findMany.mock.calls[0][0];
      expect(select.bodyBn).toBeUndefined();
      expect(select.bodyEn).toBeUndefined();
      expect(select.titleBn).toBe(true);
      expect(select.featuredImageUrl).toBe(true);
      expect(select.isBreaking).toBe(true);
      expect(select.publishedAt).toBe(true);
      expect(select.category).toBe(true);
      expect(select.author).toBeDefined();
      expect(select.articleTags).toBeDefined();
    });
  });

  /* ── FIND ALL (admin) ────────────────────────────── */

  describe('findAll()', () => {
    it('should select card fields and never the article bodies', async () => {
      prisma.article.findMany.mockResolvedValue([]);
      prisma.article.count.mockResolvedValue(0);

      await service.findAll({});

      const { select } = prisma.article.findMany.mock.calls[0][0];
      expect(select.bodyBn).toBeUndefined();
      expect(select.bodyEn).toBeUndefined();
      // The admin table renders these.
      expect(select.status).toBe(true);
      expect(select.viewsCount).toBe(true);
    });
  });

  /* ── DELETE ──────────────────────────────────────── */

  describe('remove()', () => {
    it('should delete an existing article', async () => {
      prisma.article.findUnique.mockResolvedValue(mockArticle());
      prisma.article.delete.mockResolvedValue(mockArticle());

      const result = await service.remove('article-uuid-1');

      expect(prisma.article.delete).toHaveBeenCalledWith({
        where: { id: 'article-uuid-1' },
      });
      expect(result.message).toContain('deleted');
    });

    it('should remove the article from the search index', async () => {
      prisma.article.findUnique.mockResolvedValue(mockArticle());
      prisma.article.delete.mockResolvedValue(mockArticle());

      await service.remove('article-uuid-1');

      expect(searchService.deleteArticle).toHaveBeenCalledWith('article-uuid-1');
    });

    it('should throw NotFoundException if article does not exist', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await expect(service.remove('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
