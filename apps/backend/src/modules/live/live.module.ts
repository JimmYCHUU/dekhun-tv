import { Module } from '@nestjs/common';
import { LiveService } from './live.service.js';
import {
  LiveAdminController,
  LivePublicController,
} from './live.controller.js';

/**
 * Live TV: the channel configuration and the broadcast schedule.
 *
 * No imports needed — PrismaModule, CacheModule and ActivityLogModule are all
 * `@Global()`.
 */
@Module({
  controllers: [LivePublicController, LiveAdminController],
  providers: [LiveService],
  exports: [LiveService],
})
export class LiveModule {}
