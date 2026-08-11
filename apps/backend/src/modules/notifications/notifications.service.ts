import { Injectable, Logger } from '@nestjs/common';
import { DeviceType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FirebaseService } from './firebase.service.js';
import type { SendNotificationDto, SubscribeDto } from './dto/index.js';

/** FCM's own multicast ceiling — also the size of one DB page of subscribers. */
const FCM_BATCH_SIZE = 500;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseService,
  ) {}

  // ─── SUBSCRIBER MANAGEMENT ──────────────────────────

  async subscribe(dto: SubscribeDto) {
    const deviceType = dto.deviceType ?? DeviceType.WEB;

    // Upsert: if token exists, reactivate it
    const subscriber = await this.prisma.pushSubscriber.upsert({
      where: { fcmToken: dto.fcmToken },
      update: { isActive: true, deviceType },
      create: { fcmToken: dto.fcmToken, deviceType, isActive: true },
    });

    this.logger.log(`Push subscriber registered: ${subscriber.id}`);
    return subscriber;
  }

  async unsubscribe(fcmToken: string) {
    await this.prisma.pushSubscriber.updateMany({
      where: { fcmToken },
      data: { isActive: false },
    });
    return { message: 'Unsubscribed from push notifications' };
  }

  async getSubscriberCount() {
    return this.prisma.pushSubscriber.count({ where: { isActive: true } });
  }

  // ─── SEND NOTIFICATIONS ─────────────────────────────

  /**
   * Send a push notification to all active subscribers via FCM.
   * Saves notification record to DB and cleans up invalid tokens.
   */
  async send(dto: SendNotificationDto, sentBy: string) {
    // Build data payload for click-through
    const data: Record<string, string> = {};
    if (dto.articleId) {
      const article = await this.prisma.article.findUnique({
        where: { id: dto.articleId },
        select: { slug: true, category: { select: { slug: true } } },
      });
      if (article) {
        data.url = `/${article.category?.slug ?? 'news'}/${article.slug}`;
      }
    }

    const { subscriberCount, successCount, failureCount } =
      await this.fanOut(dto, data);

    // Save notification record to DB
    const notification = await this.prisma.notification.create({
      data: {
        title: dto.title,
        body: dto.body,
        articleId: dto.articleId,
        sentBy,
        // Previously `successCount || subscriberCount`, which recorded a total
        // failure as a 100% delivery: zero successes fall through `||` to the
        // subscriber count. Since FIREBASE_SERVICE_ACCOUNT is empty by default,
        // that was the *normal* result — every send logged as fully delivered
        // while nothing left the building.
        recipientCount: successCount,
        failureCount,
      },
      include: {
        article: { select: { id: true, slug: true, titleBn: true } },
        sender: { select: { id: true, name: true } },
      },
    });

    this.logger.log(
      `Push notification sent: "${dto.title}" to ${subscriberCount} subscribers ` +
        `(${successCount} delivered, ${failureCount} failed)`,
    );

    return notification;
  }

  /**
   * Walk the active subscribers in id order, sending one FCM batch at a time.
   *
   * The previous implementation pulled every active token into a single array
   * before sending. At the scale this table is meant to reach that is a
   * multi-hundred-megabyte allocation in one query, and the failed-token list
   * built from it was a second copy of the same data.
   *
   * Keyset pagination (`id > lastId`) rather than Prisma's `cursor` because
   * invalid tokens are deactivated as each batch completes: a cursor row that
   * no longer matches `isActive: true` would break the scan, whereas an id
   * range filter is unaffected by rows changing behind it.
   */
  private async fanOut(
    dto: SendNotificationDto,
    data: Record<string, string>,
  ): Promise<{
    subscriberCount: number;
    successCount: number;
    failureCount: number;
  }> {
    let subscriberCount = 0;
    let successCount = 0;
    let failureCount = 0;
    let lastId: string | undefined;

    for (;;) {
      const batch = await this.prisma.pushSubscriber.findMany({
        where: {
          isActive: true,
          ...(lastId ? { id: { gt: lastId } } : {}),
        },
        select: { id: true, fcmToken: true },
        orderBy: { id: 'asc' },
        take: FCM_BATCH_SIZE,
      });

      if (batch.length === 0) break;

      lastId = batch[batch.length - 1].id;
      subscriberCount += batch.length;

      const result = await this.firebase.sendMulticast(
        batch.map((s) => s.fcmToken),
        { title: dto.title, body: dto.body },
        data,
      );
      successCount += result.successCount;
      failureCount += result.failureCount;

      // Deactivate invalid tokens as we go, so a send to a large stale table
      // does not hold the whole failure list in memory until the end.
      if (result.failedTokens.length > 0) {
        await this.prisma.pushSubscriber.updateMany({
          where: { fcmToken: { in: result.failedTokens } },
          data: { isActive: false },
        });
        this.logger.warn(
          `Deactivated ${result.failedTokens.length} invalid FCM tokens`,
        );
      }

      if (batch.length < FCM_BATCH_SIZE) break;
    }

    return { subscriberCount, successCount, failureCount };
  }

  /**
   * Send breaking news notification (called from ArticlesService).
   */
  async sendBreakingNews(articleTitle: string, articleSlug: string, sentBy: string) {
    const article = await this.prisma.article.findUnique({
      where: { slug: articleSlug },
    });

    return this.send(
      {
        title: `🔴 ব্রেকিং: ${articleTitle}`,
        body: articleTitle,
        articleId: article?.id,
      },
      sentBy,
    );
  }

  // ─── NOTIFICATION HISTORY ───────────────────────────

  async findHistory(params: { page: number; limit: number }) {
    const { page, limit } = params;
    const skip = (page - 1) * limit;

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        skip,
        take: limit,
        orderBy: { sentAt: 'desc' },
        include: {
          article: { select: { id: true, slug: true, titleBn: true } },
          sender: { select: { id: true, name: true } },
        },
      }),
      this.prisma.notification.count(),
    ]);

    return {
      notifications,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}
