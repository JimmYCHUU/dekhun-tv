import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';

/**
 * Firebase Admin SDK service for sending push notifications via FCM.
 * Initialises the Firebase app from a service account JSON (env var).
 */
@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  private app: admin.app.App | null = null;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const serviceAccountJson = this.configService.get<string>(
      'FIREBASE_SERVICE_ACCOUNT',
    );

    if (!serviceAccountJson) {
      this.logger.warn(
        'FIREBASE_SERVICE_ACCOUNT env not set — FCM push disabled. ' +
          'Set it to enable real push notifications.',
      );
      return;
    }

    try {
      const serviceAccount = JSON.parse(serviceAccountJson);
      this.app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      this.logger.log('Firebase Admin SDK initialised ✓');
    } catch (error) {
      this.logger.error('Failed to initialise Firebase Admin SDK', error);
    }
  }

  get isInitialised(): boolean {
    return this.app !== null;
  }

  /**
   * Send FCM multicast to up to 500 tokens at a time.
   * Returns { successCount, failureCount, failedTokens }.
   */
  async sendMulticast(
    tokens: string[],
    notification: { title: string; body?: string },
    data?: Record<string, string>,
  ): Promise<{
    successCount: number;
    failureCount: number;
    failedTokens: string[];
  }> {
    if (!this.app) {
      this.logger.warn(
        'Firebase not initialised — skipping FCM multicast',
      );
      return { successCount: 0, failureCount: 0, failedTokens: [] };
    }

    const messaging = admin.messaging(this.app);
    const failedTokens: string[] = [];
    let successCount = 0;
    let failureCount = 0;

    // FCM allows max 500 tokens per multicast
    const BATCH_SIZE = 500;
    for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
      const batch = tokens.slice(i, i + BATCH_SIZE);

      try {
        const response = await messaging.sendEachForMulticast({
          tokens: batch,
          notification: {
            title: notification.title,
            body: notification.body,
          },
          data,
          webpush: {
            fcmOptions: {
              link: data?.url || '/',
            },
          },
        });

        successCount += response.successCount;
        failureCount += response.failureCount;

        // Collect failed tokens for cleanup
        response.responses.forEach((resp, idx) => {
          if (!resp.success) {
            failedTokens.push(batch[idx]);
          }
        });
      } catch (error) {
        this.logger.error(`FCM batch send failed`, error);
        failureCount += batch.length;
      }
    }

    this.logger.log(
      `FCM multicast: ${successCount} success, ${failureCount} failures`,
    );

    return { successCount, failureCount, failedTokens };
  }
}
