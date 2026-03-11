import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache.service.js';
import { AuthModule } from '../auth/auth.module.js';

/**
 * Global cache module — provides CacheService everywhere.
 * Depends on AuthModule for the shared RedisService connection.
 */
@Global()
@Module({
  imports: [AuthModule],
  providers: [CacheService],
  exports: [CacheService],
})
export class CacheModule {}
