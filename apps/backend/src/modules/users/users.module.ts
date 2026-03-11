import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { UsersAdminController } from './users.controller.js';

@Module({
  controllers: [UsersAdminController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
