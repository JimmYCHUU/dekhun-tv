'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import Dialog from '@/components/admin/Dialog';
import { useToast } from '@/components/admin/Toast';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { ApiResponse, Article, Notification } from '@/lib/types';

/**
 * Push notifications.
 *
 * `POST /api/admin/notifications/send` and
 * `GET /api/admin/notifications/history` have both existed with no interface at
 * all, so an article could be flagged as breaking and never actually reach
 * anyone's phone. This is the composer and the log.
 *
 * A send is the one action in this CMS that genuinely cannot be taken back —
 * it leaves the building the moment it is confirmed — so it is the one that
 * earns a modal, and the modal states the audience before the button says
 * "Send".
 */

const PAGE_SIZE = 20;

/** Android collapses a push title past roughly this; iOS is similar. */
const TITLE_SOFT_LIMIT = 65;
const TITLE_HARD_LIMIT = 255;
const BODY_SOFT_LIMIT = 180;

const FIELD =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

const LABEL =
  'mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary';

/** `failureCount` is recorded per send but `lib/types.ts` does not model it. */
interface NotificationRecord extends Notification {
  failureCount?: number;
}

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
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

export default function NotificationsPage() {
  const { user, isLoading } = useAuth();

  // Gate before any hook that would fetch: sending is EDITOR+, and so is the
  // history.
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
          Only editors and super admins can send push notifications.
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

  return <NotificationsConsole />;
}

function NotificationsConsole() {
  const toast = useToast();
  const [page, setPage] = useState(1);

  const { data, isLoading, error, mutate } = useSWR<
    ApiResponse<NotificationRecord[]>
  >(
    `/admin/notifications/history?page=${page}&limit=${PAGE_SIZE}`,
    fetcher,
    { keepPreviousData: true },
  );

  const history = useMemo(() => data?.data ?? [], [data]);
  const meta = data?.meta;
  const totalPages = meta?.totalPages ?? 1;

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [article, setArticle] = useState<Article | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const titleTooLong = title.length > TITLE_HARD_LIMIT;
  const canSend = title.trim().length > 0 && !titleTooLong;

  /**
   * The API exposes no subscriber count, so the honest stand-in is the reach of
   * the last send. It is labelled as exactly that rather than presented as the
   * live audience — a number an editor might trust before pushing to everyone
   * has to say where it came from.
   */
  const lastReach = history[0]
    ? (history[0].recipientCount ?? 0) + (history[0].failureCount ?? 0)
    : null;

  async function send() {
    setSending(true);
    try {
      const response = await api.post<NotificationRecord>(
        '/admin/notifications/send',
        {
          title: title.trim(),
          body: body.trim() || undefined,
          articleId: article?.id,
        },
      );

      const delivered = response.data?.recipientCount ?? 0;
      const failed = response.data?.failureCount ?? 0;

      setConfirmOpen(false);
      setTitle('');
      setBody('');
      setArticle(null);
      setPage(1);
      await mutate();

      if (delivered === 0) {
        // A send that reached nobody used to be indistinguishable from a
        // successful one. It is a warning, not a success.
        toast.error('Sent, but nothing was delivered', {
          description:
            failed > 0
              ? `${failed} devices rejected it. Check the Firebase credentials and the subscriber list.`
              : 'There are no active subscribers.',
        });
      } else {
        toast.success(`Delivered to ${delivered} devices`, {
          description: failed > 0 ? `${failed} failed.` : undefined,
        });
      }
    } catch (err) {
      toast.error('The notification was not sent', {
        description: message(err, 'The server rejected the request.'),
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <header className="mb-6">
        <h1 className="text-head-md font-bold text-content">Push notifications</h1>
        <p className="mt-1 text-body-sm text-content-secondary">
          Goes to every subscribed device at once. There is no recall.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* ── Composer ──────────────────────────────────────────────────── */}
        <section
          aria-labelledby="composer-heading"
          className="rounded-lg border border-line bg-surface-raised p-5 lg:col-span-2 lg:sticky lg:top-6 lg:self-start"
        >
          <h2
            id="composer-heading"
            className="mb-4 text-head-xs font-semibold text-content"
          >
            Compose
          </h2>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (canSend) setConfirmOpen(true);
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="push-title" className={LABEL}>
                Title
              </label>
              <input
                id="push-title"
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={TITLE_HARD_LIMIT}
                lang="bn"
                className={`${FIELD} font-bn-sans`}
                aria-describedby="push-title-help"
                aria-invalid={titleTooLong}
              />
              <p id="push-title-help" className="mt-1 text-meta">
                {title.length > TITLE_SOFT_LIMIT ? (
                  <span className="text-warn">
                    <span data-numeric>{title.length}</span> characters — phones
                    truncate the title at about {TITLE_SOFT_LIMIT}.
                  </span>
                ) : (
                  <span className="text-content-muted" data-numeric>
                    {title.length}/{TITLE_SOFT_LIMIT} before phones truncate it
                  </span>
                )}
              </p>
            </div>

            <div>
              <label htmlFor="push-body" className={LABEL}>
                Message
              </label>
              <textarea
                id="push-body"
                rows={3}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                lang="bn"
                className={`${FIELD} font-bn-sans`}
                aria-describedby="push-body-help"
              />
              <p id="push-body-help" className="mt-1 text-meta text-content-muted">
                Optional second line.{' '}
                {body.length > BODY_SOFT_LIMIT && (
                  <span className="text-warn">
                    Long messages are collapsed until the notification is
                    expanded.
                  </span>
                )}
              </p>
            </div>

            <ArticlePicker selected={article} onSelect={setArticle} />

            <NotificationPreview
              title={title}
              body={body}
              article={article}
            />

            <button
              type="submit"
              disabled={!canSend}
              className="pressable h-10 w-full rounded-sm bg-accent text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover disabled:opacity-50"
            >
              Review and send
            </button>
          </form>
        </section>

        {/* ── History ───────────────────────────────────────────────────── */}
        <section aria-labelledby="history-heading" className="lg:col-span-3">
          <h2
            id="history-heading"
            className="mb-3 text-head-xs font-semibold text-content"
          >
            Sent
            {meta && (
              <span
                className="ml-2 text-body-sm font-normal text-content-secondary"
                data-numeric
              >
                {meta.total} total
              </span>
            )}
          </h2>

          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            {isLoading ? (
              <p className="p-12 text-center text-body-sm text-content-muted">
                Loading history…
              </p>
            ) : error ? (
              <div className="p-12 text-center">
                <p className="text-body-sm text-content">
                  Could not load the send history.
                </p>
                <button
                  type="button"
                  onClick={() => mutate()}
                  className="pressable mt-3 text-body-sm font-semibold text-content-accent underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            ) : history.length === 0 ? (
              <p className="p-12 text-center text-body-sm text-content-muted">
                Nothing has been pushed yet.
              </p>
            ) : (
              <ol className="divide-y divide-line">
                {history.map((entry) => {
                  const delivered = entry.recipientCount ?? 0;
                  const failed = entry.failureCount ?? 0;
                  return (
                    <li key={entry.id} className="p-4">
                      <p
                        lang="bn"
                        className="font-bn-sans text-body-sm font-semibold text-content"
                      >
                        {entry.title}
                      </p>
                      {entry.body && (
                        <p
                          lang="bn"
                          className="mt-0.5 font-bn-sans text-meta text-content-secondary"
                        >
                          {entry.body}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta">
                        <span
                          className={
                            delivered > 0 ? 'text-ok' : 'text-content-muted'
                          }
                          data-numeric
                        >
                          {delivered} delivered
                        </span>
                        {/* Recorded separately so a wholly failed send is not
                            logged, or displayed, as a success. */}
                        <span
                          className={failed > 0 ? 'text-live' : 'text-content-muted'}
                          data-numeric
                        >
                          {failed} failed
                        </span>
                        <span className="text-content-muted">
                          {entry.sender?.name ?? 'Unknown sender'}
                        </span>
                        <time
                          dateTime={entry.sentAt}
                          className="text-content-muted"
                        >
                          {formatTimestamp(entry.sentAt)}
                        </time>
                      </div>

                      {entry.article && (
                        <Link
                          href={`/admin/articles/${entry.article.id}`}
                          lang="bn"
                          className="pressable mt-1.5 inline-block font-bn-sans text-meta text-content-accent underline underline-offset-2"
                        >
                          {entry.article.titleBn}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label="Notification history pages"
              className="mt-4 flex items-center justify-center gap-3"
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
        </section>
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Send to every subscriber?"
        description={
          lastReach === null
            ? 'This goes to every device that has subscribed to notifications. It cannot be edited, recalled or deleted once sent.'
            : `This goes to every device that has subscribed. The last send reached ${lastReach} of them. It cannot be edited, recalled or deleted once sent.`
        }
        confirmLabel="Send now"
        cancelLabel="Keep editing"
        busy={sending}
        onConfirm={send}
      >
        <div className="rounded-md border border-line bg-surface-sunken p-3">
          <p
            lang="bn"
            className="font-bn-sans text-body-sm font-semibold text-content"
          >
            {title}
          </p>
          {body && (
            <p
              lang="bn"
              className="mt-0.5 font-bn-sans text-meta text-content-secondary"
            >
              {body}
            </p>
          )}
          {article && (
            <p className="mt-2 text-meta text-content-muted">
              Opens{' '}
              <span lang="bn" className="font-bn-sans">
                {article.titleBn}
              </span>
            </p>
          )}
        </div>
      </Dialog>
    </>
  );
}

/**
 * What the notification looks like on a phone.
 *
 * Worth the space: a push is unrecallable, and the single most common mistake
 * is a title that reads fine in a wide form field and is cut mid-word on a
 * handset.
 */
function NotificationPreview({
  title,
  body,
  article,
}: {
  title: string;
  body: string;
  article: Article | null;
}) {
  if (!title.trim()) return null;

  return (
    <div aria-live="polite">
      <p className={LABEL}>Preview</p>
      <div className="rounded-md border border-line bg-surface-sunken p-3 shadow-sm">
        <p className="text-label-xs font-semibold uppercase text-content-muted">
          Dekhun TV
        </p>
        <p
          lang="bn"
          className="mt-1 truncate font-bn-sans text-body-sm font-semibold text-content"
        >
          {title}
        </p>
        {body && (
          <p
            lang="bn"
            className="mt-0.5 line-clamp-2 font-bn-sans text-meta text-content-secondary"
          >
            {body}
          </p>
        )}
        {article && (
          <p className="mt-1.5 text-label-xs text-content-muted">
            Tapping opens /{article.category?.slug ?? 'news'}/{article.slug}
          </p>
        )}
      </div>
    </div>
  );
}

/** Optional deep link. Only published articles — a push to a draft is a 404. */
function ArticlePicker({
  selected,
  onSelect,
}: {
  selected: Article | null;
  onSelect: (article: Article | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(id);
  }, [query]);

  const { data, isLoading } = useSWR<ApiResponse<Article[]>>(
    debounced.length >= 2
      ? `/admin/articles?status=PUBLISHED&limit=6&search=${encodeURIComponent(debounced)}`
      : null,
    fetcher,
  );

  const results = data?.data ?? [];

  if (selected) {
    return (
      <div>
        <p className={LABEL}>Linked article</p>
        <div className="flex items-start gap-2 rounded-sm border border-line-accent bg-surface-accent p-3">
          <p
            lang="bn"
            className="min-w-0 flex-1 font-bn-sans text-meta text-content"
          >
            {selected.titleBn}
          </p>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="pressable shrink-0 text-meta font-semibold text-content-accent underline underline-offset-2"
          >
            Remove
            <span className="sr-only"> the linked article</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor="push-article" className={LABEL}>
        Link an article
      </label>
      <input
        id="push-article"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search published articles"
        className={FIELD}
        aria-describedby="push-article-help"
      />
      <p id="push-article-help" className="mt-1 text-meta text-content-muted">
        Optional. Tapping the notification opens this story.
      </p>

      {debounced.length >= 2 && (
        <div className="mt-2 overflow-hidden rounded-sm border border-line">
          {isLoading ? (
            <p className="p-3 text-meta text-content-muted">Searching…</p>
          ) : results.length === 0 ? (
            <p className="p-3 text-meta text-content-muted">
              No published article matches “{debounced}”.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {results.map((result) => (
                <li key={result.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(result);
                      setQuery('');
                    }}
                    lang="bn"
                    className="block w-full px-3 py-2 text-left font-bn-sans text-meta text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
                  >
                    {result.titleBn}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
