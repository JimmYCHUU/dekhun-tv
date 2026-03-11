import { Injectable, Logger } from '@nestjs/common';
import { DeviceType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FirebaseService } from './firebase.service.js';
import type { SendNotificationDto, SubscribeDto } from './dto/index.js';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseService,
  ) {}

  // ─── SUBSCRIBER MANAGEMENT ──────────────────────────

  async subscribe(dto: SubscribeDto) {
    const deviceType = (dto.deviceType as DeviceType) || DeviceType.WEB;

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
    // Fetch all active subscriber tokens
    const subscribers = await this.prisma.pushSubscriber.findMany({
      where: { isActive: true },
      select: { fcmToken: true },
    });

    const tokens = subscribers.map((s) => s.fcmToken);
    const subscriberCount = tokens.length;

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

    // Send via Firebase (batched, handles gracefully if not initialised)
    let successCount = 0;
    let failedTokens: string[] = [];

    if (tokens.length > 0) {
      const result = await this.firebase.sendMulticast(
        tokens,
        { title: dto.title, body: dto.body },
        data,
      );
      successCount = result.successCount;
      failedTokens = result.failedTokens;

      // Deactivate invalid tokens
      if (failedTokens.length > 0) {
        await this.prisma.pushSubscriber.updateMany({
          where: { fcmToken: { in: failedTokens } },
          data: { isActive: false },
        });
        this.logger.warn(
          `Deactivated ${failedTokens.length} invalid FCM tokens`,
        );
      }
    }

    // Save notification record to DB
    const notification = await this.prisma.notification.create({
      data: {
        title: dto.title,
        body: dto.body,
        articleId: dto.articleId,
        sentBy,
        recipientCount: successCount || subscriberCount,
      },
      include: {
        article: { select: { id: true, slug: true, titleBn: true } },
        sender: { select: { id: true, name: true } },
      },
    });

    this.logger.log(
      `Push notification sent: "${dto.title}" to ${subscriberCount} subscribers (${successCount} delivered)`,
    );

    return notification;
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

  async findHistory(params: { page?: number; limit?: number }) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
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
