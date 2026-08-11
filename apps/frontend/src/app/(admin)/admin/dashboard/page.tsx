'use client';

import Link from 'next/link';
import useSWR from 'swr';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { ApiResponse, Article, ArticleStatus } from '@/lib/types';

/**
 * The newsroom dashboard.
 *
 * The previous version was confidently wrong in three ways, all of which
 * pointed the same direction — it never admitted to not knowing something:
 *
 *  1. **Every failure was invisible.** The counts were fetched with
 *     `.catch(() => {})` and SWR's `error` was never read, so an unreachable
 *     API rendered a tidy dashboard of zeros and an empty "Recent Articles"
 *     table. An editor had no way to tell a dead backend from a quiet morning.
 *  2. **There were no loading states.** Stats rendered `0` and the table
 *     rendered "No articles yet" while the requests were still in flight.
 *  3. **"Total Articles" was published + drafts**, silently excluding PENDING,
 *     SCHEDULED and ARCHIVED, and "Breaking News" counted `/articles/breaking`,
 *     which the service caps at five — so the tile could never exceed 5 no
 *     matter how many stories were flagged.
 *
 * Beyond the fixes it is now built around what an editor actually opens it
 * for: what is waiting on them, what goes out next, what just went out, and
 * what is being read. Every figure links to the list, filtered.
 */

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

/** SRS §5.3.3 — the service will not let more than five stories be breaking at
 *  once, and evicts the oldest to make room. The tile has to say so, or "5"
 *  reads as a coincidence rather than as a full board. */
const MAX_BREAKING = 5;

const NEWSROOM_TZ = 'Asia/Dhaka';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: NEWSROOM_TZ,
});

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: NEWSROOM_TZ,
});

const BTN_ACCENT =
  'pressable inline-flex h-10 items-center justify-center rounded-sm bg-accent px-4 ' +
  'text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out ' +
  'hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-50';

const BTN_GHOST =
  'pressable inline-flex h-10 items-center justify-center rounded-sm border border-line ' +
  'bg-surface-raised px-4 text-body-sm font-medium text-content transition-colors ' +
  'duration-fast ease-out hover:bg-surface-sunken';

export default function DashboardPage() {
  const { user } = useAuth();

  /* ── Sources ────────────────────────────────────────────────────────────
     Each panel owns its own request so one failure degrades one card rather
     than the page. The list panels are fetched deep enough to double as the
     source for their tile's total (`meta.total` is the count for the whole
     filter, not the page), which keeps this to seven requests instead of
     twelve. */
  const all = useSWR<ApiResponse<Article[]>>('/admin/articles?limit=1', fetcher);
  const drafts = useSWR<ApiResponse<Article[]>>(
    '/admin/articles?status=DRAFT&limit=1',
    fetcher,
  );
  const review = useSWR<ApiResponse<Article[]>>(
    '/admin/articles?status=PENDING&limit=6',
    fetcher,
  );
  // Deeper than the five rows shown: the admin list is ordered by `createdAt
  // desc` and nothing else — `sort`/`order` are accepted and ignored — so
  // "next to go out" and "just published" have to be re-ordered here, out of a
  // window large enough to be meaningful.
  // 100 is the DTO's ceiling, and it is used here rather than 20 because the
  // window is re-ordered locally: "soonest first" over the newest 20 by
  // creation date can miss the story that actually goes out next.
  const scheduled = useSWR<ApiResponse<Article[]>>(
    '/admin/articles?status=SCHEDULED&limit=100',
    fetcher,
  );
  const published = useSWR<ApiResponse<Article[]>>(
    '/admin/articles?status=PUBLISHED&limit=20',
    fetcher,
  );
  const mostRead = useSWR<ApiResponse<Article[]>>('/articles/most-read', fetcher);
  const breaking = useSWR<ApiResponse<Article[]>>('/articles/breaking', fetcher);

  const sources = [all, drafts, review, scheduled, published, mostRead, breaking];
  const everythingFailed = sources.every((source) => source.error);
  const retryAll = () => sources.forEach((source) => void source.mutate());

  // A REPORTER's admin list is scoped to their own articles by the server, so
  // labelling these as newsroom-wide totals would be a lie for most of the
  // staff.
  const scopedToSelf = user?.role === 'REPORTER';

  if (everythingFailed) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <div className="max-w-md text-center">
          <h1 className="text-head-md font-bold text-content">
            The newsroom API is not responding
          </h1>
          <p className="mt-2 text-body-sm text-content-secondary">
            Nothing on this page could be loaded, so the figures below are
            unknown rather than zero. Your articles are unaffected.
          </p>
          <button type="button" onClick={retryAll} className={`${BTN_ACCENT} mt-6`}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const upcoming = sortSchedule(scheduled.data?.data);
  const latest = sortByPublished(published.data?.data);

  return (
    <>
      <header className="mb-6">
        <h1 className="text-head-md font-bold text-content sm:text-head-lg">
          Dashboard
        </h1>
        <p className="mt-1 text-body-sm text-content-secondary">
          Welcome back, {user?.name ?? 'Editor'}
          {scopedToSelf && ' — showing your own articles'}
        </p>
      </header>

      {/* ── Figures ───────────────────────────────────────────────────────
          Two columns at 375px rather than one, so the row is scannable
          without scrolling on a phone. */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile
          label={scopedToSelf ? 'Your articles' : 'All articles'}
          hint="Every status"
          source={all}
          href="/admin/articles"
        />
        <StatTile
          label="Needs review"
          hint="Waiting on an editor"
          source={review}
          href="/admin/articles?status=PENDING"
          tone="warn"
        />
        <StatTile
          label="Drafts"
          hint="Not yet submitted"
          source={drafts}
          href="/admin/articles?status=DRAFT"
        />
        <StatTile
          label="Scheduled"
          hint="Queued to publish"
          source={scheduled}
          href="/admin/articles?status=SCHEDULED"
        />
        <StatTile
          label="Published"
          hint="Live on the site"
          source={published}
          href="/admin/articles?status=PUBLISHED"
          tone="ok"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* The queue first: it is the only panel that represents someone else
            waiting. */}
        <Panel
          title="Review queue"
          subtitle="Submitted and awaiting a decision"
          href="/admin/articles?status=PENDING"
          source={review}
          emptyLabel="Nothing is waiting for review."
        >
          {(articles) =>
            articles.slice(0, 5).map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                meta={`${article.author?.name ?? 'Unknown author'} · ${dateFormat.format(
                  new Date(article.createdAt),
                )}`}
              />
            ))
          }
        </Panel>

        <Panel
          title="Going out next"
          subtitle="Scheduled, soonest first"
          href="/admin/articles?status=SCHEDULED"
          source={scheduled}
          emptyLabel="Nothing is scheduled to go out."
          items={upcoming}
        >
          {(articles) =>
            articles.slice(0, 5).map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                meta={scheduleLabel(article)}
              />
            ))
          }
        </Panel>

        <Panel
          title="Just published"
          subtitle="Most recent first"
          href="/admin/articles?status=PUBLISHED"
          source={published}
          emptyLabel="Nothing published yet."
          items={latest}
        >
          {(articles) =>
            articles.slice(0, 5).map((article) => (
              <ArticleRow
                key={article.id}
                article={article}
                meta={
                  article.publishedAt
                    ? dateTimeFormat.format(new Date(article.publishedAt))
                    : 'No publication date'
                }
              />
            ))
          }
        </Panel>

        <Panel
          title="Most read"
          subtitle="Published in the last 24 hours"
          source={mostRead}
          emptyLabel="No reads recorded in the last 24 hours."
        >
          {(articles) =>
            articles.map((article, index) => (
              <ArticleRow
                key={article.id}
                article={article}
                rank={index + 1}
                meta={`${article.viewsCount.toLocaleString('en-GB')} views`}
              />
            ))
          }
        </Panel>
      </div>

      {/* Breaking is a fixed number of slots, not a count that can grow — so it
          is presented as a board with its capacity stated, not as a statistic
          that mysteriously stops at five. */}
      <div className="mt-4">
        <Panel
          title="Breaking now"
          subtitle={
            breaking.data
              ? `${breaking.data.data?.length ?? 0} of ${MAX_BREAKING} slots in use — the oldest is dropped automatically when a sixth is flagged`
              : `Up to ${MAX_BREAKING} stories can be flagged at once`
          }
          source={breaking}
          emptyLabel="No story is flagged as breaking."
        >
          {(articles) =>
            articles.map((article) => (
              <ArticleRow key={article.id} article={article} breaking />
            ))
          }
        </Panel>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/admin/articles/new" className={BTN_ACCENT}>
          New article
        </Link>
        <Link href="/admin/media" className={BTN_GHOST}>
          Upload media
        </Link>
      </div>
    </>
  );
}

/* ── Ordering helpers ─────────────────────────────────────────────────────
   Both exist because the admin list endpoint orders by `createdAt desc` and
   ignores `sort`/`order`. They re-order the fetched window only, which is
   correct for "the next few" and "the last few" and is documented as such by
   each panel's subtitle. */

function sortSchedule(articles: Article[] | undefined): Article[] | undefined {
  if (!articles) return undefined;
  // Overdue and untimed rows are kept, not filtered out. Dropping them made the
  // panel read "Nothing is scheduled to go out" directly under a Scheduled tile
  // saying 12 — and a story whose slot has passed without publishing is the one
  // thing on this dashboard an editor must act on today.
  return [...articles].sort((a, b) => {
    // Untimed last: they cannot go out at all until someone sets a time.
    if (!a.scheduledAt) return b.scheduledAt ? 1 : 0;
    if (!b.scheduledAt) return -1;
    return a.scheduledAt.localeCompare(b.scheduledAt);
  });
}

/** Overdue is stated, not implied by a date the reader has to compare to now. */
function scheduleLabel(article: Article): string {
  if (!article.scheduledAt) return 'No time set — this cannot go out';
  const at = new Date(article.scheduledAt);
  return at.getTime() < Date.now()
    ? `Overdue — was due ${dateTimeFormat.format(at)}`
    : dateTimeFormat.format(at);
}

function sortByPublished(articles: Article[] | undefined): Article[] | undefined {
  if (!articles) return undefined;
  return [...articles].sort((a, b) =>
    (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt),
  );
}

/* ── Pieces ──────────────────────────────────────────────────────────── */

/** The slice of an SWR result these cards need — structural, so a hook result
 *  drops straight in without importing SWR's generics. */
type Source = {
  data?: ApiResponse<Article[]>;
  error?: unknown;
  mutate: () => Promise<unknown>;
};

/**
 * A single figure.
 *
 * The whole tile is a link, because a number an editor cannot act on is
 * decoration. An unavailable figure shows an em dash and says so — never `0`,
 * which is a claim about the newsroom rather than about the request.
 */
function StatTile({
  label,
  hint,
  source,
  href,
  tone = 'neutral',
}: {
  label: string;
  hint: string;
  source: Source;
  href: string;
  tone?: 'neutral' | 'ok' | 'warn';
}) {
  const total = source.data?.meta?.total;
  const failed = Boolean(source.error);
  const loading = !source.data && !failed;

  const accent =
    tone === 'warn'
      ? 'text-warn'
      : tone === 'ok'
        ? 'text-ok'
        : 'text-content';

  return (
    <Link
      href={href}
      className="hover-lift group flex flex-col rounded-md border border-line bg-surface-raised p-4 transition-colors duration-fast ease-out hover:border-line-strong"
    >
      <p className="text-label-sm font-semibold uppercase text-content-muted">
        {label}
      </p>

      {loading ? (
        <Shimmer className="mt-2 h-8 w-16 rounded-xs" />
      ) : failed ? (
        <p className="mt-1 text-head-md font-bold text-content-muted" title="Could not be loaded">
          —
        </p>
      ) : (
        <p data-numeric className={`mt-1 text-head-md font-bold ${accent}`}>
          {(total ?? 0).toLocaleString('en-GB')}
        </p>
      )}

      <p className="mt-auto pt-1 text-meta text-content-muted">
        {failed ? 'Could not be loaded' : hint}
      </p>
    </Link>
  );
}

/**
 * A list card with the three states the old dashboard collapsed into one:
 * loading, failed, and genuinely empty.
 */
function Panel({
  title,
  subtitle,
  href,
  source,
  emptyLabel,
  items,
  children,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  source: Source;
  emptyLabel: string;
  /** Pre-ordered override; defaults to the response in its server order. */
  items?: Article[];
  children: (articles: Article[]) => React.ReactNode;
}) {
  const articles = items ?? source.data?.data;
  const failed = Boolean(source.error);
  const loading = !source.data && !failed;

  return (
    <section className="flex flex-col overflow-hidden rounded-md border border-line bg-surface-raised">
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-head-xs font-bold text-content">{title}</h2>
          {subtitle && (
            <p className="mt-0.5 text-meta text-content-muted">{subtitle}</p>
          )}
        </div>
        {href && (
          <Link
            href={href}
            className="shrink-0 text-body-sm font-semibold text-content-accent transition-colors duration-fast ease-out hover:text-accent-hover"
          >
            View all
          </Link>
        )}
      </div>

      {loading ? (
        <div className="divide-y divide-line" aria-hidden="true">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 px-4 py-3.5">
              <Shimmer className="h-4 flex-1 rounded-xs" />
              <Shimmer className="h-4 w-16 shrink-0 rounded-xs" />
            </div>
          ))}
        </div>
      ) : failed ? (
        <div className="flex flex-wrap items-center gap-3 px-4 py-5">
          <p className="mr-auto text-body-sm text-content-secondary">
            This panel could not be loaded.
          </p>
          <button
            type="button"
            onClick={() => void source.mutate()}
            className="pressable inline-flex h-9 items-center rounded-sm border border-line px-3 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
          >
            Retry
          </button>
        </div>
      ) : !articles || articles.length === 0 ? (
        <p className="px-4 py-8 text-center text-body-sm text-content-muted">
          {emptyLabel}
        </p>
      ) : (
        <ul className="divide-y divide-line">{children(articles)}</ul>
      )}
    </section>
  );
}

function ArticleRow({
  article,
  meta,
  rank,
  breaking = false,
}: {
  article: Article;
  meta?: string;
  rank?: number;
  breaking?: boolean;
}) {
  return (
    <li>
      <Link
        href={`/admin/articles/${article.id}`}
        className="flex items-start gap-3 px-4 py-3 transition-colors duration-fast ease-out hover:bg-surface-sunken"
      >
        {rank !== undefined && (
          <span
            data-numeric
            className="mt-0.5 w-4 shrink-0 text-label-sm font-bold text-content-muted"
          >
            {rank}
          </span>
        )}

        <span className="min-w-0 flex-1">
          <span className="block text-body-sm font-semibold text-content">
            {breaking && (
              <span className="mr-2 inline-flex items-center gap-1 align-middle text-label-xs font-bold uppercase text-live">
                <span
                  className="size-1.5 rounded-full bg-live motion-safe:animate-live-pulse"
                  aria-hidden="true"
                />
                Live
              </span>
            )}
            <span lang="bn" className="font-bn-sans">
              {article.titleBn}
            </span>
          </span>
          {meta && (
            <span className="mt-0.5 block text-meta text-content-muted">{meta}</span>
          )}
        </span>

        <StatusBadge status={article.status} />
      </Link>
    </li>
  );
}

/** ARCHIVED is muted rather than red — archiving is an editorial decision, not
 *  a failure, and colouring it as one made a healthy list look alarming. */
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
      className={`mt-0.5 hidden shrink-0 items-center rounded-full border px-2 py-0.5 text-label-xs font-bold uppercase sm:inline-flex ${styles[status]}`}
    >
      {status}
    </span>
  );
}

/** Uses the `shimmer` keyframe from globals.css. */
function Shimmer({ className = '' }: { className?: string }) {
  return (
    <span className={`relative block overflow-hidden bg-surface-sunken ${className}`}>
      <span className="absolute inset-0 bg-gradient-to-r from-transparent via-surface-raised to-transparent motion-safe:animate-shimmer" />
    </span>
  );
}
