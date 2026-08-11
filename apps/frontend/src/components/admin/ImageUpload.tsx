'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import Image from 'next/image';
import { api } from '@/lib/api';
import { useToast } from '@/components/admin/Toast';

/**
 * Featured-image picker.
 *
 * The defects this replaces were all silent, which is what made them expensive:
 *
 *  - **Dropping five photographs uploaded one.** `handleDrop` read
 *    `dataTransfer.files[0]` and discarded the rest without a word, so a picture
 *    editor dragging a set believed the other four had failed to save.
 *  - **A boolean spinner.** On a newsroom connection from the field, "Uploading…"
 *    for ninety seconds is indistinguishable from a hang. Progress now comes
 *    from `XMLHttpRequest.upload.onprogress`, per file.
 *  - **Any string was accepted as a URL.** The paste field was `type="url"` with
 *    no validation behind it, so a pasted filename or a `javascript:` payload
 *    went straight into `featuredImageUrl`.
 *  - **No alt text.** Every published featured image had an empty alt.
 */

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ACCEPT_ATTR = ACCEPTED_TYPES.join(',');
const MAX_BYTES = 10 * 1024 * 1024;

/** Resolves upload paths to a full backend URL (handles relative and absolute). */
function resolveImageUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('http')) return url;
  // Relative URL like /uploads/media/2025-07/abc.webp → backend URL
  const base =
    process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:4000';
  return `${base}${url}`;
}

export { resolveImageUrl };

/**
 * True for a URL we are willing to render and publish.
 *
 * A relative `/uploads/...` path is ours and is allowed; anything else must be
 * an absolute http(s) URL. `javascript:` and `data:` are rejected outright.
 */
function isAcceptableImageUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true; // empty means "no image", not "invalid"
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/* ── Upload transport ───────────────────────────────────────────────────── */

interface UploadTask {
  id: number;
  name: string;
  /** 0–1, or null while the browser has not reported a total yet. */
  progress: number | null;
}

/**
 * Uploads one file and reports progress.
 *
 * `api.post` is a `fetch` wrapper, and fetch cannot report upload progress at
 * all — the request body is opaque until it completes. This is the one place in
 * the CMS that needs XHR. See the note in the handover: api.ts should grow a
 * shared `upload()` so this also inherits the client's 401 refresh.
 */
function uploadWithProgress(
  file: File,
  onProgress: (fraction: number | null) => void,
): { promise: Promise<string>; abort: () => void } {
  const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
  const xhr = new XMLHttpRequest();

  const promise = new Promise<string>((resolve, reject) => {
    xhr.open('POST', `${base}/admin/media/upload`);

    const token = api.getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      onProgress(event.lengthComputable ? event.loaded / event.total : null);
    };

    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        if (xhr.status === 401) {
          reject(new Error('Your session expired. Sign in again to upload.'));
          return;
        }
        let message = `Upload failed (${xhr.status})`;
        try {
          const body = JSON.parse(xhr.responseText) as { message?: string };
          if (body.message) message = body.message;
        } catch {
          // Non-JSON error body — the status line is all we have.
        }
        reject(new Error(message));
        return;
      }

      try {
        const body = JSON.parse(xhr.responseText) as { data?: { url?: string } };
        const url = body.data?.url;
        if (!url) throw new Error('missing url');
        resolve(url);
      } catch {
        reject(new Error('The server accepted the file but returned no URL.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));

    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });

  return { promise, abort: () => xhr.abort() };
}

/* ── Component ──────────────────────────────────────────────────────────── */

interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
  /** Alt text for the chosen image. Bound by the caller so it is saved with it. */
  alt?: string;
  onAltChange?: (alt: string) => void;
  altLabel?: string;
  /**
   * Receives every additional image when several are dropped at once. Without
   * it, extras are still uploaded to the media library and the editor is told
   * so — dropping a set must never look like four failures.
   */
  onExtraUploads?: (urls: string[]) => void;
  /** Names the field group for screen readers. */
  label?: string;
}

export default function ImageUpload({
  value,
  onChange,
  alt,
  onAltChange,
  altLabel = 'Alt text',
  onExtraUploads,
  label = 'Featured image',
}: ImageUploadProps) {
  const toast = useToast();
  const fieldId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const taskId = useRef(0);
  const abortAll = useRef<(() => void)[]>([]);

  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [dragging, setDragging] = useState(false);
  // Drag events fire for every child element; a depth counter stops the zone
  // flickering as the pointer crosses the icon and the caption.
  const dragDepth = useRef(0);

  const [urlDraft, setUrlDraft] = useState(value);
  const [urlError, setUrlError] = useState('');

  // Keep the paste field in step when the URL is set from elsewhere — an
  // upload, a recovered draft, or the article loading.
  useEffect(() => {
    setUrlDraft(value);
    setUrlError('');
  }, [value]);

  // A navigation mid-upload leaves the XHR running against a dead component.
  useEffect(
    () => () => {
      abortAll.current.forEach((abort) => abort());
    },
    [],
  );

  const uploading = tasks.length > 0;

  const uploadFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      const accepted: File[] = [];
      for (const file of files) {
        if (!ACCEPTED_TYPES.includes(file.type)) {
          toast.error(`${file.name} is not a supported image`, {
            description: 'Use JPEG, PNG, WebP or GIF.',
          });
          continue;
        }
        if (file.size > MAX_BYTES) {
          toast.error(`${file.name} is too large`, {
            description: `Maximum size is 10 MB; this file is ${(
              file.size /
              1024 /
              1024
            ).toFixed(1)} MB.`,
          });
          continue;
        }
        accepted.push(file);
      }

      if (accepted.length === 0) return;

      const started = accepted.map((file) => ({
        file,
        task: { id: ++taskId.current, name: file.name, progress: 0 } as UploadTask,
      }));

      setTasks((current) => [...current, ...started.map((entry) => entry.task)]);

      const results = await Promise.all(
        started.map(async ({ file, task }) => {
          const { promise, abort } = uploadWithProgress(file, (fraction) => {
            setTasks((current) =>
              current.map((item) =>
                item.id === task.id ? { ...item, progress: fraction } : item,
              ),
            );
          });
          abortAll.current.push(abort);

          try {
            return await promise;
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') return null;
            toast.error(`Could not upload ${file.name}`, {
              description: err instanceof Error ? err.message : undefined,
            });
            return null;
          } finally {
            setTasks((current) => current.filter((item) => item.id !== task.id));
          }
        }),
      );

      const urls = results.filter((url): url is string => Boolean(url));
      if (urls.length === 0) return;

      const [first, ...extras] = urls;
      onChange(first);

      if (extras.length > 0) {
        onExtraUploads?.(extras);
        toast.success(`${urls.length} images uploaded`, {
          description: `The first is now the ${label.toLowerCase()}; the rest are in the media library.`,
        });
      } else {
        toast.success('Image uploaded');
      }
    },
    [toast, onChange, onExtraUploads, label],
  );

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Reset first so re-picking the same file still fires a change event.
    event.target.value = '';
    void uploadFiles(files);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    // Every dropped file, not `files[0]`.
    void uploadFiles(Array.from(event.dataTransfer.files));
  }

  function handleUrlInput(next: string) {
    setUrlDraft(next);
    if (!isAcceptableImageUrl(next)) {
      setUrlError('Enter a full web address beginning with http:// or https://');
      return;
    }
    setUrlError('');
    // Only a URL that passed validation is allowed into the article.
    onChange(next.trim());
  }

  const displayUrl = resolveImageUrl(value);
  const missingAlt = Boolean(value) && Boolean(onAltChange) && !alt?.trim();

  return (
    <div className="space-y-3" role="group" aria-label={label}>
      {value && displayUrl && (
        <figure className="space-y-2">
          <div className="relative aspect-video overflow-hidden rounded-md border border-line bg-surface-sunken">
            <Image
              src={displayUrl}
              alt={alt?.trim() || ''}
              fill
              sizes="(max-width: 640px) 100vw, 320px"
              className="object-cover"
              unoptimized
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="pressable h-8 rounded-sm border border-line px-3 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-50"
            >
              Replace
            </button>
            {/* Always visible. The old remove control was `opacity-0
                group-hover:opacity-100`, which put it out of reach on every
                touch device and for anyone tabbing to it. */}
            <button
              type="button"
              onClick={() => {
                onChange('');
                onAltChange?.('');
              }}
              disabled={uploading}
              className="pressable h-8 rounded-sm border border-line px-3 text-body-sm font-medium text-live transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-50"
            >
              Remove image
            </button>
          </div>
        </figure>
      )}

      {!value && (
        <div
          onDrop={handleDrop}
          onDragEnter={(event) => {
            event.preventDefault();
            dragDepth.current += 1;
            setDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            event.preventDefault();
            dragDepth.current -= 1;
            if (dragDepth.current <= 0) setDragging(false);
          }}
          className={`rounded-md border-2 border-dashed transition-colors duration-fast ease-out ${
            dragging ? 'border-line-accent bg-surface-accent' : 'border-line'
          }`}
        >
          {/* A real button, not a div with onClick: the old drop zone could not
              be reached by keyboard at all. */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="flex w-full flex-col items-center gap-2 px-4 py-6 text-center disabled:opacity-60"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-7 text-content-accent"
              aria-hidden="true"
            >
              <path d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.338-2.32 3 3 0 013.438 3.42A3.75 3.75 0 0118 19.5H6.75z" />
            </svg>
            <span className="text-body-sm text-content-secondary">
              <span className="font-semibold text-content-accent">Choose images</span>{' '}
              or drag them here
            </span>
            <span className="text-meta text-content-muted">
              JPEG, PNG, WebP or GIF · up to 10 MB each · several at once
            </span>
          </button>
        </div>
      )}

      <label htmlFor={`${fieldId}-file`} className="sr-only">
        Upload image files
      </label>
      <input
        ref={fileInputRef}
        id={`${fieldId}-file`}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        onChange={handleFileChange}
        className="hidden"
        tabIndex={-1}
      />

      {/* Per-file progress. A single boolean spinner told the editor nothing
          about which of five files was still in flight. */}
      {tasks.length > 0 && (
        <ul className="space-y-2">
          {tasks.map((task) => {
            const percent =
              task.progress === null ? null : Math.round(task.progress * 100);
            return (
              <li key={task.id} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-meta">
                  <span className="truncate text-content-secondary">{task.name}</span>
                  <span className="shrink-0 text-content-muted" data-numeric>
                    {percent === null ? 'Uploading…' : `${percent}%`}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`Uploading ${task.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent ?? undefined}
                  className="h-1 overflow-hidden rounded-full bg-surface-sunken"
                >
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-fast ease-out"
                    style={{ width: `${percent ?? 8}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {onAltChange && (
        <div>
          <label
            htmlFor={`${fieldId}-alt`}
            className="block text-label-sm font-semibold uppercase text-content-secondary"
          >
            {altLabel}
          </label>
          <input
            id={`${fieldId}-alt`}
            type="text"
            value={alt ?? ''}
            onChange={(event) => onAltChange(event.target.value)}
            aria-describedby={`${fieldId}-alt-hint`}
            placeholder="What the photograph shows"
            className="mt-1.5 w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent"
          />
          <p
            id={`${fieldId}-alt-hint`}
            className={`mt-1.5 text-meta ${missingAlt ? 'text-warn' : 'text-content-muted'}`}
          >
            {missingAlt
              ? 'This image will publish without a description. Add one.'
              : 'Describe the picture for readers who cannot see it.'}
          </p>
        </div>
      )}

      <div className="flex items-center gap-2" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        <span className="text-label-xs font-semibold uppercase text-content-muted">
          or paste a URL
        </span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <div>
        <label
          htmlFor={`${fieldId}-url`}
          className="block text-label-sm font-semibold uppercase text-content-secondary"
        >
          Image URL
        </label>
        <input
          id={`${fieldId}-url`}
          type="text"
          inputMode="url"
          value={urlDraft}
          onChange={(event) => handleUrlInput(event.target.value)}
          aria-invalid={Boolean(urlError)}
          aria-describedby={urlError ? `${fieldId}-url-error` : undefined}
          placeholder="https://example.com/photo.jpg"
          className="mt-1.5 w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent aria-[invalid=true]:border-live"
        />
        {urlError && (
          <p id={`${fieldId}-url-error`} className="mt-1.5 text-meta text-live">
            {urlError}
          </p>
        )}
      </div>
    </div>
  );
}
