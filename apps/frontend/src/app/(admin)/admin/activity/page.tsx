'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { ApiResponse, User } from '@/lib/types';

/**
 * The audit trail.
 *
 * `GET /api/admin/activity-logs` has existed and been fully populated all along
 * — every publish, login, account change, category edit and deletion writes a
 * row — and nothing in the CMS read a single one of them. There was no way to
 * answer "who unpublished this?" without a database client, which is the one
 * question an audit log exists to answer.
 *
 * The filters mirror the endpoint's own: user, action, target and a date range,
 * paginated on the server.
 */

const PAGE_SIZE = 30;

const FIELD =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

const LABEL =
  'mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary';

/** Actions the backend writes today. Anything unrecognised still renders. */
const KNOWN_ACTIONS = [
  'ARTICLE_CREATED',
  'ARTICLE_UPDATED',
  'ARTICLE_PUBLISHED',
  'ARTICLE_PUBLISHED_SCHEDULED',
  'ARTICLE_DELETED',
  'CATEGORY_CREATED',
  'CATEGORY_UPDATED',
  'CATEGORY_DELETED',
  'USER_CREATED',
  'USER_LOGIN',
  'USER_ROLE_CHANGED',
  'USER_ACTIVATED',
  'USER_DEACTIVATED',
  'USER_PASSWORD_CHANGED',
];

/** Where a target of each type is administered, so a row is a way in. */
const TARGET_HREF: Record<string, (id: string) => string> = {
  Article: (id) => `/admin/articles/${id}`,
  Category: () => '/admin/categories',
  User: () => '/admin/users',
  Media: () => '/admin/media',
};

interface ActivityLogEntry {
  id: string;
  userId: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  user?: Pick<User, 'id' | 'name' | 'email'>;
}

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

/** ARTICLE_PUBLISHED → "Article published". */
function actionLabel(action: string): string {
  const words = action.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Colour carries meaning here rather than decoration: an editor scanning a
 * hundred rows needs deletions to stand out from logins.
 */
function actionTone(action: string): string {
  if (/DELETED|DEACTIVATED/.test(action)) return 'text-live';
  if (/PUBLISHED|CREATED|ACTIVATED/.test(action)) return 'text-ok';
  if (/ROLE_CHANGED|PASSWORD/.test(action)) return 'text-warn';
  return 'text-content-secondary';
}

/** `YYYY-MM-DD` in the viewer's own timezone — `toISOString()` would give UTC,
    which is a day out for a Dhaka newsroom for six hours of every day. */
function calendarDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Metadata is free-form JSONB; flatten it to something scannable. */
function summariseMetadata(metadata: Record<string, unknown>): string {
  return Object.entries(metadata)
    .map(([key, value]) => {
      const rendered =
        value === null || value === undefined
          ? '—'
          : typeof value === 'object'
            ? JSON.stringify(value)
            : String(value);
      return `${key}: ${rendered}`;
    })
    .join(' · ');
}

/** `useSearchParams` must sit under a Suspense boundary in the App Router. */
export default function ActivityPage() {
  return (
    <Suspense
      fallback={
        <p className="p-12 text-center text-body-sm text-content-muted">
          Loading the audit trail…
        </p>
      }
    >
      <ActivityGate />
    </Suspense>
  );
}

function ActivityGate() {
  const { user, isLoading } = useAuth();

  // Gate before the data hook mounts — the endpoint is EDITOR+, and firing a
  // request a reporter cannot make only produces a 403 in the log.
  if (isLoading) {
    return (
      <p className="p-12 text-center text-body-sm text-content-muted">
        Checking your permissions…
      </p>
    );
  }

  if (user?.role !== 'EDITOR' && user?.role !== 'SUPER_ADMIN') {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-line bg-surface-raised p-8 text-center">
        <h1 className="text-head-sm font-bold text-content">Access denied</h1>
        <p className="mt-2 text-body-sm text-content-secondary">
          The audit trail is available to editors and super admins.
        </p>
        <Link
          href="/admin/dashboard"
          className="pressable mt-4 inline-block text-body-sm font-semibold text-content-accent underline underline-offset-2"
        >
          Back to the dashboard
        </Link>
      </div>
    );
  }

  return <ActivityTrail canListUsers={user.role === 'SUPER_ADMIN'} />;
}

function ActivityTrail({ canListUsers }: { canListUsers: boolean }) {
  const searchParams = useSearchParams();

  const [userId, setUserId] = useState(searchParams.get('userId') ?? '');
  const [action, setAction] = useState(searchParams.get('action') ?? '');
  const [targetId, setTargetId] = useState(searchParams.get('targetId') ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({
    page: String(page),
    limit: String(PAGE_SIZE),
  });
  if (userId) params.set('userId', userId);
  if (action) params.set('action', action);
  if (targetId) params.set('targetId', targetId);
  // The inputs are calendar days; the column is a timestamp. Each bound widens
  // to the whole *local* day — so "3 Aug to 3 Aug" returns that day — and is
  // then converted to UTC, which is what the API compares against.
  if (from) params.set('from', new Date(`${from}T00:00:00`).toISOString());
  if (to) params.set('to', new Date(`${to}T23:59:59.999`).toISOString());

  const { data, isLoading, error, mutate } = useSWR<
    ApiResponse<ActivityLogEntry[]>
  >(`/admin/activity-logs?${params.toString()}`, fetcher, {
    keepPreviousData: true,
  });

  const logs = useMemo(() => data?.data ?? [], [data]);
  const meta = data?.meta;

  // Editors cannot list users, so the "who" filter is built from the people
  // seen in the log itself and remembered across pages. Super admins get the
  // full roster merged in on top.
  const [seenUsers, setSeenUsers] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    setSeenUsers((current) => {
      const next = new Map(current);
      let changed = false;
      for (const log of logs) {
        if (log.user && !next.has(log.user.id)) {
          next.set(log.user.id, log.user.name);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [logs]);

  const { data: roster } = useSWR<ApiResponse<User[]>>(
    canListUsers ? '/admin/users?limit=100' : null,
    fetcher,
  );

  const userOptions = useMemo(() => {
    const merged = new Map(seenUsers);
    for (const account of roster?.data ?? []) merged.set(account.id, account.name);
    return Array.from(merged, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [seenUsers, roster]);

  const actionOptions = useMemo(() => {
    const merged = new Set(KNOWN_ACTIONS);
    for (const log of logs) merged.add(log.action);
    return Array.from(merged).sort();
  }, [logs]);

  const filtersActive = Boolean(userId || action || targetId || from || to);
  const totalPages = meta?.totalPages ?? 1;

  function applyRange(days: number) {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - (days - 1));
    setFrom(calendarDay(start));
    setTo(calendarDay(end));
    setPage(1);
  }

  function clearFilters() {
    setUserId('');
    setAction('');
    setTargetId('');
    setFrom('');
    setTo('');
    setPage(1);
  }

  return (
    <>
      <header className="mb-6">
        <h1 className="text-head-md font-bold text-content">Activity</h1>
        <p className="mt-1 text-body-sm text-content-secondary">
          Every publish, deletion, account change and sign-in, oldest last.
          {meta && (
            <>
              {' '}
              <span data-numeric>{meta.total}</span>{' '}
              {meta.total === 1 ? 'entry' : 'entries'} match.
            </>
          )}
        </p>
      </header>

      {/* ── Filters ─────────────────────────────────────────────────────── */}
      <section
        aria-labelledby="activity-filters-heading"
        className="mb-5 rounded-lg border border-line bg-surface-raised p-4"
      >
        <h2 id="activity-filters-heading" className="sr-only">
          Filter the audit trail
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label htmlFor="activity-user" className={LABEL}>
              Who
            </label>
            <select
              id="activity-user"
              value={userId}
              onChange={(event) => {
                setUserId(event.target.value);
                setPage(1);
              }}
              className={FIELD}
            >
              <option value="">Anyone</option>
              {userOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="activity-action" className={LABEL}>
              What
            </label>
            <select
              id="activity-action"
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setPage(1);
              }}
              className={FIELD}
            >
              <option value="">Any action</option>
              {actionOptions.map((option) => (
                <option key={option} value={option}>
                  {actionLabel(option)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="activity-from" className={LABEL}>
              From
            </label>
            <input
              id="activity-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="activity-to" className={LABEL}>
              To
            </label>
            <input
              id="activity-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
              className={FIELD}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {[
            { label: 'Today', days: 1 },
            { label: 'Last 7 days', days: 7 },
            { label: 'Last 30 days', days: 30 },
          ].map((preset) => (
            <button
              key={preset.days}
              type="button"
              onClick={() => applyRange(preset.days)}
              className="pressable h-8 rounded-sm border border-line px-3 text-meta font-medium text-content-secondary transition-colors duration-fast ease-out hover:border-line-strong hover:text-content"
            >
              {preset.label}
            </button>
          ))}
          {filtersActive && (
            <button
              type="button"
              onClick={clearFilters}
              className="pressable ml-auto text-meta font-semibold text-content-accent underline underline-offset-2"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Arrived from a "who touched this?" link elsewhere in the CMS. */}
        {targetId && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-meta text-content-secondary">
            <span>Scoped to one record:</span>
            <code className="rounded-xs bg-surface-sunken px-1.5 py-0.5 font-mono">
              {targetId}
            </code>
            <button
              type="button"
              onClick={() => {
                setTargetId('');
                setPage(1);
              }}
              className="pressable font-semibold text-content-accent underline underline-offset-2"
            >
              Show everything
            </button>
          </p>
        )}
      </section>

      {/* ── Trail ───────────────────────────────────────────────────────── */}
      <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
        {isLoading ? (
          <p className="p-12 text-center text-body-sm text-content-muted">
            Loading activity…
          </p>
        ) : error ? (
          <div className="p-12 text-center">
            <p className="text-body-sm text-content">
              Could not load the audit trail.
            </p>
            <button
              type="button"
              onClick={() => mutate()}
              className="pressable mt-3 text-body-sm font-semibold text-content-accent underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        ) : logs.length === 0 ? (
          <p className="p-12 text-center text-body-sm text-content-muted">
            {filtersActive
              ? 'Nothing recorded for these filters.'
              : 'Nothing has been recorded yet.'}
          </p>
        ) : (
          <ol className="divide-y divide-line">
            {logs.map((log) => {
              const target = log.targetId ?? '';
              const href =
                log.targetType && target
                  ? TARGET_HREF[log.targetType]?.(target)
                  : undefined;

              return (
                <li
                  key={log.id}
                  className="flex flex-col gap-1.5 p-4 sm:flex-row sm:items-baseline sm:gap-4"
                >
                  <time
                    dateTime={log.createdAt}
                    className="shrink-0 text-meta text-content-muted sm:w-44"
                  >
                    {formatTimestamp(log.createdAt)}
                  </time>

                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm">
                      <span className="font-semibold text-content">
                        {log.user?.name ?? 'Deleted account'}
                      </span>{' '}
                      <span className={`font-semibold ${actionTone(log.action)}`}>
                        {actionLabel(log.action)}
                      </span>
                      {log.targetType && (
                        <span className="text-content-secondary">
                          {' · '}
                          {href ? (
                            <Link
                              href={href}
                              className="underline underline-offset-2 transition-colors duration-fast ease-out hover:text-content-accent"
                            >
                              {log.targetType}
                            </Link>
                          ) : (
                            log.targetType
                          )}
                        </span>
                      )}
                    </p>

                    {log.metadata && Object.keys(log.metadata).length > 0 && (
                      <p className="mt-1 break-words text-meta text-content-muted">
                        {summariseMetadata(log.metadata)}
                      </p>
                    )}

                    {log.user?.email && (
                      <p className="mt-0.5 text-meta text-content-muted">
                        {log.user.email}
                      </p>
                    )}
                  </div>

                  {/* Pivot straight to everything else that touched this record
                      — the follow-up question after "who did this?". */}
                  {target && target !== targetId && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetId(target);
                        setPage(1);
                      }}
                      className="pressable h-8 shrink-0 self-start rounded-sm border border-line px-3 text-meta font-semibold text-content transition-colors duration-fast ease-out hover:border-line-strong hover:bg-surface-sunken"
                    >
                      History
                      <span className="sr-only"> of this record</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {totalPages > 1 && (
        <nav
          aria-label="Activity pages"
          className="mt-5 flex items-center justify-center gap-3"
        >
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
            className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-40"
          >
            Newer
          </button>
          <span className="text-meta text-content-secondary" data-numeric>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() =>
              setPage((current) => Math.min(totalPages, current + 1))
            }
            disabled={page >= totalPages}
            className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-40"
          >
            Older
          </button>
        </nav>
      )}
    </>
  );
}
