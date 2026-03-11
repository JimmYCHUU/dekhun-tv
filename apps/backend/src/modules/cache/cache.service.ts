import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../auth/redis.service.js';

/**
 * Generic caching service built on Redis.
 * Provides get-or-set pattern with TTL for API responses.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(private readonly redis: RedisService) {}

  /**
   * Get a cached value by key.
   * Returns parsed JSON or null if cache miss.
   */
  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(`cache:${key}`);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  /**
   * Store a value in cache with TTL in seconds.
   */
  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(`cache:${key}`, JSON.stringify(value), ttlSeconds);
    } catch (err) {
      this.logger.warn(`Cache set failed for key ${key}`, err);
    }
  }

  /**
   * Delete a cached key (e.g. on mutation).
   */
  async del(key: string): Promise<void> {
    try {
      await this.redis.del(`cache:${key}`);
    } catch (err) {
      this.logger.warn(`Cache del failed for key ${key}`, err);
    }
  }

  /**
   * Delete all cached keys matching a prefix (e.g. 'articles:pub').
   * Uses Redis SCAN so it's non-blocking for large key-spaces.
   */
  async delByPrefix(prefix: string): Promise<void> {
    try {
      const count = await this.redis.delByPattern(`cache:${prefix}*`);
      if (count > 0) {
        this.logger.log(`Cache purged ${count} keys matching ${prefix}*`);
      }
    } catch (err) {
      this.logger.warn(`Cache delByPrefix failed for ${prefix}`, err);
    }
  }

  /**
   * Get-or-set pattern: return cached value if exists,
   * otherwise call factory, store result, and return it.
   */
  async getOrSet<T>(
    key: string,
    ttlSeconds: number,
    factory: () => Promise<T>,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const fresh = await factory();
    await this.set(key, fresh, ttlSeconds);
    return fresh;
  }
}
