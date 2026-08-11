import { Module } from '@nestjs/common';
import { ArticlesService } from './articles.service.js';
import {
  ArticlesPublicController,
  ArticlesAdminController,
} from './articles.controller.js';
import { ScheduledPublisherService } from './scheduled-publisher.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SearchModule } from '../search/search.module.js';

@Module({
  imports: [NotificationsModule, SearchModule],
  controllers: [ArticlesPublicController, ArticlesAdminController],
  providers: [ArticlesService, ScheduledPublisherService],
  exports: [ArticlesService, ScheduledPublisherService],
})
export class ArticlesModule {}
