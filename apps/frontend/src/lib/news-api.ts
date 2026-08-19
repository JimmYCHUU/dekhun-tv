import 'server-only';
import type {
  ApiResponse,
  Article,
  Category,
  LiveState,
  ProgrammeOccurrence,
  Tag,
} from '@/lib/types';

/**
 * Server-side news API client.
 *
 * Replaces per-page inline `fetch` calls that every one of them passed
 * `cache: 'no-store'`. That meant the homepage issued eight uncached upstream
 * requests on every single visit, so Postgres was hit for every reader and the
 * Redis cache the backend maintains never benefited the site at all. For a
 * news platform that is the scaling ceiling.
 *
 * Three things this fixes:
 *
 *  - **Caching.** Responses are cached and revalidated on a short window, and
 *    tagged so a publish can purge exactly what it changed.
 *  - **Failure is distinguishable from emptiness.** Every previous helper
 *    collapsed a 404, a 500, a timeout and a rate-limit into `null`, so a
 *    missing article and a broken backend were indistinguishable — which is
 *    how a 429 became a hard 404 served to crawlers.
 *  - **Timeouts.** There were none. A hung backend hung the render.
 */

const API_BASE =
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api';

/** Upstream must answer within this or we treat it as unavailable. */
const TIMEOUT_MS = 6_000;

/**
 * Revalidation windows.
 *
 * Breaking news is the most time-sensitive surface, so it gets the shortest
 * window; evergreen pages can afford longer. These are ISR windows, not cache
 * headers — a publish also purges by tag, so these are the ceiling on staleness
 * if a purge is missed, not the expected latency.
 */
export const REVALIDATE = {
  breaking: 15,
  // Shorter than the homepage: an on-air handover is time-visible in a way a
  // section list is not, and Next's Data Cache keys on URL, so the site-wide
  // on-air bar's fetch is deduped across every route — one upstream request per
  // window for the whole site, not one per page.
  live: 20,
  homepage: 45,
  list: 60,
  article: 120,
  taxonomy: 600,
} as const;

/** Cache tags, so a mutation can purge precisely. */
export const TAGS = {
  articles: 'articles',
  breaking: 'articles:breaking',
  mostRead: 'articles:most-read',
  category: (slug: string) => `category:${slug}`,
  tag: (slug: string) => `tag:${slug}`,
  article: (slug: string) => `article:${slug}`,
  taxonomy: 'taxonomy',
  live: 'live',
  schedule: 'live:schedule',
} as const;

/** Distinguishes "there is nothing" from "we could not find out". */
export type Result<T> =
  | { ok: true; data: T; meta?: unknown }
  | { ok: false; reason: 'not-found' | 'unavailable' };

const unavailable = { ok: false, reason: 'unavailable' } as const;
const notFound = { ok: false, reason: 'not-found' } as const;

async function request<T>(
  path: string,
  options: { revalidate: number; tags: string[] },
): Promise<Result<T>> {
  const url = `${API_BASE}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      next: { revalidate: options.revalidate, tags: options.tags },
    });

    if (res.status === 404) return notFound;

    if (!res.ok) {
      // A 429 in particular must not be reported as "not found": the caller
      // would render a 404 page, and if that caller is serving Googlebot the
      // story disappears from the index.
      console.error(`[news-api] ${res.status} for ${path}`);
      return unavailable;
    }

    const json = (await res.json()) as ApiResponse<T>;
    if (json.data === null || json.data === undefined) return notFound;

    return { ok: true, data: json.data, meta: json.meta };
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    console.error(
      `[news-api] ${aborted ? 'timeout' : 'error'} for ${path}`,
      aborted ? undefined : err,
    );
    return unavailable;
  } finally {
    clearTimeout(timer);
  }
}

/** Convenience for surfaces where an empty list is an acceptable degradation. */
export function orEmpty<T>(result: Result<T[]>): T[] {
  return result.ok ? result.data : [];
}

// ── Articles ──────────────────────────────────────────────────────────────

export function getLatestArticles(limit = 8) {
  return request<Article[]>(
    `/articles?limit=${limit}&sort=publishedAt&order=desc`,
    { revalidate: REVALIDATE.homepage, tags: [TAGS.articles] },
  );
}

export function getBreakingArticles() {
  return request<Article[]>('/articles/breaking', {
    revalidate: REVALIDATE.breaking,
    tags: [TAGS.articles, TAGS.breaking],
  });
}

export function getMostReadArticles(limit = 8) {
  return request<Article[]>(`/articles/most-read?limit=${limit}`, {
    revalidate: REVALIDATE.list,
    tags: [TAGS.articles, TAGS.mostRead],
  });
}

export function getArticlesByCategory(slug: string, limit = 4, page = 1) {
  return request<Article[]>(
    `/articles?category=${encodeURIComponent(slug)}&limit=${limit}&page=${page}`,
    {
      revalidate: REVALIDATE.list,
      tags: [TAGS.articles, TAGS.category(slug)],
    },
  );
}

export function getArticlesByTag(slug: string, limit = 12, page = 1) {
  return request<Article[]>(
    `/articles?tag=${encodeURIComponent(slug)}&limit=${limit}&page=${page}`,
    { revalidate: REVALIDATE.list, tags: [TAGS.articles, TAGS.tag(slug)] },
  );
}

export function getArticle(slug: string) {
  return request<Article>(`/articles/${encodeURIComponent(slug)}`, {
    revalidate: REVALIDATE.article,
    tags: [TAGS.articles, TAGS.article(slug)],
  });
}

// ── Taxonomy ──────────────────────────────────────────────────────────────

/**
 * The category list drives the header, the footer and the homepage sections.
 *
 * Those were three separate hardcoded arrays (four, counting the search
 * filters), so adding a section in the CMS changed nothing on the site. This
 * is the single source.
 */
export function getCategories() {
  return request<Category[]>('/categories', {
    revalidate: REVALIDATE.taxonomy,
    tags: [TAGS.taxonomy],
  });
}

/**
 * Tags, for the topic rail in the masthead.
 *
 * The rail wants the handful of running stories the newsroom is actually
 * chasing. Categories are the wrong source — they are the permanent furniture
 * and the nav already lists them, so a rail built from categories says the same
 * thing twice. Tags are editorial and change with the news, and the list
 * endpoint already aggregates an article count per tag, so "what is the desk on
 * right now" is answerable without inventing a `featured` flag nobody would
 * remember to set.
 */
export function getTags() {
  return request<Tag[]>('/tags', {
    revalidate: REVALIDATE.taxonomy,
    tags: [TAGS.taxonomy],
  });
}

export function getCategory(slug: string) {
  return request<Category>(`/categories/${encodeURIComponent(slug)}`, {
    revalidate: REVALIDATE.taxonomy,
    tags: [TAGS.taxonomy, TAGS.category(slug)],
  });
}

export function getTag(slug: string) {
  return request<Tag>(`/tags/${encodeURIComponent(slug)}`, {
    revalidate: REVALIDATE.taxonomy,
    tags: [TAGS.taxonomy, TAGS.tag(slug)],
  });
}

export function getTagsForCategory(slug: string) {
  return request<Tag[]>(`/tags?category=${encodeURIComponent(slug)}`, {
    revalidate: REVALIDATE.taxonomy,
    tags: [TAGS.taxonomy, TAGS.category(slug)],
  });
}

/**
 * The station's live state: stream configuration, what is on now, what is next.
 *
 * Returns a fully-formed off-air payload rather than a failure when the feature
 * is unconfigured, so a caller can render the designed off-air card without
 * distinguishing "no channel" from "channel is off".
 */
export function getLiveState() {
  return request<LiveState>('/live', {
    revalidate: REVALIDATE.live,
    tags: [TAGS.live],
  });
}

/**
 * A day's schedule. Five minutes of staleness is fine — a published running
 * order does not change minute to minute, and the *current* item within it is
 * driven by `getLiveState`, which is on a 20s window.
 */
export function getLiveSchedule(date?: string, days = 1) {
  const params = new URLSearchParams();
  if (date) params.set('date', date);
  if (days !== 1) params.set('days', String(days));
  const query = params.toString();

  return request<ProgrammeOccurrence[]>(
    `/live/schedule${query ? `?${query}` : ''}`,
    { revalidate: 300, tags: [TAGS.schedule] },
  );
}
