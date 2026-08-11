import { Test, TestingModule } from '@nestjs/testing';
import { ArticleStatus } from '@prisma/client';
import { ScheduledPublisherService } from './scheduled-publisher.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SearchService } from '../search/search.service.js';
import { CacheService } from '../cache/cache.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';

const scheduledArticle = (overrides = {}) => ({
  id: 'article-1',
  slug: 'test-story',
  titleBn: 'পরীক্ষা শিরোনাম',
  authorId: 'user-1',
  scheduledAt: new Date('2026-08-11T06:00:00Z'),
  ...overrides,
});

const mockPrisma = () => ({
  article: {
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  },
});

describe('ScheduledPublisherService', () => {
  let service: ScheduledPublisherService;
  let prisma: ReturnType<typeof mockPrisma>;
  let searchService: { indexArticle: jest.Mock; deleteArticle: jest.Mock };
  let cacheService: { delByPrefix: jest.Mock };
  let activityLogService: { log: jest.Mock };

  beforeEach(async () => {
    prisma = mockPrisma();
    searchService = {
      indexArticle: jest.fn().mockResolvedValue(undefined),
      deleteArticle: jest.fn().mockResolvedValue(undefined),
    };
    cacheService = { delByPrefix: jest.fn().mockResolvedValue(undefined) };
    activityLogService = { log: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScheduledPublisherService,
        { provide: PrismaService, useValue: prisma },
        { provide: SearchService, useValue: searchService },
        { provide: CacheService, useValue: cacheService },
        { provide: ActivityLogService, useValue: activityLogService },
      ],
    }).compile();

    service = module.get(ScheduledPublisherService);
  });

  afterEach(() => jest.clearAllMocks());

  it('should publish an article whose scheduled time has passed', async () => {
    prisma.article.findMany.mockResolvedValue([scheduledArticle()]);

    const published = await service.publishDue(new Date('2026-08-11T06:00:43Z'));

    expect(published).toBe(1);
    expect(prisma.article.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ArticleStatus.PUBLISHED }),
      }),
    );
  });

  /**
   * A story set for 06:00 and picked up at 06:00:43 must read as 06:00 — the
   * ordering of the front page depends on publishedAt, so stamping the moment
   * the poller happened to notice would shuffle the running order.
   */
  it('should publish with the intended time, not the time it was noticed', async () => {
    const intended = new Date('2026-08-11T06:00:00Z');
    prisma.article.findMany.mockResolvedValue([
      scheduledArticle({ scheduledAt: intended }),
    ]);

    await service.publishDue(new Date('2026-08-11T06:00:43Z'));

    const call = prisma.article.updateMany.mock.calls[0][0];
    expect(call.data.publishedAt).toEqual(intended);
  });

  /**
   * The status stays in the WHERE clause so a second replica — or an editor
   * hitting Publish manually a moment earlier — cannot cause a double publish.
   */
  it('should only promote rows still in SCHEDULED', async () => {
    prisma.article.findMany.mockResolvedValue([scheduledArticle()]);

    await service.publishDue();

    const call = prisma.article.updateMany.mock.calls[0][0];
    expect(call.where).toEqual(
      expect.objectContaining({ status: ArticleStatus.SCHEDULED }),
    );
  });

  it('should not count an article another worker already published', async () => {
    prisma.article.findMany.mockResolvedValue([scheduledArticle()]);
    prisma.article.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.publishDue()).resolves.toBe(0);
    expect(searchService.indexArticle).not.toHaveBeenCalled();
  });

  it('should query only for articles that are actually due', async () => {
    const now = new Date('2026-08-11T06:00:00Z');

    await service.publishDue(now);

    const where = prisma.article.findMany.mock.calls[0][0].where;
    expect(where.status).toBe(ArticleStatus.SCHEDULED);
    expect(where.scheduledAt).toEqual({ not: null, lte: now });
  });

  it('should purge article caches so the story becomes visible', async () => {
    prisma.article.findMany.mockResolvedValue([scheduledArticle()]);

    await service.publishDue();

    expect(cacheService.delByPrefix).toHaveBeenCalledWith('articles');
  });

  it('should not purge caches when nothing was published', async () => {
    prisma.article.findMany.mockResolvedValue([]);

    await service.publishDue();

    expect(cacheService.delByPrefix).not.toHaveBeenCalled();
  });

  /** One bad article must not strand the rest of the queue. */
  it('should keep going when a single article fails', async () => {
    prisma.article.findMany.mockResolvedValue([
      scheduledArticle({ id: 'bad', slug: 'bad' }),
      scheduledArticle({ id: 'good', slug: 'good' }),
    ]);
    prisma.article.updateMany
      .mockRejectedValueOnce(new Error('deadlock'))
      .mockResolvedValueOnce({ count: 1 });

    await expect(service.publishDue()).resolves.toBe(1);
  });

  /** A cron that throws takes the scheduler's opinion of the job with it. */
  it('should never let the cron entry point reject', async () => {
    prisma.article.findMany.mockRejectedValue(new Error('database is down'));

    await expect(service.handleCron()).resolves.toBeUndefined();
  });

  it('should skip a tick while the previous run is still in flight', async () => {
    let release: (() => void) | undefined;
    prisma.article.findMany.mockImplementation(
      () => new Promise((resolve) => {
        release = () => resolve([]);
      }),
    );

    const first = service.handleCron();
    await service.handleCron(); // should return immediately

    expect(prisma.article.findMany).toHaveBeenCalledTimes(1);

    release?.();
    await first;
  });
});
