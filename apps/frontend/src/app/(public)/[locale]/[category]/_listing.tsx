import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { formatNumber } from '@/lib/format';
import type { Locale } from '@/i18n/routing';

/**
 * Shared furniture for the listing surfaces — section, tag and the article
 * page's breadcrumb.
 *
 * These lived as four hand-rolled copies (CategoryPageClient, the tag page,
 * the search page and the article page), each with its own breadcrumb markup,
 * its own pagination and its own Bengali-only empty state. Pagination in
 * particular differed on every page: two of them rendered ASCII digits inside
 * Bengali text, and none marked the current page for a screen reader.
 *
 * It sits inside the `[category]` segment rather than in `src/components`
 * because the rebuild's file ownership put both listing routes here; it is a
 * candidate for promotion once the renovation lands.
 */

/* ── Breadcrumb ───────────────────────────────────────────────────────── */

export interface Crumb {
  label: string;
  /** Omit on the final crumb — the current page is not a link to itself. */
  href?: string;
}

export async function Breadcrumb({
  items,
  className = '',
}: {
  items: Crumb[];
  className?: string;
}) {
  const t = await getTranslations('nav');

  return (
    <nav aria-label={t('breadcrumb')} className={className}>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label-sm">
        <li>
          <Link
            href="/"
            className="text-content-muted transition-colors duration-fast ease-out hover:text-content"
          >
            {t('home')}
          </Link>
        </li>
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-2">
              <span aria-hidden="true" className="text-content-muted/60">
                /
              </span>
              {item.href && !isLast ? (
                <Link
                  href={item.href}
                  className="text-content-muted transition-colors duration-fast ease-out hover:text-content"
                >
                  {item.label}
                </Link>
              ) : (
                // Only the last crumb is the current page. An intermediate
                // crumb can legitimately have no href — the tag archive's
                // "Tag" step points at nothing — and marking that one
                // aria-current too puts two "current page" markers in one
                // trail, which is worse than none.
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={
                    isLast ? 'font-medium text-content' : 'text-content-muted'
                  }
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ── Section heading ──────────────────────────────────────────────────── */

/**
 * The broadcast rule: a heavy accent stub against a hairline. It reads as a
 * channel's on-screen strap rather than as a decorated <h2>.
 */
export function SectionHeading({
  children,
  as: Tag = 'h2',
  action,
}: {
  children: React.ReactNode;
  as?: 'h2' | 'h3';
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 border-b border-line pb-3">
      <Tag className="relative pl-4 text-head-sm font-bold text-content before:absolute before:left-0 before:top-1 before:h-[1.1em] before:w-1 before:bg-accent">
        {children}
      </Tag>
      {action}
    </div>
  );
}

/* ── States ───────────────────────────────────────────────────────────── */

/** Nothing published here yet — a real answer, not an error. */
export function EmptyNotice({
  message,
  action,
}: {
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-16 text-center">
      <p className="text-body text-content-secondary">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/**
 * The backend could not be reached.
 *
 * Deliberately NOT a 404: a rate-limited or timed-out request served as "not
 * found" is how a live story disappears from Google's index. The URL stays
 * valid, the page says so, and the next crawl gets the real thing.
 */
export async function UnavailableNotice() {
  const t = await getTranslations('error');

  return (
    <div
      role="status"
      className="rounded-lg border border-line bg-surface-sunken px-6 py-16 text-center"
    >
      <p className="text-head-sm font-bold text-content">{t('title')}</p>
      <p className="mx-auto mt-2 max-w-measure text-body text-pretty text-content-secondary">
        {t('offline')}
      </p>
    </div>
  );
}

/* ── Pagination ───────────────────────────────────────────────────────── */

/** Build a listing URL, omitting `page=1` so page one has a single address. */
export function listingHref(
  basePath: string,
  page: number,
  extra: Record<string, string | undefined> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
  }
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/** A window of at most five page numbers, clamped to the real range. */
function pageWindow(page: number, totalPages: number): number[] {
  const span = Math.min(5, totalPages);
  const start = Math.min(
    Math.max(1, page - Math.floor(span / 2)),
    Math.max(1, totalPages - span + 1),
  );
  return Array.from({ length: span }, (_, i) => start + i);
}

export async function Pagination({
  basePath,
  page,
  totalPages,
  locale,
  extraParams = {},
}: {
  basePath: string;
  page: number;
  totalPages: number;
  locale: Locale;
  extraParams?: Record<string, string | undefined>;
}) {
  if (totalPages <= 1) return null;

  const t = await getTranslations('pagination');
  const pages = pageWindow(page, totalPages);

  const step =
    'inline-flex h-10 min-w-10 items-center justify-center rounded-sm border border-line px-3 text-body-sm font-medium text-content-secondary transition-colors duration-fast ease-out hover:border-line-strong hover:text-content pressable';
  const inert =
    'inline-flex h-10 min-w-10 items-center justify-center rounded-sm border border-line px-3 text-body-sm font-medium text-content-muted opacity-40';

  return (
    <nav aria-label={t('label')} className="mt-10 flex justify-center">
      <ul className="flex flex-wrap items-center justify-center gap-1.5">
        <li>
          {page > 1 ? (
            <Link href={listingHref(basePath, page - 1, extraParams)} className={step}>
              {t('previous')}
            </Link>
          ) : (
            // A dead control is a span, never a link with a self-href: a
            // disabled anchor is still focusable and still navigates.
            <span className={inert} aria-hidden="true">
              {t('previous')}
            </span>
          )}
        </li>

        {pages.map((p) => {
          const current = p === page;
          return (
            <li key={p}>
              <Link
                href={listingHref(basePath, p, extraParams)}
                aria-label={t('goToPage', { page: p })}
                aria-current={current ? 'page' : undefined}
                className={
                  current
                    ? 'inline-flex h-10 min-w-10 items-center justify-center rounded-sm bg-accent px-3 text-body-sm font-semibold text-accent-contrast'
                    : step
                }
              >
                <span data-numeric>{formatNumber(p, locale)}</span>
              </Link>
            </li>
          );
        })}

        <li>
          {page < totalPages ? (
            <Link href={listingHref(basePath, page + 1, extraParams)} className={step}>
              {t('next')}
            </Link>
          ) : (
            <span className={inert} aria-hidden="true">
              {t('next')}
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}

/* ── URL helpers shared by the routes ─────────────────────────────────── */

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

/** Absolute origin, for canonicals, JSON-LD and og:image. */
export function siteOrigin(): string {
  return SITE_URL;
}

/**
 * A locale-prefixed path. Bengali is the default locale and therefore
 * unprefixed; English lives under `/en`.
 */
export function localePath(locale: Locale, path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return locale === 'bn' ? clean : `/${locale}${clean}`;
}

/** Promote a possibly-relative asset URL to an absolute one. */
export function absoluteUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

/**
 * `meta` comes off the API envelope as `unknown` — deliberately, since a
 * caller that assumes a shape it never checked is how `totalPages` became
 * `undefined` and pagination silently vanished.
 */
export function paginationMeta(meta: unknown): { total: number; totalPages: number } {
  if (meta && typeof meta === 'object') {
    const m = meta as Record<string, unknown>;
    return {
      total: typeof m.total === 'number' ? m.total : 0,
      totalPages: typeof m.totalPages === 'number' ? m.totalPages : 0,
    };
  }
  return { total: 0, totalPages: 0 };
}

/** `?page=` is user input: anything that is not a positive integer is page 1. */
export function parsePage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  // A crawler following a malformed link must not be able to ask for page
  // 10^9 and make us issue an unbounded offset query upstream.
  return Math.min(parsed, 500);
}

/** First value of a possibly-repeated query parameter. */
export function firstParam(raw: string | string[] | undefined): string | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value?.trim() ? value.trim() : undefined;
}
