import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Redis service for storing refresh tokens & OTPs.
 * Connects to the Redis instance defined by REDIS_URL env var.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(private readonly configService: ConfigService) {
    const redisUrl = this.configService.getOrThrow<string>('REDIS_URL');

    this.client = new Redis(redisUrl, {
      // Keep reconnecting with backoff rather than giving up on the first blip.
      retryStrategy: (times) => Math.min(times * 200, 5_000),
      // Fail a command rather than queueing it forever when Redis is unreachable,
      // so callers get an error they can degrade on instead of hanging.
      maxRetriesPerRequest: 3,
      enableOfflineQueue: false,
    });

    // ioredis emits 'error' on the client during connection loss. An
    // EventEmitter 'error' event with no listener is an *uncaught exception*,
    // which terminates the Node process — so a brief Redis restart used to take
    // the entire API down rather than just degrading caching and sessions.
    this.client.on('error', (err) => {
      this.logger.error(`Redis connection error: ${err.message}`);
    });

    this.client.on('reconnecting', () => {
      this.logger.warn('Redis reconnecting…');
    });

    this.client.on('ready', () => {
      this.logger.log('Redis connection established');
    });
  }

  /** True when the client currently has a usable connection. */
  get isReady(): boolean {
    return this.client.status === 'ready';
  }

  async onModuleDestroy(): Promise<void> {
    // `quit` rejects if the socket is already gone; disconnect is the safe floor.
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  /** Store a key-value pair with a TTL in seconds */
  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, 'EX', ttlSeconds);
  }

  /** Retrieve a value by key (null if expired or missing) */
  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  /** Delete a key */
  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  /**
   * Atomically increment a counter, returning the new value.
   *
   * Used for buffered view counts. A read-modify-write over a JSON blob loses
   * increments under exactly the traffic spike the buffer exists to absorb;
   * INCR is atomic server-side, so concurrent readers of the same hot article
   * cannot clobber each other.
   *
   * The TTL is applied only when the key is created, so a busy article's
   * counter is not perpetually extended and then dropped mid-flush.
   */
  async incrBy(key: string, amount = 1, ttlSeconds?: number): Promise<number> {
    const value = await this.client.incrby(key, amount);
    if (ttlSeconds && value === amount) {
      await this.client.expire(key, ttlSeconds);
    }
    return value;
  }

  /** Collect every key matching a glob pattern via SCAN (non-blocking). */
  async scanKeys(pattern: string, batch = 200): Promise<string[]> {
    const found: string[] = [];
    let cursor = '0';
    do {
      const [next, keys] = await this.client.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        batch,
      );
      cursor = next;
      found.push(...keys);
    } while (cursor !== '0');
    return found;
  }

  /**
   * Read and delete in one round trip, so a concurrent flush cannot double-count.
   * Returns the value the key held at the moment it was removed.
   */
  async getAndDelete(key: string): Promise<string | null> {
    const [[, value]] = (await this.client
      .multi()
      .get(key)
      .del(key)
      .exec()) as Array<[Error | null, string | null]>;
    return value ?? null;
  }

  /** Delete all keys matching a glob pattern via SCAN (non-blocking) */
  async delByPattern(pattern: string): Promise<number> {
    let deleted = 0;
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await this.client.del(...keys);
        deleted += keys.length;
      }
    } while (cursor !== '0');
    return deleted;
  }
}
