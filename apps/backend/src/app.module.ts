import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { envValidationSchema } from './common/config/env.validation';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { ArticlesModule } from './modules/articles/articles.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { TagsModule } from './modules/tags/tags.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ActivityLogModule } from './modules/activity-log/activity-log.module';
import { SearchModule } from './modules/search/search.module';
import { CacheModule } from './modules/cache/cache.module';
import { HealthModule } from './modules/health/health.module';
import { UsersModule } from './modules/users/users.module';
import { LiveModule } from './modules/live/live.module';

@Module({
  imports: [
    // Load .env variables globally, validating them at boot.
    // Without a schema, a missing or misspelled variable fails deep inside a
    // request handler at some later point rather than loudly at startup —
    // which is how FRONTEND_URL and BACKEND_PUBLIC_URL went unnoticed.
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false },
    }),

    // Global rate limiting (SRS §8.2).
    //
    // The limit is deliberately generous because a single visitor's page view
    // fans out into several API calls, and server-side rendering means many of
    // those arrive from one address. Sensitive routes (login, password reset)
    // carry their own much tighter @Throttle, and public read endpoints opt out
    // via @SkipThrottle — caching, not throttling, is what protects those.
    //
    // Requires `trust proxy` in main.ts, otherwise every request behind
    // Cloudflare is attributed to the edge IP and the whole world shares one
    // bucket.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),

    // Cron infrastructure. The package was a dependency but was never
    // registered, so @Cron decorators anywhere in the app were inert — which is
    // why SCHEDULED articles never published.
    //
    // In a multi-replica deployment every replica runs these jobs. The
    // scheduled publisher is safe under that (it promotes with a conditional
    // updateMany, so a loser updates zero rows), but any future job that is not
    // idempotent needs a Redis lock.
    ScheduleModule.forRoot(),

    // Database
    PrismaModule,

    // Authentication & RBAC
    AuthModule,

    // Global caching (Phase 5)
    CacheModule,

    // CMS Feature Modules (Phase 2)
    ArticlesModule,
    CategoriesModule,
    TagsModule,
    MediaModule,
    NotificationsModule,
    ActivityLogModule,
    SearchModule,
    LiveModule,
    UsersModule,

    // Health check (Phase 7)
    HealthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Apply rate limiting globally
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Map Prisma/unknown errors to correct status codes and hold every error
    // response to the { data, error, meta } contract.
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
