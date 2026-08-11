'use client';

import { useCallback, useMemo, useRef, useState, type DragEvent } from 'react';
import Image from 'next/image';
import useSWRInfinite from 'swr/infinite';
import Dialog from '@/components/admin/Dialog';
import { useToast } from '@/components/admin/Toast';
import { resolveImageUrl } from '@/components/admin/ImageUpload';
import { api, ApiError } from '@/lib/api';
import type { ApiResponse, Media } from '@/lib/types';

/**
 * The media library.
 *
 * The single worst defect on this screen was invisible: the API pages at 30
 * items and reports `meta.totalPages`, and the page ignored both. Every file
 * beyond the newest thirty was unreachable through the CMS — not hidden behind
 * a slow scroll, simply absent — and the "{n} files uploaded" line silently
 * capped at 30. Pages are loaded on demand now and the count comes from
 * `meta.total`.
 *
 * Also fixed here:
 *  - tiles were `<div onClick>`, so the entire grid was keyboard-unreachable
 *  - the detail panel was a plain div: no dialog role, no focus trap, no Escape
 *  - `copyUrl` never awaited `navigator.clipboard.writeText` and alerted
 *    success unconditionally, so it reported success on failure
 *
 * `altBn`/`altEn`/`credit` are shown when the row carries them but cannot be
 * edited here: the API has no route that writes them, and a Save button that
 * always 404s is worse than no field at all.
 */

const PAGE_SIZE = 30;

const FIELD =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

const LABEL =
  'mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary';

/**
 * The columns `Media` gained but `lib/types.ts` has not caught up with. Intrinsic
 * dimensions exist so consumers can size an <img> without re-decoding it; the
 * alt/credit trio exists so accessibility is captured once, at upload.
 */
interface MediaItem extends Media {
  width?: number | null;
  height?: number | null;
  altBn?: string | null;
  altEn?: string | null;
  credit?: string | null;
}

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function MediaLibraryPage() {
  const toast = useToast();

  const { data, error, size, setSize, isLoading, isValidating, mutate } =
    useSWRInfinite<ApiResponse<MediaItem[]>>(
      (index, previous) => {
        // Stop asking once a page comes back empty, otherwise "load more"
        // walks past the end of the table forever.
        if (previous && previous.data.length === 0) return null;
        return `/admin/media?page=${index + 1}&limit=${PAGE_SIZE}`;
      },
      fetcher,
      { revalidateFirstPage: false },
    );

  const pages = useMemo(() => data ?? [], [data]);
  // De-duplicated by id: an upload or a delete shifts every subsequent page by
  // one, so after a revalidation the same row legitimately appears on two
  // adjacent pages — which React would render twice under one key.
  const items = useMemo(() => {
    const byId = new Map<string, MediaItem>();
    for (const page of pages) {
      for (const item of page.data ?? []) byId.set(item.id, item);
    }
    return Array.from(byId.values());
  }, [pages]);
  // The last page fetched carries the freshest totals; earlier ones may predate
  // an upload or a delete.
  const meta = pages.length > 0 ? pages[pages.length - 1].meta : null;
  const total = meta?.total ?? items.length;
  const hasMore = meta ? size < meta.totalPages : false;

  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [uploaderFilter, setUploaderFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<MediaItem | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MediaItem[] | null>(null);
  const [forceDelete, setForceDelete] = useState(false);
  const [blockedReason, setBlockedReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const types = useMemo(
    () => Array.from(new Set(items.map((item) => item.type))).sort(),
    [items],
  );
  const uploaders = useMemo(() => {
    const seen = new Map<string, string>();
    for (const item of items) {
      if (item.uploader) seen.set(item.uploader.id, item.uploader.name);
    }
    return Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (needle) {
        const haystack = [
          item.filename,
          item.altBn ?? '',
          item.altEn ?? '',
          item.credit ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (typeFilter && item.type !== typeFilter) return false;
      if (uploaderFilter && item.uploader?.id !== uploaderFilter) return false;
      // Comparing the ISO date prefix rather than parsing: the input is a plain
      // calendar day and the stored value is UTC, so a Date round-trip would
      // shift the boundary by the viewer's offset.
      const day = item.createdAt.slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      return true;
    });
  }, [items, query, typeFilter, uploaderFilter, from, to]);

  const filtersActive = Boolean(
    query || typeFilter || uploaderFilter || from || to,
  );

  const handleUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setUploading(true);

      let uploaded = 0;
      const failures: string[] = [];
      for (const file of Array.from(files)) {
        try {
          const form = new FormData();
          form.append('file', file);
          await api.post('/admin/media/upload', form);
          uploaded += 1;
        } catch (err) {
          // One bad file in a multi-select used to abort the whole batch and
          // report only the first failure.
          failures.push(`${file.name}: ${message(err, 'upload failed')}`);
        }
      }

      await mutate();
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';

      if (uploaded > 0) {
        toast.success(
          `${uploaded} ${uploaded === 1 ? 'image' : 'images'} uploaded`,
        );
      }
      if (failures.length > 0) {
        toast.error(
          `${failures.length} ${failures.length === 1 ? 'file' : 'files'} could not be uploaded`,
          { description: failures.slice(0, 3).join(' · ') },
        );
      }
    },
    [mutate, toast],
  );

  function toggleSelected(id: string) {
    setSelection((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function copyUrl(url: string) {
    // The old version fired the promise and alerted success regardless, so a
    // denied permission or an insecure origin was reported as a copy.
    if (!navigator.clipboard) {
      toast.error('Clipboard unavailable', {
        description: 'Copying needs a secure (https) connection.',
      });
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('URL copied');
    } catch (err) {
      toast.error('Could not copy the URL', {
        description: message(err, 'The browser blocked clipboard access.'),
      });
    }
  }

  function askDelete(targets: MediaItem[]) {
    setDetail(null);
    setForceDelete(false);
    setBlockedReason('');
    setPendingDelete(targets);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);

    let removed = 0;
    // Only the items the server refused survive into the force step. Retrying
    // the whole batch would re-issue DELETE for rows that are already gone, and
    // those 404s would surface as "N could not be deleted" after a delete that
    // in fact worked.
    const blockedItems: MediaItem[] = [];
    const blockedReasons: string[] = [];
    const failures: string[] = [];
    for (const item of pendingDelete) {
      try {
        await api.delete(
          `/admin/media/${item.id}${forceDelete ? '?force=true' : ''}`,
        );
        removed += 1;
      } catch (err) {
        // 409 means live articles still point at the file. The server names
        // them, which is exactly what the editor needs to decide.
        if (err instanceof ApiError && err.status === 409) {
          blockedItems.push(item);
          blockedReasons.push(err.message);
        } else {
          failures.push(`${item.filename}: ${message(err, 'delete failed')}`);
        }
      }
    }

    setSelection(new Set(blockedItems.map((item) => item.id)));
    await mutate();
    setDeleting(false);

    if (blockedItems.length > 0) {
      // Keep the dialog open and switch it into force mode rather than closing
      // and losing the reason.
      setPendingDelete(blockedItems);
      setBlockedReason(blockedReasons.join(' '));
      setForceDelete(true);
    } else {
      setPendingDelete(null);
    }

    if (removed > 0) {
      toast.success(`${removed} ${removed === 1 ? 'file' : 'files'} deleted`);
    }
    if (failures.length > 0) {
      toast.error(`${failures.length} could not be deleted`, {
        description: failures.slice(0, 3).join(' · '),
      });
    }
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    void handleUpload(event.dataTransfer.files);
  }

  const selected = items.filter((item) => selection.has(item.id));

  return (
    <>
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-head-md font-bold text-content">Media library</h1>
          <p className="mt-1 text-body-sm text-content-secondary">
            <span data-numeric>{total}</span>{' '}
            {total === 1 ? 'file' : 'files'} · showing{' '}
            <span data-numeric>{filtered.length}</span> of{' '}
            <span data-numeric>{items.length}</span> loaded
          </p>
        </div>

        {/* A real <input type="file"> with a real <label> rather than a button
            that calls .click() on a hidden input — the label is the native
            trigger and keeps the control in the tab order. */}
        <div className="shrink-0">
          <input
            ref={inputRef}
            id="media-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            disabled={uploading}
            className="peer sr-only"
            onChange={(event) => void handleUpload(event.target.files)}
          />
          <label
            htmlFor="media-upload"
            className={`pressable inline-flex h-10 cursor-pointer items-center rounded-sm bg-accent px-5 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[rgb(var(--focus))] ${
              uploading ? 'pointer-events-none opacity-60' : ''
            }`}
          >
            {uploading ? 'Uploading…' : 'Upload images'}
          </label>
        </div>
      </header>

      {/* ── Drop zone ─────────────────────────────────────────────────────
          A second label for the same input, so dropping and clicking share
          one control. */}
      <label
        htmlFor="media-upload"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mb-6 flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed p-6 text-center transition-colors duration-fast ease-out sm:p-8 ${
          dragging
            ? 'border-line-accent bg-surface-accent'
            : 'border-line hover:border-line-strong'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          className="size-8 text-content-muted"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
        <span className="text-body-sm text-content-secondary">
          Drag images here, or{' '}
          <span className="font-semibold text-content-accent">browse</span>
        </span>
        <span className="text-meta text-content-muted">
          JPEG, PNG, WebP or GIF · up to 10 MB each
        </span>
      </label>

      {/* ── Filters ──────────────────────────────────────────────────────
          Applied to what has been loaded. The API takes no filter parameters
          yet, so widening the search means loading more pages. */}
      <section
        aria-labelledby="media-filters-heading"
        className="mb-5 rounded-lg border border-line bg-surface-raised p-4"
      >
        <h2 id="media-filters-heading" className="sr-only">
          Filter media
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="sm:col-span-2 xl:col-span-1">
            <label htmlFor="media-search" className={LABEL}>
              Search
            </label>
            <input
              id="media-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filename, alt text or credit"
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="media-type" className={LABEL}>
              Type
            </label>
            <select
              id="media-type"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              className={FIELD}
            >
              <option value="">Any type</option>
              {types.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="media-uploader" className={LABEL}>
              Uploaded by
            </label>
            <select
              id="media-uploader"
              value={uploaderFilter}
              onChange={(event) => setUploaderFilter(event.target.value)}
              className={FIELD}
            >
              <option value="">Anyone</option>
              {uploaders.map((uploader) => (
                <option key={uploader.id} value={uploader.id}>
                  {uploader.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="media-from" className={LABEL}>
              From
            </label>
            <input
              id="media-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="media-to" className={LABEL}>
              To
            </label>
            <input
              id="media-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
              className={FIELD}
            />
          </div>
        </div>

        {filtersActive && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setTypeFilter('');
              setUploaderFilter('');
              setFrom('');
              setTo('');
            }}
            className="pressable mt-3 text-meta font-semibold text-content-accent underline underline-offset-2"
          >
            Clear filters
          </button>
        )}
      </section>

      {/* ── Selection bar ─────────────────────────────────────────────── */}
      {selected.length > 0 && (
        <div
          role="status"
          className="mb-4 flex flex-col gap-3 rounded-lg border border-line-accent bg-surface-accent p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-body-sm font-semibold text-content">
            <span data-numeric>{selected.length}</span> selected ·{' '}
            <span data-numeric className="font-normal text-content-secondary">
              {formatSize(
                selected.reduce((sum, item) => sum + (item.size ?? 0), 0),
              )}
            </span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSelection(new Set())}
              className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-raised"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => askDelete(selected)}
              className="pressable h-9 rounded-sm bg-live px-4 text-body-sm font-semibold text-live-contrast transition-[filter] duration-fast ease-out hover:brightness-110"
            >
              Delete {selected.length}
            </button>
          </div>
        </div>
      )}

      {/* ── Grid ─────────────────────────────────────────────────────── */}
      {isLoading ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, index) => (
            <li
              key={index}
              className="aspect-square rounded-md bg-surface-sunken motion-safe:animate-pulse"
            />
          ))}
        </ul>
      ) : error && items.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body-sm text-content">
            Could not load the media library.
          </p>
          <button
            type="button"
            onClick={() => void mutate()}
            className="pressable mt-3 text-body-sm font-semibold text-content-accent underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-16 text-center text-body-sm text-content-muted">
          {items.length === 0
            ? 'No media yet. Upload the first image above.'
            : 'No files match these filters.'}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {filtered.map((item) => {
            const isSelected = selection.has(item.id);
            return (
              <li key={item.id} className="relative">
                <button
                  type="button"
                  onClick={() => setDetail(item)}
                  className={`block w-full overflow-hidden rounded-md border-2 transition-colors duration-fast ease-out ${
                    isSelected
                      ? 'border-line-accent'
                      : 'border-transparent hover:border-line-strong'
                  }`}
                >
                  <span className="relative block aspect-square bg-surface-sunken">
                    <Image
                      src={resolveImageUrl(item.url)}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 50vw, (max-width: 1280px) 33vw, 20vw"
                      className="object-cover"
                      unoptimized
                    />
                  </span>
                  <span className="block bg-surface-raised px-2 py-1.5 text-left">
                    <span className="block truncate text-meta text-content">
                      {item.filename}
                    </span>
                    <span className="mt-0.5 block text-label-xs text-content-muted">
                      <span data-numeric>{formatSize(item.size)}</span>
                      {item.width && item.height && (
                        <>
                          {' · '}
                          <span data-numeric>
                            {item.width}×{item.height}
                          </span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="sr-only">Open details</span>
                </button>

                {/* Always visible: a selection control that only appears on
                    hover cannot be used on a phone. */}
                <span className="absolute right-1.5 top-1.5 flex items-center rounded-xs bg-surface-raised/90 p-1 backdrop-blur-sm">
                  <input
                    id={`media-select-${item.id}`}
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelected(item.id)}
                    className="size-4 accent-[rgb(var(--accent))]"
                  />
                  <label
                    htmlFor={`media-select-${item.id}`}
                    className="sr-only"
                  >
                    Select {item.filename}
                  </label>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => void setSize(size + 1)}
            disabled={isValidating}
            className="pressable h-10 rounded-sm border border-line px-6 text-body-sm font-semibold text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-50"
          >
            {isValidating
              ? 'Loading…'
              : `Load more (${items.length} of ${total})`}
          </button>
        </div>
      )}

      {/* ── Detail ────────────────────────────────────────────────────────
          A real dialog: focus trap, Escape, focus returned to the tile.

          Read-only on purpose. The alt/credit columns exist on `media`, but the
          API exposes upload, list and delete and nothing else — there is no
          route that writes them. Editable fields with a Save button would be a
          form that reports success it cannot deliver, so the values are shown
          when present and the fields come back once the endpoint does. */}
      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Image details"
        confirmLabel="Copy URL"
        cancelLabel="Close"
        onConfirm={() => (detail ? copyUrl(resolveImageUrl(detail.url)) : undefined)}
      >
        {detail && (
          // The dialog panel itself does not scroll and the page behind it is
          // locked, so on a 375×667 handset the lower rows and the delete action
          // would be unreachable without this.
          <div className="-mx-1 max-h-[55vh] space-y-4 overflow-y-auto px-1 py-1">
            <div className="relative aspect-video w-full overflow-hidden rounded-md bg-surface-sunken">
              <Image
                src={resolveImageUrl(detail.url)}
                alt={detail.altEn || detail.altBn || detail.filename}
                fill
                sizes="28rem"
                className="object-contain"
                unoptimized
              />
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-meta">
              <div className="col-span-2 min-w-0">
                <dt className="text-content-muted">Filename</dt>
                <dd className="truncate font-mono text-content">
                  {detail.filename}
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">Size</dt>
                <dd className="text-content" data-numeric>
                  {formatSize(detail.size)}
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">Dimensions</dt>
                <dd className="text-content" data-numeric>
                  {detail.width && detail.height
                    ? `${detail.width} × ${detail.height}`
                    : 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="text-content-muted">Type</dt>
                <dd className="text-content">{detail.type}</dd>
              </div>
              <div>
                <dt className="text-content-muted">Uploaded</dt>
                <dd className="text-content">
                  {formatDate(detail.createdAt)}
                  {detail.uploader ? ` · ${detail.uploader.name}` : ''}
                </dd>
              </div>
              {(detail.altBn || detail.altEn) && (
                <div className="col-span-2">
                  <dt className="text-content-muted">Alt text</dt>
                  <dd lang={detail.altEn ? undefined : 'bn'} className={`text-content ${detail.altEn ? '' : 'font-bn-sans'}`}>
                    {detail.altEn || detail.altBn}
                  </dd>
                </div>
              )}
              {detail.credit && (
                <div className="col-span-2">
                  <dt className="text-content-muted">Credit</dt>
                  <dd className="text-content">{detail.credit}</dd>
                </div>
              )}
            </dl>

            <p className="text-meta text-content-muted">
              Alt text and credit are set on the article that uses this image.
            </p>

            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => askDelete([detail])}
                className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-live transition-colors duration-fast ease-out hover:border-live hover:bg-live hover:text-live-contrast"
              >
                Delete image
              </button>
            </div>
          </div>
        )}
      </Dialog>

      {/* ── Delete ───────────────────────────────────────────────────────
          Deleting removes the file from disk, so there is nothing to undo. The
          copy names what goes, and a 409 from the API — live articles still
          pointing at the file — turns this into an explicit force step. */}
      <Dialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={
          pendingDelete && pendingDelete.length > 1
            ? `Delete ${pendingDelete.length} files?`
            : `Delete “${pendingDelete?.[0]?.filename ?? ''}”?`
        }
        description={
          blockedReason ||
          (pendingDelete && pendingDelete.length > 1
            ? `${pendingDelete.length} files (${formatSize(
                pendingDelete.reduce((sum, item) => sum + (item.size ?? 0), 0),
              )}) will be removed from the server permanently.`
            : 'The file is removed from the server permanently. Any article still using it will show a broken image.')
        }
        confirmLabel={forceDelete ? 'Delete anyway' : 'Delete'}
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
      />
    </>
  );
}
