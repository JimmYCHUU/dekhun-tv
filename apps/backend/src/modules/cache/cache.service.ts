import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../auth/redis.service.js';

/** A value that may appear in a cache key. */
export type CacheKeyPart = string | number | boolean | null | undefined;

/**
 * Deepest page that earns a cache slot. Real readers never get here; crawlers
 * and `?page=1..100000` scans do, and every one of them would otherwise mint a
 * distinct 60s key and evict something a real reader wanted.
 */
const MAX_CACHED_PAGE = 20;

/**
 * Largest page size worth a cache slot. PaginationQueryDto allows up to 100,
 * but the front-end asks for 6–20; larger pages are bulk pulls whose responses
 * are big enough that caching them is a net loss on a 256MB allkeys-lru Redis.
 */
const MAX_CACHED_LIMIT = 50;

/** Longest single key segment. Slugs are far shorter; long values are junk. */
const MAX_SEGMENT_LENGTH = 64;

/**
 * Namespaces are written by us, not by callers, so they may contain `:`.
 */
const NAMESPACE_PATTERN = /^[a-z0-9:_-]+$/;

/**
 * Values allowed verbatim in a key: letters (Bengali included), digits, dot,
 * dash, underscore. Everything else — quotes, spaces, `*`, control characters —
 * is refused rather than stripped, because stripping would let two different
 * inputs collapse onto one key and serve each other's cached response.
 */
const SEGMENT_PATTERN = /^[\p{L}\p{N}._-]+$/u;

/**
 * Generic caching service built on Redis.
 * Provides get-or-set pattern with TTL for API responses.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  /**
   * Requests currently being computed, keyed by cache key. Without this, N
   * concurrent misses on a hot key (the homepage, one second after a purge)
   * each run the same query. Per-process: it collapses the stampede inside one
   * API instance, which is where the burst actually arrives.
   */
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly redis: RedisService) {}

  /**
   * Build a bounded, normalised cache key.
   *
   * Convention: `buildKey('articles:pub', { category, tag, lang }, { page, limit })`
   * yields `articles:pub:category=sports:lang=all:tag=all:p1:l20` — parts sorted
   * by name so key identity does not depend on argument order, empty values
   * rendered as `all`, and a trailing `pN:lM` when pagination is supplied.
   *
   * Returns **null** when the request must not be cached at all: a value that
   * is too long or contains characters a slug never has, or pagination past the
   * bounds above. `getOrSet` treats a null key as "always run the factory", so
   * callers can pass the result straight through.
   *
   * Callers must only pass values from a bounded domain (validated slugs,
   * validated pagination). This helper enforces the bounds it can see; it
   * cannot know that `?category=<random>` names no real category.
   */
  buildKey(
    namespace: string,
    parts: Record<string, CacheKeyPart> = {},
    pagination?: { page: number; limit: number },
  ): string | null {
    if (!NAMESPACE_PATTERN.test(namespace)) {
      // A bad namespace is our bug, not user input — surface it immediately.
      throw new Error(`Invalid cache namespace: ${namespace}`);
    }

    const segments: string[] = [];

    for (const name of Object.keys(parts).sort()) {
      const raw = parts[name];
      if (raw === undefined || raw === null || raw === '') {
        segments.push(`${name}=all`);
        continue;
      }

      // Deliberately not lower-cased or trimmed: slug lookups are exact, so
      // folding `Sports` onto `sports` would hand one request the other's
      // cached response. Values that differ must land on different keys.
      const value = String(raw);
      if (value.length > MAX_SEGMENT_LENGTH || !SEGMENT_PATTERN.test(value)) {
        return null;
      }
      segments.push(`${name}=${value}`);
    }

    if (pagination) {
      const { page, limit } = pagination;
      if (
        !Number.isInteger(page) ||
        !Number.isInteger(limit) ||
        page < 1 ||
        page > MAX_CACHED_PAGE ||
        limit < 1 ||
        limit > MAX_CACHED_LIMIT
      ) {
        return null;
      }
      segments.push(`p${page}`, `l${limit}`);
    }

    return `${namespace}:${segments.join(':')}`;
  }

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
   * Atomically increment a counter.
   *
   * Counters live outside the `cache:` namespace: a cached value may be
   * evicted freely, but a pending view count is data that has not yet reached
   * Postgres and must not be silently dropped by an LRU eviction of the cache
   * key-space. Returns null when Redis is unreachable so callers can decide
   * whether to degrade or fall back.
   */
  async increment(
    key: string,
    amount = 1,
    ttlSeconds?: number,
  ): Promise<number | null> {
    try {
      return await this.redis.incrBy(`counter:${key}`, amount, ttlSeconds);
    } catch (err) {
      this.logger.warn(`Counter increment failed for ${key}`, err);
      return null;
    }
  }

  /** Read a counter without clearing it. */
  async readCounter(key: string): Promise<number> {
    try {
      const raw = await this.redis.get(`counter:${key}`);
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? parsed : 0;
    } catch {
      return 0;
    }
  }

  /**
   * Read every counter under a prefix without clearing them, as
   * `{ suffix: value }`.
   *
   * Used to overlay not-yet-flushed values onto stored ones so a number keeps
   * moving between flushes instead of appearing frozen.
   */
  async readCounters(prefix: string): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    try {
      const keys = await this.redis.scanKeys(`counter:${prefix}*`);
      const offset = `counter:${prefix}`.length;
      await Promise.all(
        keys.map(async (key) => {
          const value = Number(await this.redis.get(key));
          if (Number.isFinite(value) && value !== 0) {
            out[key.slice(offset)] = value;
          }
        }),
      );
    } catch (err) {
      this.logger.warn(`Counter read failed for ${prefix}`, err);
    }
    return out;
  }

  /**
   * Drain every counter under a prefix, returning `{ suffix: value }`.
   *
   * Read-and-delete is atomic per key, so a counter incremented while the
   * flush is in flight starts a fresh window rather than being double-counted
   * or lost.
   */
  async drainCounters(prefix: string): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    try {
      const keys = await this.redis.scanKeys(`counter:${prefix}*`);
      for (const key of keys) {
        const raw = await this.redis.getAndDelete(key);
        const value = Number(raw);
        if (!Number.isFinite(value) || value === 0) continue;
        out[key.slice(`counter:${prefix}`.length)] = value;
      }
    } catch (err) {
      this.logger.warn(`Counter drain failed for ${prefix}`, err);
    }
    return out;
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
   *
   * A null key (see `buildKey`) means the request is not cacheable — the
   * factory runs and nothing is written.
   */
  async getOrSet<T>(
    key: string | null,
    ttlSeconds: number,
    factory: () => Promise<T>,
  ): Promise<T> {
    if (key === null) {
      return factory();
    }

    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    // Someone else is already computing this key — wait for their result
    // instead of issuing an identical query.
    const pending = this.inFlight.get(key);
    if (pending) {
      return (await pending) as T;
    }

    const run = (async () => {
      const fresh = await factory();
      await this.set(key, fresh, ttlSeconds);
      return fresh;
    })();

    this.inFlight.set(key, run);
    try {
      return await run;
    } finally {
      this.inFlight.delete(key);
    }
  }
}
