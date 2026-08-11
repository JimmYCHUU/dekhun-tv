import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { HealthService } from './health.service.js';

/**
 * Health endpoints for monitoring, load balancers and the container healthcheck.
 *
 *   GET /api/health        → readiness (503 when a critical dependency is down)
 *   GET /api/health/ready  → the same probe, named explicitly
 *   GET /api/health/live   → liveness (200 whenever the process can answer)
 *
 * The split matters because the two probes drive different actions. Liveness
 * answers "should this container be restarted?" — restarting the API because
 * Postgres is down only adds an outage to an outage. Readiness answers "should
 * this container receive traffic?", and that is the question the old single
 * endpoint got wrong: it reported `status: 'degraded'` in the body but always
 * with HTTP 200, and `wget --spider` — the container healthcheck — reads only
 * the status code. An instance with a dead database therefore stayed in
 * rotation indefinitely.
 */
/**
 * Public read endpoint — exempt from the global throttler.
 *
 * Server-side rendering means one visitor's page view arrives as several
 * requests from a single origin (the frontend container), so a shared per-IP
 * bucket would cap the entire site at a handful of renders per minute and
 * serve 429s — which the frontend turns into 404s for crawlers. Read traffic
 * is protected by caching and by the edge, not by this guard.
 */
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly exposeDetails: boolean;

  constructor(
    private readonly health: HealthService,
    configService: ConfigService,
  ) {
    // Uptime and version are free reconnaissance on an unauthenticated
    // endpoint — a known version pins the exact CVE set, and uptime dates the
    // last patch. Opt in explicitly where the endpoint is not public.
    this.exposeDetails =
      configService.get<string>('HEALTH_DETAILS') === 'true';
  }

  /**
   * Liveness: deliberately touches nothing but the event loop. If this cannot
   * answer, the process is wedged and a restart is the correct response.
   */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Readiness under the path the existing healthcheck and probes already use. */
  @Get()
  check(@Res({ passthrough: true }) res: Response) {
    return this.ready(res);
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const start = Date.now();
    const report = await this.health.readiness();

    // Set the status directly rather than throwing ServiceUnavailableException:
    // the global exception filter collapses every error body to
    // { data, error, meta } with a single string, which would discard the
    // per-dependency breakdown that makes this endpoint worth calling.
    res.status(report.ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);

    return {
      status: report.status,
      timestamp: new Date().toISOString(),
      checks: report.checks,
      ...(this.exposeDetails
        ? {
            uptime: process.uptime(),
            responseTime: Date.now() - start,
            version: process.env.npm_package_version || '1.0.0',
          }
        : {}),
    };
  }
}
