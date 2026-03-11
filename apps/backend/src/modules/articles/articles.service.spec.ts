import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ArticleStatus, Role } from '@prisma/client';
import { ArticlesService } from './articles.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SearchService } from '../search/search.service.js';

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

const mockPrisma = () => ({
  article: {
    create: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
});

const mockNotificationsService = () => ({
  sendBreakingNews: jest.fn().mockResolvedValue(undefined),
});

const mockSearchService = () => ({
  indexArticle: jest.fn().mockResolvedValue(undefined),
  deleteArticle: jest.fn().mockResolvedValue(undefined),
});

describe('ArticlesService', () => {
  let service: ArticlesService;
  let prisma: ReturnType<typeof mockPrisma>;
  let notificationsService: ReturnType<typeof mockNotificationsService>;
  let searchService: ReturnType<typeof mockSearchService>;

  beforeEach(async () => {
    prisma = mockPrisma();
    notificationsService = mockNotificationsService();
    searchService = mockSearchService();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ArticlesService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: SearchService, useValue: searchService },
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
      prisma.article.findUnique.mockResolvedValue(mockArticle());

      const result = await service.findBySlug('test-slug-abc123');

      expect(result.id).toBe('article-uuid-1');
    });

    it('should throw NotFoundException for unknown slug', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await expect(service.findBySlug('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  /* ── TOGGLE BREAKING ─────────────────────────────── */

  describe('toggleBreaking()', () => {
    it('should set isBreaking=true when under cap', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );
      prisma.article.count.mockResolvedValue(3);
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
      );

      const result = await service.toggleBreaking('article-uuid-1', {
        isBreaking: true,
      });

      expect(result.isBreaking).toBe(true);
      expect(prisma.article.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { isBreaking: true },
        }),
      );
    });

    it('should auto-remove oldest breaking when at max 5 cap', async () => {
      const oldestBreaking = mockArticle({
        id: 'oldest-uuid',
        slug: 'oldest-article',
        isBreaking: true,
      });

      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );
      prisma.article.count.mockResolvedValue(5); // At cap
      prisma.article.findFirst.mockResolvedValue(oldestBreaking);
      prisma.article.update
        .mockResolvedValueOnce(oldestBreaking) // Remove oldest breaking flag
        .mockResolvedValueOnce(
          mockArticle({ isBreaking: true, status: ArticleStatus.PUBLISHED }),
        );

      await service.toggleBreaking('article-uuid-1', { isBreaking: true });

      // Should have called update twice: once to remove oldest, once to set new
      expect(prisma.article.update).toHaveBeenCalledTimes(2);
      // First call: remove breaking from oldest
      expect(prisma.article.update.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          where: { id: 'oldest-uuid' },
          data: { isBreaking: false },
        }),
      );
    });

    it('should set isBreaking=false without cap check', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ isBreaking: true }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({ isBreaking: false }),
      );

      const result = await service.toggleBreaking('article-uuid-1', {
        isBreaking: false,
      });

      expect(result.isBreaking).toBe(false);
      // Should NOT check count when setting to false
      expect(prisma.article.count).not.toHaveBeenCalled();
    });

    it('should trigger push notification when enabling breaking on published article', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );
      prisma.article.count.mockResolvedValue(2);
      prisma.article.update.mockResolvedValue(
        mockArticle({
          isBreaking: true,
          status: 'PUBLISHED',
          titleBn: 'ব্রেকিং নিউজ',
          slug: 'breaking-slug',
          authorId: 'user-uuid-1',
        }),
      );

      await service.toggleBreaking('article-uuid-1', { isBreaking: true });

      expect(notificationsService.sendBreakingNews).toHaveBeenCalledWith(
        'ব্রেকিং নিউজ',
        'breaking-slug',
        'user-uuid-1',
      );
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

      await service.updateStatus('article-uuid-1', {
        status: ArticleStatus.PUBLISHED,
      });

      const updateCall = prisma.article.update.mock.calls[0][0];
      expect(updateCall.data.publishedAt).toBeInstanceOf(Date);
    });

    it('should index in MeiliSearch when publishing', async () => {
      prisma.article.findUnique.mockResolvedValue(mockArticle());
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );

      await service.updateStatus('article-uuid-1', {
        status: ArticleStatus.PUBLISHED,
      });

      expect(searchService.indexArticle).toHaveBeenCalled();
    });

    it('should remove from MeiliSearch when archiving', async () => {
      prisma.article.findUnique.mockResolvedValue(
        mockArticle({ status: ArticleStatus.PUBLISHED }),
      );
      prisma.article.update.mockResolvedValue(
        mockArticle({ status: ArticleStatus.ARCHIVED }),
      );

      await service.updateStatus('article-uuid-1', {
        status: ArticleStatus.ARCHIVED,
      });

      expect(searchService.deleteArticle).toHaveBeenCalledWith('article-uuid-1');
    });
  });

  /* ── INCREMENT VIEWS ─────────────────────────────── */

  describe('incrementViews()', () => {
    it('should atomically increment the view count', async () => {
      prisma.article.update.mockResolvedValue({
        id: 'article-uuid-1',
        viewsCount: 43,
      });

      const result = await service.incrementViews('article-uuid-1');

      expect(prisma.article.update).toHaveBeenCalledWith({
        where: { id: 'article-uuid-1' },
        data: { viewsCount: { increment: 1 } },
        select: { id: true, viewsCount: true },
      });
      expect(result.viewsCount).toBe(43);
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

    it('should throw NotFoundException if article does not exist', async () => {
      prisma.article.findUnique.mockResolvedValue(null);

      await expect(service.remove('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
