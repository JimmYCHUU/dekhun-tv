import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { AuthModule } from '../auth/auth.module.js';

/**
 * AuthModule is imported only for its exported RedisService — probing the same
 * client the rest of the app uses, rather than opening a second connection that
 * could be healthy while the real one is not.
 */
@Module({
  imports: [AuthModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
