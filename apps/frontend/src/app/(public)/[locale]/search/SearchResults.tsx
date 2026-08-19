'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link, useRouter, type Locale } from '@/i18n/routing';
import { sanitizeHighlight } from '@/lib/sanitize';
import { formatDate, formatNumber } from '@/lib/format';
import type { ApiResponse, Category } from '@/lib/types';

/**
 * The interactive half of the search page.
 *
 * The whole page used to be `'use client'` with every string hardcoded in
 * Bengali, and it never read the language at all — so an English reader got an
 * English shell around a Bengali interface. Only this island is client code
 * now; the shell, the metadata and the section list are rendered on the server.
 *
 * All state lives in the URL. The previous version kept the query, the
 * category and both dates in React state and pushed a partial URL, so a search
 * could not be shared, Back did not restore it, and the date filters were lost
 * on every re-render triggered by a category change.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const PER_PAGE = 12;

interface SearchHit {
  id: string;
  slug: string;
  titleBn: string;
  titleEn?: string;
  subHeadline?: string;
  categorySlug: string;
  categoryNameBn: string;
  authorName: string;
  featuredImageUrl?: string;
  isBreaking: boolean;
  publishedAt?: string;
  /** MeiliSearch highlight markup. Never render without `sanitizeHighlight`. */
  _formatted?: {
    titleBn?: string;
    titleEn?: string;
    subHeadline?: string;
  };
}

interface SearchMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  processingTimeMs: number;
  query: string;
}

type SortOrder = 'relevance' | 'newest' | 'oldest';
const SORTS: SortOrder[] = ['relevance', 'newest', 'oldest'];

type Status = 'idle' | 'loading' | 'ready' | 'error';

export default function SearchResults({
  categories,
  locale,
}: {
  categories: Category[];
  locale: Locale;
}) {
  const t = useTranslations('search');
  const tError = useTranslations('error');
  const router = useRouter();
  const params = useSearchParams();

  const query = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  // Both come straight off the URL and neither can be trusted. An unrecognised
  // sort desynchronises the <select> from the request it claims to describe —
  // React finds no matching option and shows the first one while the query
  // still carries the junk value. And `Number('1e999')` is Infinity, which
  // serialises back into the upstream query string as the literal "Infinity".
  const rawSort = params.get('sort');
  const sort: SortOrder = SORTS.includes(rawSort as SortOrder)
    ? (rawSort as SortOrder)
    : 'relevance';
  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage)
    ? Math.min(Math.max(1, rawPage), 500)
    : 1;

  // The input is the one genuinely local piece of state: it has to track
  // keystrokes without a navigation per character.
  const [draft, setDraft] = useState(query);
  useEffect(() => setDraft(query), [query]);

  const [hits, setHits] = useState<SearchHit[]>([]);
  const [meta, setMeta] = useState<SearchMeta | null>(null);
  const [status, setStatus] = useState<Status>('idle');

  /** A search worth running: a term, or filters being used to browse. */
  const hasCriteria = Boolean(query.trim() || category || from || to);

  /** Section names by slug, so a hit can be labelled in the reader's language. */
  const sectionNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.slug, locale === 'en' ? (c.nameEn ?? c.nameBn) : c.nameBn);
    }
    return map;
  }, [categories, locale]);

  useEffect(() => {
    if (!hasCriteria) {
      setHits([]);
      setMeta(null);
      setStatus('idle');
      return;
    }

    // Aborting the previous request is what keeps results in order: without
    // it, a slow page-1 response can land after a fast page-2 one and
    // overwrite it.
    const controller = new AbortController();
    setStatus('loading');

    const search = new URLSearchParams({
      q: query,
      page: String(page),
      limit: String(PER_PAGE),
    });
    if (category) search.set('category', category);
    if (from) search.set('from', from);
    if (to) search.set('to', to);
    if (sort !== 'relevance') search.set('sort', sort);

    fetch(`${API_BASE}/search?${search.toString()}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        return (await res.json()) as ApiResponse<SearchHit[]> & {
          meta: SearchMeta;
        };
      })
      .then((json) => {
        setHits(json.data ?? []);
        setMeta(json.meta ?? null);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setHits([]);
        setMeta(null);
        setStatus('error');
      });

    return () => controller.abort();
  }, [query, category, from, to, sort, page, hasCriteria]);

  /** Every filter change is a navigation, so every search has an address. */
  const navigate = useCallback(
    (changes: Record<string, string>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      // Any change to the criteria invalidates the page number — staying on
      // page 4 of a different result set is how an empty page appears.
      next.delete('page');
      const qs = next.toString();
      router.push(qs ? `/search?${qs}` : '/search');
    },
    [params, router],
  );

  const hasFilters = Boolean(category || from || to || sort !== 'relevance');

  return (
    <>
      {/* ── The query ────────────────────────────────────────────────
          Above the grid and at full measure: it is the primary control on
          the page and everything below it is a refinement of it. */}
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate({ q: draft.trim() });
        }}
        className="flex max-w-3xl gap-2"
      >
        <div className="relative flex-1">
          <label htmlFor="search-input" className="sr-only">
            {t('label')}
          </label>
          <input
            id="search-input"
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('inputPlaceholder')}
            autoComplete="off"
            // No `outline-none` anywhere: :focus-visible is styled globally
            // and removing it is how a keyboard user loses their place.
            className="w-full rounded-sm border border-line bg-surface-raised py-3 pl-11 pr-4 text-body text-content transition-colors duration-fast ease-out placeholder:text-content-muted focus:border-line-accent"
          />
          {/* `w-4.5 h-4.5` is not a Tailwind class — the previous magnifier
              had no size at all and collapsed to nothing. */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-content-muted"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        </div>
        <button
          type="submit"
          className="pressable shrink-0 rounded-sm bg-accent px-5 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover"
        >
          {t('submit')}
        </button>
      </form>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-12">
        {/* ── Filters ────────────────────────────────────────────────
            Second in the DOM so that on a phone the refinements sit under
            the field they refine; `order` moves the rail to the right of
            the results on a wide screen. */}
        <aside className="lg:order-2">
          <h2 className="text-label-sm font-semibold uppercase text-content-muted">
            {t('filters')}
          </h2>

          <div className="mt-4 space-y-5 border-t border-line pt-5">
            <Field label={t('categoryFilter')} id="search-category">
              <select
                id="search-category"
                value={category}
                onChange={(e) => navigate({ category: e.target.value })}
                className={CONTROL}
              >
                <option value="">{t('allCategories')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {locale === 'en' ? (c.nameEn ?? c.nameBn) : c.nameBn}
                  </option>
                ))}
              </select>
            </Field>

            <Field label={t('sort')} id="search-sort">
              <select
                id="search-sort"
                value={sort}
                onChange={(e) => navigate({ sort: e.target.value })}
                className={CONTROL}
              >
                {SORTS.map((option) => (
                  <option key={option} value={option}>
                    {option === 'newest'
                      ? t('sortNewest')
                      : option === 'oldest'
                        ? t('sortOldest')
                        : t('sortRelevance')}
                  </option>
                ))}
              </select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t('dateFrom')} id="search-from">
                <input
                  id="search-from"
                  type="date"
                  value={from}
                  // The bounds cannot cross: a `from` after `to` is a filter
                  // that can only ever return nothing.
                  max={to || undefined}
                  onChange={(e) => navigate({ from: e.target.value })}
                  className={CONTROL}
                />
              </Field>
              <Field label={t('dateTo')} id="search-to">
                <input
                  id="search-to"
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => navigate({ to: e.target.value })}
                  className={CONTROL}
                />
              </Field>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() =>
                  navigate({ category: '', from: '', to: '', sort: '' })
                }
                className="pressable text-body-sm font-semibold text-content-accent transition-opacity duration-fast ease-out hover:opacity-80"
              >
                {t('clearFilters')}
              </button>
            )}
          </div>
        </aside>

        {/* ── Results ────────────────────────────────────────────────── */}
        <div className="lg:order-1">
          {/* The count is the answer to the question the reader just asked,
              so it is announced. The live region is always in the DOM — one
              inserted at the same moment as its content is not reliably
              announced by any screen reader. */}
          <p
            aria-live="polite"
            className="min-h-6 text-body-sm text-content-secondary"
          >
            {status === 'loading' && t('searching')}
            {status === 'ready' && meta && (
              <>
                <span className="font-semibold text-content">
                  {t('resultsFound', { count: meta.total })}
                </span>
                {query && <> · {t('allResults', { query })}</>}
                <span className="ml-1.5 text-content-muted" data-numeric>
                  {t('took', { ms: meta.processingTimeMs })}
                </span>
              </>
            )}
          </p>

          <div className="mt-4">
            {status === 'idle' && (
              <Notice title={t('prompt')} body={t('promptHint')} />
            )}

            {status === 'loading' && <ResultsSkeleton />}

            {status === 'error' && (
              <Notice title={t('failed')} body={tError('offline')} />
            )}

            {status === 'ready' && hits.length === 0 && (
              <Notice title={t('noResults')} body={t('noResultsHint')} />
            )}

            {status === 'ready' && hits.length > 0 && (
              <ul className="divide-y divide-line border-y border-line">
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <ResultRow
                      hit={hit}
                      locale={locale}
                      sectionName={
                        sectionNames.get(hit.categorySlug) ?? hit.categoryNameBn
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {status === 'ready' && meta && meta.totalPages > 1 && (
            <SearchPagination
              page={page}
              totalPages={meta.totalPages}
              locale={locale}
              params={params}
            />
          )}
        </div>
      </div>
    </>
  );
}

const CONTROL =
  'w-full rounded-sm border border-line bg-surface-raised px-3 py-2 text-body-sm text-content transition-colors duration-fast ease-out hover:border-line-strong focus:border-line-accent';

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-label-sm font-medium text-content-secondary"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-16 text-center">
      <p className="text-head-sm font-bold text-content">{title}</p>
      <p className="mx-auto mt-2 max-w-measure text-body text-pretty text-content-secondary">
        {body}
      </p>
    </div>
  );
}

/**
 * A placeholder that matches the shape of the thing it is standing in for.
 * The old spinner used `border-3`, which is not a Tailwind class, so it had no
 * border and rendered as an invisible spinning nothing.
 */
function ResultsSkeleton() {
  return (
    <ul aria-hidden="true" className="divide-y divide-line border-y border-line">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex gap-4 py-5">
          <div className="h-24 w-40 shrink-0 overflow-hidden rounded-sm bg-surface-sunken">
            <div className="h-full w-full bg-gradient-to-r from-transparent via-content/5 to-transparent motion-safe:animate-shimmer" />
          </div>
          <div className="flex-1 space-y-2.5 py-1">
            <div className="h-3 w-24 rounded-xs bg-surface-sunken" />
            <div className="h-4 w-full rounded-xs bg-surface-sunken" />
            <div className="h-4 w-2/3 rounded-xs bg-surface-sunken" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ResultRow({
  hit,
  locale,
  sectionName,
}: {
  hit: SearchHit;
  locale: Locale;
  sectionName: string;
}) {
  const tBreaking = useTranslations('breaking');
  const preferEnglish = locale === 'en' && Boolean(hit.titleEn);
  const title = preferEnglish
    ? (hit._formatted?.titleEn ?? hit.titleEn ?? '')
    : (hit._formatted?.titleBn ?? hit.titleBn);
  const deck = hit._formatted?.subHeadline ?? hit.subHeadline;

  return (
    <Link
      href={`/${hit.categorySlug || 'news'}/${hit.slug}`}
      className="group flex gap-4 py-5"
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-label-xs font-semibold uppercase text-content-secondary">
          {hit.isBreaking && (
            <span className="inline-flex items-center gap-1.5 font-bold text-live">
              <span
                className="size-1.5 rounded-full bg-live motion-safe:animate-tally-pulse"
                aria-hidden="true"
              />
              {tBreaking('label')}
            </span>
          )}
          <span className="truncate">{sectionName}</span>
        </p>

        {/* Highlight markup only — `sanitizeHighlight` escapes everything else,
            because MeiliSearch does not escape the stored text it wraps. */}
        <h3
          className="mt-1 font-bn-display text-head-xs font-bold leading-snug text-content transition-colors duration-fast ease-out [&_em]:not-italic [&_em]:bg-accent/15 [&_em]:text-content-accent [&_mark]:bg-accent/15 [&_mark]:text-content-accent motion-safe:group-hover:text-content-accent"
          dangerouslySetInnerHTML={{ __html: sanitizeHighlight(title) }}
        />

        {deck && (
          <p
            className="mt-1.5 line-clamp-2 text-body text-content-secondary [&_em]:not-italic [&_em]:bg-accent/15 [&_mark]:bg-accent/15"
            dangerouslySetInnerHTML={{ __html: sanitizeHighlight(deck) }}
          />
        )}

        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-label-sm text-content-muted">
          {hit.authorName && <span className="truncate">{hit.authorName}</span>}
          {hit.authorName && hit.publishedAt && <span aria-hidden="true">·</span>}
          {hit.publishedAt && (
            <time dateTime={hit.publishedAt}>
              {formatDate(hit.publishedAt, locale)}
            </time>
          )}
        </p>
      </div>

      {hit.featuredImageUrl && (
        <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-sm bg-surface-sunken sm:w-40">
          <Image
            src={hit.featuredImageUrl}
            alt=""
            fill
            sizes="160px"
            className="object-cover transition-transform duration-panel ease-out motion-safe:group-hover:scale-[1.03]"
          />
        </div>
      )}
    </Link>
  );
}

/** Real links, so results pages are shareable and open in a new tab. */
function SearchPagination({
  page,
  totalPages,
  locale,
  params,
}: {
  page: number;
  totalPages: number;
  locale: Locale;
  params: URLSearchParams;
}) {
  const t = useTranslations('pagination');

  const href = (target: number) => {
    const next = new URLSearchParams(params.toString());
    if (target > 1) next.set('page', String(target));
    else next.delete('page');
    const qs = next.toString();
    return qs ? `/search?${qs}` : '/search';
  };

  const step =
    'inline-flex h-10 items-center justify-center rounded-sm border border-line px-4 text-body-sm font-medium text-content-secondary transition-colors duration-fast ease-out hover:border-line-strong hover:text-content pressable';
  const inert =
    'inline-flex h-10 items-center justify-center rounded-sm border border-line px-4 text-body-sm font-medium text-content-muted opacity-40';

  return (
    <nav aria-label={t('label')} className="mt-8 flex items-center justify-center gap-3">
      {page > 1 ? (
        <Link href={href(page - 1)} className={step}>
          {t('previous')}
        </Link>
      ) : (
        <span className={inert} aria-hidden="true">
          {t('previous')}
        </span>
      )}

      <span className="text-body-sm text-content-muted" data-numeric>
        {t('pageOf', {
          page: formatNumber(page, locale),
          total: formatNumber(totalPages, locale),
        })}
      </span>

      {page < totalPages ? (
        <Link href={href(page + 1)} className={step}>
          {t('next')}
        </Link>
      ) : (
        <span className={inert} aria-hidden="true">
          {t('next')}
        </span>
      )}
    </nav>
  );
}
