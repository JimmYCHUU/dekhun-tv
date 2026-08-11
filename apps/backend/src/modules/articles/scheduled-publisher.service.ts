import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ArticleStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SearchService } from '../search/search.service.js';
import { CacheService } from '../cache/cache.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';

/**
 * Publishes articles whose scheduled time has arrived.
 *
 * `ArticleStatus.SCHEDULED` and `Article.scheduledAt` existed end to end — in
 * the enum, on the model, in the DTO, and as a filter tab in the CMS — but
 * nothing ever promoted a scheduled article. An editor could set a story for
 * 6am and it would simply sit there forever. This is the missing half.
 *
 * Deliberately a poll rather than a per-article timer: timers do not survive a
 * restart, and a restart is exactly when a missed publication is least
 * noticeable. Polling also self-heals — anything missed during downtime
 * publishes on the next tick, because the query is "due and not yet published"
 * rather than "due in the last minute".
 */
@Injectable()
export class ScheduledPublisherService {
  private readonly logger = new Logger(ScheduledPublisherService.name);

  /** Guards against overlap if a run outlives the interval. */
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly searchService: SearchService,
    private readonly cacheService: CacheService,
    private readonly activityLogService: ActivityLogService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'publish-scheduled-articles' })
  async handleCron(): Promise<void> {
    if (this.running) {
      this.logger.warn('Previous scheduled-publish run still in flight; skipping');
      return;
    }
    this.running = true;
    try {
      await this.publishDue();
    } catch (err) {
      // A cron that throws takes the scheduler's opinion of this job with it.
      this.logger.error('Scheduled publish run failed', err as Error);
    } finally {
      this.running = false;
    }
  }

  /**
   * Promote every article whose scheduled time has passed.
   *
   * Returns the number published, so a test or an admin action can drive this
   * directly rather than waiting for a tick.
   */
  async publishDue(now = new Date()): Promise<number> {
    const due = await this.prisma.article.findMany({
      where: {
        status: ArticleStatus.SCHEDULED,
        scheduledAt: { not: null, lte: now },
      },
      // Bounded so a large backlog (a botched bulk schedule, a long outage)
      // cannot turn one tick into a multi-minute transaction.
      take: 50,
      orderBy: { scheduledAt: 'asc' },
      select: {
        id: true,
        slug: true,
        titleBn: true,
        authorId: true,
        scheduledAt: true,
      },
    });

    if (due.length === 0) return 0;

    let published = 0;

    for (const article of due) {
      try {
        // Conditional update: `status` is still in the WHERE clause, so if
        // another replica (or an editor hitting Publish manually) got there
        // first, this updates zero rows instead of double-publishing.
        const result = await this.prisma.article.updateMany({
          where: { id: article.id, status: ArticleStatus.SCHEDULED },
          data: {
            status: ArticleStatus.PUBLISHED,
            // Use the intended time, not the moment the poller noticed. A
            // story scheduled for 06:00 and picked up at 06:00:43 should read
            // as 06:00 — the ordering of the front page depends on it.
            publishedAt: article.scheduledAt ?? now,
          },
        });

        if (result.count === 0) continue;
        published += 1;

        const full = await this.prisma.article.findUnique({
          where: { id: article.id },
          include: {
            category: true,
            author: { select: { id: true, name: true, avatarUrl: true } },
            articleTags: { include: { tag: true } },
          },
        });

        if (full) {
          // Search and cache must not be able to fail the publication itself —
          // the article is already live at this point.
          this.searchService.indexArticle(full).catch(() => {});
        }

        this.activityLogService
          .log({
            userId: article.authorId,
            action: 'ARTICLE_PUBLISHED_SCHEDULED',
            targetType: 'Article',
            targetId: article.id,
            metadata: { slug: article.slug, titleBn: article.titleBn },
          })
          .catch(() => {});

        this.logger.log(`Published scheduled article: ${article.slug}`);
      } catch (err) {
        // One bad article must not block the rest of the queue.
        this.logger.error(
          `Failed to publish scheduled article ${article.slug}`,
          err as Error,
        );
      }
    }

    if (published > 0) {
      // The front page, category lists and breaking rail are all cached; a
      // newly published story is invisible until they are purged.
      await this.cacheService.delByPrefix('articles');
    }

    return published;
  }
}
