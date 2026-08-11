'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import useSWR from 'swr';
import Dialog from '@/components/admin/Dialog';
import { useToast } from '@/components/admin/Toast';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { ApiResponse, Article, ArticleStatus, Category } from '@/lib/types';

/**
 * The article list — the screen an editor lives in.
 *
 * Rebuilt against the design tokens, and around four defects that were costing
 * real work:
 *
 *  1. **State lived in `useState`.** A refresh, a Back, a shared link or the
 *     redirect after a save all dumped the editor onto page 1 of the unfiltered
 *     list, losing the exact set of rows they were working through. Everything
 *     — tab, page, search, category, sort, page size — is now in the URL.
 *  2. **The backend's `search` and `categoryId` filters were wired to nothing.**
 *     Finding a story meant paging. Both are exposed here, search debounced so a
 *     headline does not cost one request per keystroke.
 *  3. **Selection was never cleared.** Changing tab or page kept the old ids, so
 *     the bar could read "12 selected" above zero checked rows and Delete
 *     Selected then destroyed articles that were not on screen. Selection now
 *     resets whenever the query changes.
 *  4. **Bulk delete used `Promise.all`.** One rejection skipped both the state
 *     reset and the revalidate, so rows that *had* been deleted stayed on screen
 *     and stayed checked. It is `allSettled`, and failures are named.
 *
 * Deletion is a hard delete on the server with no soft-delete column, so it is
 * the one action here that genuinely cannot be undone — it gets a Dialog that
 * names every article. Status changes are reversible, so they run immediately
 * and offer Undo instead of interrupting with a confirmation.
 */

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

const STATUS_TABS: { label: string; value: ArticleStatus | 'ALL' }[] = [
  { label: 'All', value: 'ALL' },
  { label: 'Needs review', value: 'PENDING' },
  { label: 'Drafts', value: 'DRAFT' },
  { label: 'Scheduled', value: 'SCHEDULED' },
  { label: 'Published', value: 'PUBLISHED' },
  { label: 'Archived', value: 'ARCHIVED' },
];

const STATUS_VALUES = new Set<string>(
  STATUS_TABS.map((tab) => tab.value).filter((v) => v !== 'ALL'),
);

type SortKey = 'newest' | 'oldest' | 'views' | 'title';

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'views', label: 'Most viewed' },
  { value: 'title', label: 'Title A–Z' },
];

const PAGE_SIZES = [20, 50, 100];

/** The server rejects a non-UUID `categoryId` outright, taking the whole list
 *  with it, so a junk value in the URL is dropped rather than forwarded. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Dhaka, not the browser: a story filed at 1am local reads as the previous day
 *  when formatted against a UTC container clock. */
const NEWSROOM_TZ = 'Asia/Dhaka';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: NEWSROOM_TZ,
});

const FIELD =
  'h-10 w-full rounded-sm border border-line bg-surface-raised px-3 text-body-sm text-content ' +
  'transition-colors duration-fast ease-out hover:border-line-strong ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

const LABEL = 'block text-label-sm font-semibold uppercase text-content-muted mb-1.5';

const BTN_GHOST =
  'pressable inline-flex h-9 items-center justify-center gap-1.5 rounded-sm border border-line ' +
  'px-3 text-body-sm font-medium text-content transition-colors duration-fast ease-out ' +
  'hover:bg-surface-sunken disabled:pointer-events-none disabled:opacity-50';

const BTN_ACCENT =
  'pressable inline-flex h-10 items-center justify-center rounded-sm bg-accent px-4 ' +
  'text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out ' +
  'hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-50';

const CHECKBOX =
  'size-4 shrink-0 cursor-pointer accent-[rgb(var(--accent))] disabled:cursor-not-allowed disabled:opacity-50';

export default function ArticlesListPage() {
  // `useSearchParams` opts the tree into client-side rendering; the boundary
  // keeps that from bubbling up and de-optimising the whole admin route.
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ArticlesList />
    </Suspense>
  );
}

function ArticlesList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { user } = useAuth();

  // Publishing, archiving and deleting are EDITOR+ on the server. Showing a
  // reporter buttons that can only ever return 403 is worse than hiding them.
  const canModerate = user?.role === 'EDITOR' || user?.role === 'SUPER_ADMIN';

  /* ── URL as the single source of truth ──────────────────────────────── */

  const rawStatus = searchParams.get('status') ?? 'ALL';
  const status = (STATUS_VALUES.has(rawStatus) ? rawStatus : 'ALL') as
    | ArticleStatus
    | 'ALL';
  // `Math.trunc`, not just a floor at 1: `?page=2.5` survived as 2.5 and the
  // backend's `@IsInt()` answered 400, blanking the whole list from a URL a
  // human had merely hand-edited.
  const page = Math.max(1, Math.trunc(Number(searchParams.get('page'))) || 1);
  const search = searchParams.get('q') ?? '';
  const rawCategory = searchParams.get('category') ?? '';
  const categoryId = UUID.test(rawCategory) ? rawCategory : '';
  const authorId = searchParams.get('author') ?? '';
  const sort = (SORTS.find((s) => s.value === searchParams.get('sort'))?.value ??
    'newest') as SortKey;
  const rawLimit = Number(searchParams.get('limit'));
  const limit = PAGE_SIZES.includes(rawLimit) ? rawLimit : 20;

  const setParams = useCallback(
    (patch: Record<string, string | null>, scroll = false) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      const qs = next.toString();
      // `replace`, not `push`: adjusting a filter is not a navigation step, and
      // pushing would make Back walk backwards through every keystroke instead
      // of leaving the list.
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll });
    },
    [router, pathname, searchParams],
  );

  /* ── Data ───────────────────────────────────────────────────────────── */

  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (status !== 'ALL') query.set('status', status);
  if (search) query.set('search', search);
  if (categoryId) query.set('categoryId', categoryId);
  const listKey = `/admin/articles?${query}`;

  const {
    data,
    error,
    isLoading,
    isValidating,
    mutate,
  } = useSWR<ApiResponse<Article[]>>(listKey, fetcher, {
    // Without this the table blanks to a skeleton on every page step and every
    // keystroke of a debounced search, which reads as the list breaking.
    keepPreviousData: true,
  });

  // Public endpoint on purpose: /admin/categories is EDITOR+, so fetching the
  // filter's options from it would 403 for exactly the reporters who most need
  // to narrow a long list.
  const { data: categoryRes } = useSWR<ApiResponse<Category[]>>(
    '/categories',
    fetcher,
  );
  // `GET /categories` returns TOP-LEVEL rows only, with their children nested
  // under `children`. Mapping the response straight to <option> therefore left
  // every subcategory out of the filter — and the API matches `categoryId`
  // exactly, so picking the parent does not stand in for them. Both levels are
  // listed, grouped, so a story filed under a child is still findable.
  const categories = categoryRes?.data ?? [];

  // The review queue is the one count worth surfacing permanently: an article
  // sitting in PENDING is a colleague waiting on this editor.
  const { data: pendingRes, mutate: mutatePending } = useSWR<
    ApiResponse<Article[]>
  >('/admin/articles?status=PENDING&limit=1', fetcher);
  const pendingCount = pendingRes?.meta?.total ?? 0;

  /** The badge is its own SWR key, so revalidating the list alone left it
   *  reporting the pre-action figure: an editor could clear the queue and the
   *  tab would still read "7". Every mutation refreshes both. */
  const refresh = useCallback(
    () => Promise.all([mutate(), mutatePending()]),
    [mutate, mutatePending],
  );

  const rows = useMemo(() => data?.data ?? [], [data]);
  const meta = data?.meta;
  const totalPages = Math.max(1, meta?.totalPages ?? 1);

  /* ── Refinements the API cannot perform ─────────────────────────────────
     GET /admin/articles orders by `createdAt desc` unconditionally — `sort`
     and `order` are declared on the DTO purely so they do not 400, and the
     service ignores them — and it has no `authorId` parameter at all; sending
     one is a 400 under `forbidNonWhitelisted`, which would take the entire
     screen out. So both run over the rows already on screen, and the toolbar
     says so whenever the result spans more than one page rather than quietly
     presenting a page-local order as a global one. */
  const authorOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const article of rows) {
      if (article.author?.id) byId.set(article.author.id, article.author.name);
    }
    const options = Array.from(byId, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    // A retained author id from a previous page would otherwise silently reset
    // the select to "All authors" while still filtering everything out.
    if (authorId && !byId.has(authorId)) {
      options.push({ id: authorId, name: 'Author not on this page' });
    }
    return options;
  }, [rows, authorId]);

  const visible = useMemo(() => {
    const filtered = authorId ? rows.filter((a) => a.author?.id === authorId) : rows;
    if (sort === 'newest') return filtered; // already the server's order
    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sort === 'views') return b.viewsCount - a.viewsCount;
      if (sort === 'title') return a.titleBn.localeCompare(b.titleBn, 'bn');
      return a.createdAt.localeCompare(b.createdAt); // oldest
    });
    return sorted;
  }, [rows, authorId, sort]);

  const refining = Boolean(authorId) || sort !== 'newest';
  const hasFilters = status !== 'ALL' || Boolean(search) || Boolean(categoryId) || refining;

  /* ── Search, debounced ──────────────────────────────────────────────────
     The users screen fires a request per keystroke; a headline is 60+
     characters, so that is 60 round trips to find one story. */
  const [searchDraft, setSearchDraft] = useState(search);

  useEffect(() => {
    // Keep the box in step when the URL moves underneath it — Back, or the
    // "Clear filters" button.
    setSearchDraft(search);
  }, [search]);

  useEffect(() => {
    if (searchDraft === search) return;
    const timer = setTimeout(
      () => setParams({ q: searchDraft, page: null }),
      300,
    );
    return () => clearTimeout(timer);
  }, [searchDraft, search, setParams]);

  /* ── Selection ──────────────────────────────────────────────────────── */

  const [selected, setSelected] = useState<Set<string>>(new Set());

  // The defect this fixes: selection used to survive a tab or page change, so
  // "Delete Selected" could destroy articles the editor could not see.
  useEffect(() => {
    setSelected(new Set());
  }, [listKey]);

  const selectedArticles = useMemo(
    () => visible.filter((article) => selected.has(article.id)),
    [visible, selected],
  );
  const allSelected =
    visible.length > 0 && visible.every((article) => selected.has(article.id));

  function toggleSelectAll() {
    setSelected(allSelected ? new Set() : new Set(visible.map((a) => a.id)));
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /* ── Mutations ──────────────────────────────────────────────────────── */

  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<'publish' | 'archive' | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Article[] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const markBusy = useCallback((ids: string[], busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (busy) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  /**
   * Apply a status to many articles.
   *
   * `allSettled`, so one 403 on one row cannot swallow the outcome of the other
   * nineteen, and the failures are named — "some articles failed" tells an
   * editor nothing they can act on.
   */
  const applyStatus = useCallback(
    async (
      targets: { id: string; titleBn: string; status: ArticleStatus }[],
      next: ArticleStatus,
    ) => {
      const ids = targets.map((t) => t.id);
      markBusy(ids, true);
      const results = await Promise.allSettled(
        targets.map((target) =>
          api.patch(`/admin/articles/${target.id}/status`, { status: next }),
        ),
      );
      markBusy(ids, false);
      await refresh();

      const failed = targets.filter((_, i) => results[i].status === 'rejected');
      const succeeded = targets.filter((_, i) => results[i].status === 'fulfilled');
      return { failed, succeeded };
    },
    [markBusy, refresh],
  );

  const runBulkStatus = useCallback(
    async (next: ArticleStatus, verb: string) => {
      const targets = selectedArticles.map((a) => ({
        id: a.id,
        titleBn: a.titleBn,
        status: a.status,
      }));
      if (targets.length === 0) return;

      setBulkAction(next === 'PUBLISHED' ? 'publish' : 'archive');
      const { failed, succeeded } = await applyStatus(targets, next);
      setBulkAction(null);
      setSelected(new Set());

      if (succeeded.length > 0) {
        toast.success(
          `${succeeded.length} article${succeeded.length > 1 ? 's' : ''} ${verb}`,
          {
            // A status change is reversible, which is exactly why it does not
            // get a confirmation dialog — the common case runs uninterrupted
            // and the rare mistake is still recoverable.
            action: {
              label: 'Undo',
              onClick: () => {
                void Promise.allSettled(
                  succeeded.map((target) =>
                    api.patch(`/admin/articles/${target.id}/status`, {
                      status: target.status,
                    }),
                  ),
                ).then(() => refresh());
              },
            },
          },
        );
      }

      if (failed.length > 0) {
        toast.error(
          `${failed.length} article${failed.length > 1 ? 's' : ''} could not be ${verb}`,
          { description: failed.map((f) => f.titleBn).join(', ') },
        );
      }
    },
    [selectedArticles, applyStatus, toast, refresh],
  );

  /**
   * Delete, for real.
   *
   * The server does a hard `article.delete` — there is no soft-delete column and
   * nothing to restore from — so this is the one action on this screen that
   * earns a modal. It names every article, because "Are you sure?" gives an
   * editor no way to notice they have the wrong row selected.
   */
  const confirmDelete = useCallback(async () => {
    if (!pendingDelete) return;
    const targets = pendingDelete;
    const ids = targets.map((t) => t.id);

    setDeleting(true);
    markBusy(ids, true);
    const results = await Promise.allSettled(
      targets.map((target) => api.delete(`/admin/articles/${target.id}`)),
    );
    markBusy(ids, false);
    setDeleting(false);
    setPendingDelete(null);

    const failed = targets.filter((_, i) => results[i].status === 'rejected');
    const deleted = targets.length - failed.length;

    // Both of these used to be skipped entirely when any single request threw,
    // leaving deleted rows on screen and still checked.
    setSelected((prev) => {
      const next = new Set(prev);
      for (const target of targets) {
        if (!failed.some((f) => f.id === target.id)) next.delete(target.id);
      }
      return next;
    });
    await refresh();

    if (deleted > 0) {
      toast.success(`${deleted} article${deleted > 1 ? 's' : ''} deleted`);
    }
    if (failed.length > 0) {
      toast.error(
        `${failed.length} article${failed.length > 1 ? 's' : ''} could not be deleted`,
        { description: failed.map((f) => f.titleBn).join(', ') },
      );
    }
  }, [pendingDelete, markBusy, refresh, toast]);

  /* ── Page bounds ────────────────────────────────────────────────────────
     Deleting the last row of the last page otherwise strands the editor on an
     empty page that looks identical to "no results". */
  useEffect(() => {
    if (!meta || isLoading) return;
    if (page > meta.totalPages && meta.totalPages >= 1) {
      setParams({ page: String(meta.totalPages) });
    }
  }, [meta, page, isLoading, setParams]);

  const busy = bulkAction !== null || deleting;

  /* ── Render ─────────────────────────────────────────────────────────── */

  return (
    <>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-head-md font-bold text-content sm:text-head-lg">
            Articles
          </h1>
          <p className="mt-1 text-body-sm text-content-secondary">
            {/* The total is only meaningful once a response has arrived; before
                that it is a guess, and "0 total articles" above a loading table
                is indistinguishable from an empty newsroom. */}
            {meta ? (
              <>
                <span data-numeric>{meta.total.toLocaleString('en-GB')}</span>{' '}
                article{meta.total === 1 ? '' : 's'}
                {hasFilters ? ' matching these filters' : ' in total'}
              </>
            ) : error ? (
              'Count unavailable'
            ) : (
              'Loading…'
            )}
          </p>
        </div>

        <Link href="/admin/articles/new" className={BTN_ACCENT}>
          New article
        </Link>
      </header>

      {/* ── Status filter ────────────────────────────────────────────────
          Toggle buttons, not tabs: they filter one list rather than swapping
          panels, and `aria-pressed` is the state a screen reader can act on.
          Previously the active tab was communicated by colour alone. */}
      <div
        role="group"
        aria-label="Filter articles by status"
        className="mb-4 flex gap-1 overflow-x-auto pb-1"
      >
        {STATUS_TABS.map((tab) => {
          const active = status === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              aria-pressed={active}
              onClick={() =>
                setParams({
                  status: tab.value === 'ALL' ? null : tab.value,
                  page: null,
                })
              }
              className={`pressable flex shrink-0 items-center gap-2 rounded-sm px-3.5 py-2 text-body-sm font-medium transition-colors duration-fast ease-out ${
                active
                  ? 'bg-accent text-accent-contrast'
                  : 'text-content-secondary hover:bg-surface-sunken hover:text-content'
              }`}
            >
              {tab.label}
              {tab.value === 'PENDING' && pendingCount > 0 && (
                <span
                  data-numeric
                  className={`rounded-full px-1.5 py-0.5 text-label-xs font-bold ${
                    active ? 'bg-accent-contrast/20' : 'bg-warn/15 text-warn'
                  }`}
                >
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Filters ───────────────────────────────────────────────────────
          Every control is labelled. Outside the login page not one admin input
          had a <label> before this pass. */}
      <div className="mb-4 grid gap-3 rounded-md border border-line bg-surface-raised p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="article-search" className={LABEL}>
            Search headlines
          </label>
          <input
            id="article-search"
            type="search"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Bengali or English title"
            className={FIELD}
          />
        </div>

        <div>
          <label htmlFor="article-category" className={LABEL}>
            Category
          </label>
          <select
            id="article-category"
            value={categoryId}
            onChange={(event) =>
              setParams({ category: event.target.value, page: null })
            }
            className={FIELD}
          >
            <option value="">All categories</option>
            {categories.map((parent) => {
              const label = parent.nameEn ?? parent.nameBn;
              const children = parent.children ?? [];
              if (children.length === 0) {
                return (
                  <option key={parent.id} value={parent.id}>
                    {label}
                  </option>
                );
              }
              return (
                <optgroup key={parent.id} label={label}>
                  {/* Named "(direct)" rather than repeating the parent's label:
                      selecting it matches only stories filed on the parent
                      itself, which is not what the bare name implies. */}
                  <option value={parent.id}>{label} (direct)</option>
                  {children.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.nameEn ?? child.nameBn}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </div>

        <div>
          <label htmlFor="article-author" className={LABEL}>
            Author
          </label>
          <select
            id="article-author"
            value={authorId}
            onChange={(event) => setParams({ author: event.target.value })}
            className={FIELD}
          >
            <option value="">All authors</option>
            {authorOptions.map((author) => (
              <option key={author.id} value={author.id}>
                {author.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="article-sort" className={LABEL}>
            Sort
          </label>
          <select
            id="article-sort"
            value={sort}
            onChange={(event) => setParams({ sort: event.target.value })}
            className={FIELD}
          >
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {refining && totalPages > 1 && (
          <p className="text-meta text-content-muted sm:col-span-2 lg:col-span-4">
            Sort and author apply to the {visible.length} row
            {visible.length === 1 ? '' : 's'} on this page. The API returns
            newest-first and cannot filter by author yet.
          </p>
        )}

        {hasFilters && (
          <div className="sm:col-span-2 lg:col-span-4">
            <button
              type="button"
              onClick={() =>
                setParams({
                  status: null,
                  q: null,
                  category: null,
                  author: null,
                  sort: null,
                  page: null,
                })
              }
              className={BTN_GHOST}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* ── Bulk actions ─────────────────────────────────────────────────
          Every button names its count, so an editor can catch a wrong
          selection before it costs them. */}
      {selectedArticles.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-line-accent bg-surface-accent p-3">
          <p
            aria-live="polite"
            className="mr-auto text-body-sm font-semibold text-content"
          >
            <span data-numeric>{selectedArticles.length}</span> selected
          </p>

          {canModerate && (
            <>
              <button
                type="button"
                onClick={() => void runBulkStatus('PUBLISHED', 'published')}
                disabled={busy}
                className={BTN_GHOST}
              >
                {bulkAction === 'publish'
                  ? 'Publishing…'
                  : `Publish ${selectedArticles.length}`}
              </button>
              <button
                type="button"
                onClick={() => void runBulkStatus('ARCHIVED', 'archived')}
                disabled={busy}
                className={BTN_GHOST}
              >
                {bulkAction === 'archive'
                  ? 'Archiving…'
                  : `Archive ${selectedArticles.length}`}
              </button>
              <button
                type="button"
                onClick={() => setPendingDelete(selectedArticles)}
                disabled={busy}
                className="pressable inline-flex h-9 items-center rounded-sm border border-live/40 bg-live/10 px-3 text-body-sm font-semibold text-live transition-colors duration-fast ease-out hover:bg-live hover:text-live-contrast disabled:pointer-events-none disabled:opacity-50"
              >
                Delete {selectedArticles.length} permanently
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setSelected(new Set())}
            disabled={busy}
            className={BTN_GHOST}
          >
            Clear selection
          </button>
        </div>
      )}

      {/* A stale list is still worth showing; it just must not pretend to be
          current. A total failure is a different story from an empty one. */}
      {error && rows.length > 0 && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-warn/40 bg-warn/10 p-3"
        >
          <p className="mr-auto text-body-sm text-content">
            Could not refresh — showing the last list that loaded.
          </p>
          <button type="button" onClick={() => void mutate()} className={BTN_GHOST}>
            Retry
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-md border border-line bg-surface-raised">
        {isLoading && rows.length === 0 ? (
          <ListSkeleton bare />
        ) : error && rows.length === 0 ? (
          /* The defect: SWR's `error` was never read, so a dead backend
             rendered "No articles found with the current filter" — the editor
             was told their newsroom was empty. */
          <div className="p-10 text-center sm:p-14">
            <p className="text-head-xs font-semibold text-content">
              The article list could not be loaded
            </p>
            <p className="mx-auto mt-2 max-w-md text-body-sm text-content-secondary">
              This is a problem reaching the newsroom API, not an empty list —
              your articles are safe.
            </p>
            <button
              type="button"
              onClick={() => void mutate()}
              className={`${BTN_ACCENT} mt-5`}
            >
              Try again
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className="p-10 text-center sm:p-14">
            <p className="text-head-xs font-semibold text-content">
              {hasFilters ? 'No articles match these filters' : 'No articles yet'}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={() =>
                  setParams({
                    status: null,
                    q: null,
                    category: null,
                    author: null,
                    sort: null,
                    page: null,
                  })
                }
                className={`${BTN_GHOST} mt-5`}
              >
                Clear filters
              </button>
            ) : (
              <Link href="/admin/articles/new" className={`${BTN_ACCENT} mt-5`}>
                Write the first article
              </Link>
            )}
          </div>
        ) : (
          <>
            {/* ── Phone: cards ─────────────────────────────────────────────
                Reporters file from phones. A horizontally scrolling seven
                column table at 375px hides the actions off the right edge,
                where they are effectively undiscoverable. */}
            <ul className="divide-y divide-line md:hidden">
              {/* Bulk actions are EDITOR+ on the server, so a reporter gets no
                  checkboxes rather than a selection that can only ever 403. */}
              {canModerate && (
                <li className="flex items-center gap-3 bg-surface-sunken px-4 py-2.5">
                  <input
                    type="checkbox"
                    id="select-all-cards"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className={CHECKBOX}
                  />
                  <label
                    htmlFor="select-all-cards"
                    className="text-label-sm font-semibold uppercase text-content-muted"
                  >
                    Select all {visible.length} on this page
                  </label>
                </li>
              )}

              {visible.map((article) => (
                <li
                  key={article.id}
                  className={`px-4 py-3.5 transition-colors duration-fast ease-out ${
                    selected.has(article.id) ? 'bg-surface-accent' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {canModerate && (
                      <input
                        type="checkbox"
                        checked={selected.has(article.id)}
                        onChange={() => toggleSelect(article.id)}
                        disabled={busyIds.has(article.id)}
                        aria-label={`Select “${article.titleBn}”`}
                        className={`${CHECKBOX} mt-1`}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/articles/${article.id}`}
                        className="block text-body font-semibold text-content transition-colors duration-fast ease-out hover:text-content-accent"
                      >
                        {article.isBreaking && <BreakingMarker />}
                        <span lang="bn" className="font-bn-sans">
                          {article.titleBn}
                        </span>
                      </Link>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-meta text-content-secondary">
                        <StatusBadge status={article.status} />
                        <span>{article.category?.nameBn ?? 'Uncategorised'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{article.author?.name ?? 'Unknown author'}</span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-2 text-meta text-content-muted">
                        <time dateTime={article.createdAt}>
                          {dateFormat.format(new Date(article.createdAt))}
                        </time>
                        <span aria-hidden="true">·</span>
                        <span data-numeric>
                          {article.viewsCount.toLocaleString('en-GB')} views
                        </span>
                      </div>

                      <div className="mt-3 flex gap-2">
                        <Link
                          href={`/admin/articles/${article.id}`}
                          className={BTN_GHOST}
                        >
                          Edit
                        </Link>
                        {canModerate && (
                          <DeleteButton
                            article={article}
                            busy={busyIds.has(article.id)}
                            onClick={() => setPendingDelete([article])}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            {/* ── Tablet and up: table ──────────────────────────────────
                `overflow-x-auto`, because the card that wraps this is
                `overflow-hidden`: eight columns at 768px with a Bengali
                headline in one of them overflowed and was CLIPPED, and the
                column it cut off was Actions. The table scrolls inside its own
                box rather than taking the page sideways. */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-body-sm">
                <caption className="sr-only">
                  Articles, {status === 'ALL' ? 'all statuses' : status.toLowerCase()}
                  , page {page} of {totalPages}
                </caption>
                <thead>
                  <tr className="bg-surface-sunken text-left text-label-sm uppercase text-content-muted">
                    {canModerate && (
                      <th scope="col" className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                          aria-label={`Select all ${visible.length} articles on this page`}
                          className={CHECKBOX}
                        />
                      </th>
                    )}
                    <th scope="col" className="px-4 py-3 font-semibold">Title</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Category</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Author</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-right">Views</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Created</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visible.map((article) => (
                    <tr
                      key={article.id}
                      className={`transition-colors duration-fast ease-out ${
                        selected.has(article.id)
                          ? 'bg-surface-accent'
                          : 'hover:bg-surface-sunken'
                      }`}
                    >
                      {canModerate && (
                        <td className="px-4 py-3 align-top">
                          <input
                            type="checkbox"
                            checked={selected.has(article.id)}
                            onChange={() => toggleSelect(article.id)}
                            disabled={busyIds.has(article.id)}
                            aria-label={`Select “${article.titleBn}”`}
                            className={CHECKBOX}
                          />
                        </td>
                      )}
                      <td className="max-w-sm px-4 py-3 align-top">
                        <Link
                          href={`/admin/articles/${article.id}`}
                          className="font-semibold text-content transition-colors duration-fast ease-out hover:text-content-accent"
                        >
                          {article.isBreaking && <BreakingMarker />}
                          <span lang="bn" className="font-bn-sans">
                            {article.titleBn}
                          </span>
                        </Link>
                        {article.titleEn && (
                          <p className="mt-0.5 truncate text-meta text-content-muted">
                            {article.titleEn}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <StatusBadge status={article.status} />
                      </td>
                      <td className="px-4 py-3 align-top text-content-secondary">
                        {article.category?.nameBn ?? '—'}
                      </td>
                      <td className="px-4 py-3 align-top text-content-secondary">
                        {article.author?.name ?? '—'}
                      </td>
                      <td
                        data-numeric
                        className="px-4 py-3 text-right align-top text-content-secondary"
                      >
                        {article.viewsCount.toLocaleString('en-GB')}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top text-content-secondary">
                        <time dateTime={article.createdAt}>
                          {dateFormat.format(new Date(article.createdAt))}
                        </time>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            href={`/admin/articles/${article.id}`}
                            className={BTN_GHOST}
                          >
                            Edit
                          </Link>
                          {canModerate && (
                            <DeleteButton
                              article={article}
                              busy={busyIds.has(article.id)}
                              onClick={() => setPendingDelete([article])}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ── Pagination ────────────────────────────────────────────────── */}
        {(totalPages > 1 || rows.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="article-page-size"
                className="text-meta text-content-secondary"
              >
                Rows
              </label>
              <select
                id="article-page-size"
                value={limit}
                onChange={(event) =>
                  setParams({ limit: event.target.value, page: null })
                }
                className="h-9 rounded-sm border border-line bg-surface-raised px-2 text-body-sm text-content transition-colors duration-fast ease-out hover:border-line-strong"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <p className="text-meta text-content-secondary" aria-live="polite">
              {/* `meta.page` is the server's echo of the *previous* request
                  while a revalidation is in flight, so mixing it with local
                  state made the label flick back a page. The requested page is
                  the truth here. */}
              Page <span data-numeric>{page}</span> of{' '}
              <span data-numeric>{totalPages}</span>
              {isValidating && <span className="ml-2 text-content-muted">updating…</span>}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setParams({ page: String(page - 1) }, true)}
                disabled={page <= 1}
                className={BTN_GHOST}
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setParams({ page: String(page + 1) }, true)}
                disabled={page >= totalPages}
                className={BTN_GHOST}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Hard delete, so this is the one modal on the screen — and it names
          every article rather than asking "Are you sure?". */}
      <Dialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={
          pendingDelete && pendingDelete.length > 1
            ? `Delete ${pendingDelete.length} articles permanently?`
            : 'Delete this article permanently?'
        }
        description="The article, its body and its view count are removed from the database and from search. There is no undo and no trash to restore from."
        confirmLabel={
          pendingDelete && pendingDelete.length > 1
            ? `Delete ${pendingDelete.length}`
            : 'Delete'
        }
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
      >
        <ul className="max-h-48 space-y-1.5 overflow-y-auto rounded-sm border border-line bg-surface-sunken p-3">
          {(pendingDelete ?? []).slice(0, 12).map((article) => (
            <li key={article.id} className="text-body-sm text-content">
              <span lang="bn" className="font-bn-sans">
                {article.titleBn}
              </span>
              <span className="ml-2 text-meta text-content-muted">
                {article.status.toLowerCase()}
              </span>
            </li>
          ))}
          {(pendingDelete?.length ?? 0) > 12 && (
            <li className="text-meta text-content-muted">
              and {(pendingDelete?.length ?? 0) - 12} more
            </li>
          )}
        </ul>
      </Dialog>
    </>
  );
}

/* ── Pieces ──────────────────────────────────────────────────────────── */

function DeleteButton({
  article,
  busy,
  onClick,
}: {
  article: Article;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Was never disabled in flight, so an impatient double-click fired two
      // deletes and the second came back 404.
      disabled={busy}
      className="pressable inline-flex h-9 items-center rounded-sm border border-line px-3 text-body-sm font-medium text-live transition-colors duration-fast ease-out hover:bg-live hover:text-live-contrast disabled:pointer-events-none disabled:opacity-50"
    >
      {busy ? 'Deleting…' : 'Delete'}
      <span className="sr-only"> “{article.titleBn}”</span>
    </button>
  );
}

/**
 * Status pill.
 *
 * ARCHIVED is deliberately no longer red: archiving is an ordinary editorial
 * decision, and colouring it as an error made a tidy list look like a list of
 * failures. Red is reserved for breaking.
 */
function StatusBadge({ status }: { status: ArticleStatus }) {
  const styles: Record<ArticleStatus, string> = {
    PUBLISHED: 'border-ok/30 bg-ok/10 text-ok',
    DRAFT: 'border-line bg-surface-sunken text-content-secondary',
    PENDING: 'border-warn/35 bg-warn/10 text-warn',
    SCHEDULED: 'border-line-accent bg-surface-accent text-content-accent',
    ARCHIVED: 'border-line-strong bg-surface-sunken text-content-muted',
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-label-xs font-bold uppercase ${styles[status]}`}
    >
      {status}
    </span>
  );
}

/** The old marker was a bare red dot: nothing at all to a screen reader. */
function BreakingMarker() {
  return (
    <span className="mr-2 inline-flex items-center gap-1 align-middle text-label-xs font-bold uppercase text-live">
      <span
        className="size-1.5 rounded-full bg-live motion-safe:animate-live-pulse"
        aria-hidden="true"
      />
      Live
    </span>
  );
}

/**
 * Loading state.
 *
 * The list previously rendered "Loading articles…" as plain text and the
 * dashboard rendered nothing at all, so a slow response and an empty newsroom
 * looked the same. A skeleton shaped like the result also stops the layout
 * jumping when the rows land.
 */
function ListSkeleton({ bare = false }: { bare?: boolean }) {
  const rows = (
    <div className="divide-y divide-line" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex items-center gap-4 px-4 py-4">
          <Shimmer className="size-4 rounded-xs" />
          <Shimmer className="h-4 flex-1 rounded-xs" />
          <Shimmer className="hidden h-4 w-20 rounded-xs sm:block" />
          <Shimmer className="hidden h-4 w-24 rounded-xs md:block" />
        </div>
      ))}
    </div>
  );

  if (bare) return rows;

  return (
    <div role="status" aria-label="Loading articles">
      <div className="mb-6 h-9 w-40 overflow-hidden rounded-sm">
        <Shimmer className="h-full w-full" />
      </div>
      <div className="overflow-hidden rounded-md border border-line bg-surface-raised">
        {rows}
      </div>
    </div>
  );
}

/** Token-driven shimmer over the `shimmer` keyframe from globals.css. */
function Shimmer({ className = '' }: { className?: string }) {
  return (
    <span
      className={`relative block overflow-hidden bg-surface-sunken ${className}`}
    >
      <span className="absolute inset-0 bg-gradient-to-r from-transparent via-surface-raised to-transparent motion-safe:animate-shimmer" />
    </span>
  );
}
