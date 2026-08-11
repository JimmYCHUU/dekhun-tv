'use client';

import { useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import Dialog from '@/components/admin/Dialog';
import { useToast } from '@/components/admin/Toast';
import { api } from '@/lib/api';
import type { ApiResponse, Tag } from '@/lib/types';

/**
 * Tag management.
 *
 * What was wrong here:
 *
 *  - The edit and delete buttons were `opacity-0 group-hover:opacity-100`. They
 *    stayed in the tab order the whole time, so a keyboard user tabbed onto an
 *    invisible control, and on touch — which has no hover — they could not be
 *    reached at all. They are permanently visible now.
 *  - "{tags.length} tags total" was only true because the endpoint returns the
 *    entire table. It is now the server's count when the server reports one.
 *  - The API returns `_count.articleTags` per tag and nothing showed it, so
 *    "Remove Unused Tags" was a button that deleted an unknown number of rows
 *    after a `confirm()` that named none of them.
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const PAGE_SIZE = 40;

const FIELD =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

/** `GET /admin/tags` includes a usage count that `lib/types.ts` does not model. */
interface TagWithUsage extends Tag {
  _count?: { articleTags: number };
}

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

function usage(tag: TagWithUsage): number {
  return tag._count?.articleTags ?? 0;
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function TagsAdminPage() {
  const toast = useToast();
  const [page, setPage] = useState(1);

  // page/limit are sent even though the endpoint currently ignores them: the
  // handler takes no `@Query()` DTO, so extra parameters are dropped rather
  // than rejected, and the screen switches to real server paging the moment
  // the endpoint starts returning `meta`.
  const { data, isLoading, error, mutate } = useSWR<
    ApiResponse<TagWithUsage[]>
  >(`/admin/tags?page=${page}&limit=${PAGE_SIZE}`, fetcher, {
    keepPreviousData: true,
  });

  const returned = useMemo(() => data?.data ?? [], [data]);
  const serverMeta = data?.meta ?? null;

  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<TagWithUsage | null>(null);
  const [nameBn, setNameBn] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TagWithUsage | null>(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return returned;
    return returned.filter((tag) =>
      [tag.nameBn, tag.nameEn ?? '', tag.slug].some((value) =>
        value.toLowerCase().includes(needle),
      ),
    );
  }, [returned, query]);

  // Two paging modes on purpose. With `meta` the server has already sliced the
  // result; without it the whole table arrived and the slicing happens here.
  const totalPages = serverMeta
    ? serverMeta.totalPages
    : Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = serverMeta
    ? filtered
    : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const total = serverMeta?.total ?? returned.length;

  const unused = useMemo(
    () => returned.filter((tag) => usage(tag) === 0),
    [returned],
  );

  const slugInvalid = slug.length > 0 && !SLUG_PATTERN.test(slug);
  const slugChanged = Boolean(editing) && slug !== editing?.slug;
  const pendingUsage = pendingDelete ? usage(pendingDelete) : 0;

  function resetForm() {
    setEditing(null);
    setNameBn('');
    setNameEn('');
    setSlug('');
  }

  function startEdit(tag: TagWithUsage) {
    setEditing(tag);
    setNameBn(tag.nameBn);
    setNameEn(tag.nameEn ?? '');
    setSlug(tag.slug);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (slugInvalid) return;
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/admin/tags/${editing.id}`, {
          nameBn,
          // Null rather than undefined: JSON.stringify drops undefined keys, so
          // emptying the English name reported success and changed nothing.
          nameEn: nameEn.trim() || null,
          slug: slug || undefined,
        });
        toast.success(`“${nameBn}” updated`);
      } else {
        await api.post('/admin/tags', {
          nameBn,
          nameEn: nameEn.trim() || undefined,
          slug: slug || undefined,
        });
        toast.success(`“${nameBn}” added`);
      }
      await mutate();
      resetForm();
    } catch (err) {
      toast.error('Could not save this tag', {
        description: message(err, 'The server rejected the change.'),
      });
    } finally {
      setSaving(false);
    }
  }

  /**
   * A tag carries no state beyond its two names and its slug, so re-creating
   * one restores it exactly — which is what makes Undo honest here rather than
   * a label on a button that half-works. The article links are not restored,
   * and that is why only *unused* tags get this treatment; a tag still on
   * articles goes through a confirmation instead.
   */
  async function restoreTags(tags: TagWithUsage[]) {
    const failures: string[] = [];
    for (const tag of tags) {
      try {
        await api.post('/admin/tags', {
          nameBn: tag.nameBn,
          nameEn: tag.nameEn || undefined,
          slug: tag.slug,
        });
      } catch {
        failures.push(tag.nameBn);
      }
    }
    await mutate();

    if (failures.length === 0) {
      toast.success(
        tags.length === 1
          ? `“${tags[0].nameBn}” restored`
          : `${tags.length} tags restored`,
      );
    } else {
      toast.error(`${failures.length} of ${tags.length} tags could not be restored`, {
        description: failures.slice(0, 5).join(', '),
      });
    }
  }

  async function deleteUnusedTag(tag: TagWithUsage) {
    setBusyId(tag.id);
    try {
      await api.delete(`/admin/tags/${tag.id}`);
      await mutate();
      toast.success(`“${tag.nameBn}” deleted`, {
        description: 'It was not used on any article.',
        action: { label: 'Undo', onClick: () => void restoreTags([tag]) },
      });
    } catch (err) {
      toast.error('Could not delete this tag', {
        description: message(err, 'The server refused the deletion.'),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDeleteUsedTag() {
    if (!pendingDelete) return;
    setBusyId(pendingDelete.id);
    try {
      await api.delete(`/admin/tags/${pendingDelete.id}`);
      toast.success(`“${pendingDelete.nameBn}” deleted`);
      setPendingDelete(null);
      await mutate();
    } catch (err) {
      toast.error('Could not delete this tag', {
        description: message(err, 'The server refused the deletion.'),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCleanup() {
    // Captured before the request: after it succeeds the rows are gone and
    // there is nothing left to rebuild an Undo from.
    const doomed = unused;
    setCleaning(true);
    try {
      await api.delete('/admin/tags/unused');
      setCleanupOpen(false);
      await mutate();
      toast.success(
        `Removed ${doomed.length} unused ${doomed.length === 1 ? 'tag' : 'tags'}`,
        {
          action: { label: 'Undo', onClick: () => void restoreTags(doomed) },
        },
      );
    } catch (err) {
      toast.error('Could not remove unused tags', {
        description: message(err, 'The server refused the request.'),
      });
    } finally {
      setCleaning(false);
    }
  }

  function openCleanup() {
    if (unused.length === 0) {
      toast.info('Nothing to remove', {
        description: 'Every tag is on at least one article.',
      });
      return;
    }
    setCleanupOpen(true);
  }

  return (
    <>
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-head-md font-bold text-content">Tags</h1>
          <p className="mt-1 text-body-sm text-content-secondary">
            <span data-numeric>{total}</span> total
            {unused.length > 0 && (
              <>
                {' · '}
                <span data-numeric>{unused.length}</span> unused
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openCleanup}
          className="pressable h-9 shrink-0 self-start rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:border-line-strong hover:bg-surface-sunken"
        >
          Remove unused tags
          {unused.length > 0 && (
            <span className="ml-1.5 text-content-muted" data-numeric>
              ({unused.length})
            </span>
          )}
        </button>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* ── Form ──────────────────────────────────────────────────────── */}
        <section
          aria-labelledby="tag-form-heading"
          className="rounded-lg border border-line bg-surface-raised p-5 lg:sticky lg:top-6 lg:self-start"
        >
          <h2
            id="tag-form-heading"
            className="mb-4 text-head-xs font-semibold text-content"
          >
            {editing ? `Edit “${editing.nameBn}”` : 'Add a tag'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="tag-name-bn"
                className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
              >
                Name (Bengali)
              </label>
              <input
                id="tag-name-bn"
                required
                value={nameBn}
                onChange={(event) => setNameBn(event.target.value)}
                className={`${FIELD} font-bn-sans`}
                lang="bn"
              />
            </div>

            <div>
              <label
                htmlFor="tag-name-en"
                className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
              >
                Name (English)
              </label>
              <input
                id="tag-name-en"
                value={nameEn}
                onChange={(event) => setNameEn(event.target.value)}
                className={FIELD}
              />
            </div>

            <div>
              <label
                htmlFor="tag-slug"
                className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
              >
                Slug
              </label>
              <input
                id="tag-slug"
                value={slug}
                onChange={(event) =>
                  setSlug(event.target.value.trim().toLowerCase())
                }
                placeholder={editing ? undefined : 'Generated from the name'}
                className={`${FIELD} font-mono ${slugInvalid ? 'border-live' : ''}`}
                aria-invalid={slugInvalid}
                aria-describedby="tag-slug-help"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              <p id="tag-slug-help" className="mt-1 text-meta">
                {slugInvalid ? (
                  <span className="text-live">
                    Lowercase letters, numbers and single hyphens only — e.g.
                    <code className="ml-1 font-mono">dhaka-floods</code>
                  </span>
                ) : slugChanged ? (
                  <span className="text-warn">
                    Changing the slug changes the public URL. Existing links to
                    /tag/{editing?.slug} will stop working.
                  </span>
                ) : (
                  <span className="text-content-muted">
                    Appears in the URL: dekhun.tv/tag/{slug || 'slug'}
                  </span>
                )}
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={saving || slugInvalid}
                className="pressable h-10 flex-1 rounded-sm bg-accent text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover disabled:opacity-50"
              >
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Add tag'}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={resetForm}
                  disabled={saving}
                  className="pressable h-10 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        {/* ── List ──────────────────────────────────────────────────────── */}
        <section aria-labelledby="tag-list-heading" className="lg:col-span-2">
          <h2 id="tag-list-heading" className="sr-only">
            All tags
          </h2>

          <div className="mb-4">
            <label
              htmlFor="tag-search"
              className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
            >
              Filter tags
            </label>
            <input
              id="tag-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Name or slug"
              className={`${FIELD} sm:max-w-sm`}
            />
          </div>

          <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
            {isLoading ? (
              <p className="p-12 text-center text-body-sm text-content-muted">
                Loading tags…
              </p>
            ) : error ? (
              <div className="p-12 text-center">
                <p className="text-body-sm text-content">Could not load tags.</p>
                <button
                  type="button"
                  onClick={() => mutate()}
                  className="pressable mt-3 text-body-sm font-semibold text-content-accent underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            ) : visible.length === 0 ? (
              <p className="p-12 text-center text-body-sm text-content-muted">
                {query ? `No tags match “${query}”.` : 'No tags yet.'}
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {visible.map((tag) => {
                  const count = usage(tag);
                  const busy = busyId === tag.id;
                  return (
                    <li
                      key={tag.id}
                      className="flex flex-col gap-2 p-4 transition-colors duration-fast ease-out hover:bg-surface-sunken sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span
                            lang="bn"
                            className="font-bn-sans text-body-sm font-semibold text-content"
                          >
                            {tag.nameBn}
                          </span>
                          {tag.nameEn && (
                            <span className="text-meta text-content-secondary">
                              {tag.nameEn}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta">
                          <code className="rounded-xs bg-surface-sunken px-1.5 py-0.5 font-mono text-content-muted">
                            /tag/{tag.slug}
                          </code>
                          <span
                            data-numeric
                            className={
                              count === 0 ? 'text-warn' : 'text-content-muted'
                            }
                          >
                            {count === 0
                              ? 'unused'
                              : `${count} ${count === 1 ? 'article' : 'articles'}`}
                          </span>
                        </div>
                      </div>

                      {/* Always visible. Previously opacity-0 until hover, which
                          made them unreachable on touch and invisible to a
                          keyboard user who had already tabbed onto them. */}
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(tag)}
                          disabled={busy}
                          className="pressable h-8 rounded-sm border border-line px-3 text-meta font-semibold text-content transition-colors duration-fast ease-out hover:border-line-strong hover:bg-surface disabled:opacity-50"
                        >
                          Edit
                          <span className="sr-only"> {tag.nameBn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            count === 0
                              ? void deleteUnusedTag(tag)
                              : setPendingDelete(tag)
                          }
                          disabled={busy}
                          className="pressable h-8 rounded-sm border border-line px-3 text-meta font-semibold text-live transition-colors duration-fast ease-out hover:border-live hover:bg-live hover:text-live-contrast disabled:opacity-50"
                        >
                          {busy ? '…' : 'Delete'}
                          <span className="sr-only"> {tag.nameBn}</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label="Tag pages"
              className="mt-4 flex items-center justify-center gap-3"
            >
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1}
                className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-40"
              >
                Previous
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
                Next
              </button>
            </nav>
          )}
        </section>
      </div>

      {/* Deleting a tag that is in use strips it from live articles, and
          re-creating the tag would not put it back on them. */}
      <Dialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={`Delete “${pendingDelete?.nameBn ?? ''}”?`}
        description={`This tag is on ${pendingUsage} ${
          pendingUsage === 1 ? 'article' : 'articles'
        }. Deleting it removes it from all of them, and re-creating the tag will not restore those links.`}
        confirmLabel="Delete tag"
        destructive
        busy={busyId === pendingDelete?.id}
        onConfirm={confirmDeleteUsedTag}
      />

      {/* The old version asked "Remove all unused tags?" and named nothing.
          The count and a sample of the names come first now. */}
      <Dialog
        open={cleanupOpen}
        onClose={() => setCleanupOpen(false)}
        title={`Remove ${unused.length} unused ${unused.length === 1 ? 'tag' : 'tags'}?`}
        description="These tags are not on any article. You can undo this straight after."
        confirmLabel={`Remove ${unused.length}`}
        destructive
        busy={cleaning}
        onConfirm={handleCleanup}
      >
        <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
          {unused.slice(0, 12).map((tag) => (
            <li
              key={tag.id}
              lang="bn"
              className="rounded-xs bg-surface-sunken px-2 py-1 font-bn-sans text-meta text-content-secondary"
            >
              {tag.nameBn}
            </li>
          ))}
          {unused.length > 12 && (
            <li className="px-2 py-1 text-meta text-content-muted">
              and {unused.length - 12} more
            </li>
          )}
        </ul>
      </Dialog>
    </>
  );
}
