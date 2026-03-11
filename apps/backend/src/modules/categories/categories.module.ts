import { Module } from '@nestjs/common';
import { CategoriesService } from './categories.service.js';
import {
  CategoriesPublicController,
  CategoriesAdminController,
} from './categories.controller.js';

@Module({
  controllers: [CategoriesPublicController, CategoriesAdminController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
