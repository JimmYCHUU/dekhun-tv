import { Module } from '@nestjs/common';
import { ArticlesService } from './articles.service.js';
import {
  ArticlesPublicController,
  ArticlesAdminController,
} from './articles.controller.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SearchModule } from '../search/search.module.js';

@Module({
  imports: [NotificationsModule, SearchModule],
  controllers: [ArticlesPublicController, ArticlesAdminController],
  providers: [ArticlesService],
  exports: [ArticlesService],
})
export class ArticlesModule {}
