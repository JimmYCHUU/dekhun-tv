import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service.js';
import { FirebaseService } from './firebase.service.js';
import {
  PushPublicController,
  NotificationsAdminController,
} from './notifications.controller.js';

@Module({
  controllers: [PushPublicController, NotificationsAdminController],
  providers: [NotificationsService, FirebaseService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
