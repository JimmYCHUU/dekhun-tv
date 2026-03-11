import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Health check endpoint for monitoring & load balancer probes.
 * GET /api/health
 */
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    const checks: Record<string, string> = {};
    const start = Date.now();

    // Database check
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      checks.database = 'error';
    }

    return {
      status: Object.values(checks).every((v) => v === 'ok')
        ? 'healthy'
        : 'degraded',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      responseTime: Date.now() - start,
      checks,
      version: process.env.npm_package_version || '1.0.0',
    };
  }
}
