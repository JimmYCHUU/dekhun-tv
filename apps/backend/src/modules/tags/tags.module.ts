import { Module } from '@nestjs/common';
import { TagsService } from './tags.service.js';
import { TagsController, TagsPublicController } from './tags.controller.js';

@Module({
  controllers: [TagsPublicController, TagsController],
  providers: [TagsService],
  exports: [TagsService],
})
export class TagsModule {}
