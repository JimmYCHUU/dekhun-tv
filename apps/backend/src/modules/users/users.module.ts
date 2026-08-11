import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { UsersAdminController } from './users.controller.js';
// UsersService needs AuthService.hashPassword to create accounts and
// RedisService to revoke sessions when a role or status changes.
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [AuthModule],
  controllers: [UsersAdminController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
