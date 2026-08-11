import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../auth/redis.service.js';

/** Outcome of a single dependency probe. */
export type ProbeState = 'ok' | 'error';

export interface ReadinessReport {
  /** False when a *critical* dependency is unusable — the caller must emit 503. */
  ready: boolean;
  status: 'healthy' | 'degraded' | 'unhealthy';
  checks: Record<string, ProbeState>;
}

/**
 * Every probe must finish well inside the container healthcheck's own timeout
 * (10s in docker-compose.prod.yml). Without a ceiling, a half-open socket to
 * Postgres or MeiliSearch turns readiness into a hang, and a hanging probe is
 * indistinguishable from a slow-but-healthy one until the healthcheck itself
 * gives up.
 */
const PROBE_TIMEOUT_MS = 2_000;

/**
 * Dependency probes behind the health endpoints.
 *
 * Split into critical (Postgres, Redis) and optional (MeiliSearch) because the
 * two failure modes want different responses: a node that cannot reach its
 * database must leave the load-balancer rotation, whereas a node that merely
 * cannot search should keep serving articles.
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private readonly meiliUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly configService: ConfigService,
  ) {
    this.meiliUrl = this.configService.get<string>(
      'MEILI_URL',
      'http://meilisearch:7700',
    );
  }

  /** Probe every dependency in parallel and classify the result. */
  async readiness(): Promise<ReadinessReport> {
    const [database, redis, search] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkSearch(),
    ]);

    // Postgres backs every read and Redis holds refresh tokens and OTPs, so
    // without either the instance can neither serve nor authenticate. Search is
    // one feature, not the site.
    const ready = database === 'ok' && redis === 'ok';
    const status: ReadinessReport['status'] = !ready
      ? 'unhealthy'
      : search === 'ok'
        ? 'healthy'
        : 'degraded';

    return { ready, status, checks: { database, redis, search } };
  }

  private checkDatabase(): Promise<ProbeState> {
    return this.probe('database', async () => {
      await this.prisma.$queryRaw`SELECT 1`;
    });
  }

  private async checkRedis(): Promise<ProbeState> {
    // RedisService runs with `enableOfflineQueue: false`, so its connection
    // status is already an accurate signal — a PING would only add a round trip
    // to a probe that runs every 30 seconds per container.
    return this.redis.isReady ? 'ok' : 'error';
  }

  private checkSearch(): Promise<ProbeState> {
    return this.probe('search', async () => {
      // MeiliSearch's /health is unauthenticated by design, so this needs no
      // master key and stays valid if the key is rotated.
      const response = await fetch(`${this.meiliUrl}/health`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`MeiliSearch responded ${response.status}`);
      }
    });
  }

  private async probe(
    name: string,
    run: () => Promise<void>,
  ): Promise<ProbeState> {
    try {
      await withTimeout(run(), PROBE_TIMEOUT_MS);
      return 'ok';
    } catch (error) {
      // Logged, never returned to the client: probe errors carry connection
      // strings and internal hostnames.
      this.logger.warn(
        `Health probe "${name}" failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return 'error';
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`probe timed out after ${ms}ms`)),
      ms,
    );
  });
  return Promise.race([promise, expiry]).finally(() => clearTimeout(timer));
}
