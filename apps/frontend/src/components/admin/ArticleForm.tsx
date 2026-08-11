'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import Dialog from '@/components/admin/Dialog';
import ImageUpload from '@/components/admin/ImageUpload';
import { useToast } from '@/components/admin/Toast';
import {
  useLocalDraft,
  useUnsavedChanges,
} from '@/components/admin/useUnsavedChanges';
import type { Article, ArticleStatus, Category, Tag } from '@/lib/types';
import type { JSONContent } from '@tiptap/react';

/**
 * The article composer, shared by /admin/articles/new and /admin/articles/[id].
 *
 * The two screens were separate files that had drifted apart, and between them
 * carried the worst defects in the product:
 *
 *  - the create `<form>` had no `onSubmit` and every button was `type="button"`,
 *    so `required` never fired and Enter did nothing;
 *  - "Save Draft" and "Submit for Review" called the same handler and the
 *    payload carried no `status`, so review submissions silently stayed drafts;
 *  - the Breaking News checkbox was bound to state that was never sent;
 *  - the edit page only ever sent `isBreaking: true` and never read the stored
 *    value, so breaking news could not be un-marked from the CMS at all;
 *  - unsaved work was destroyed with no warning by the sidebar, Cancel, sign-out
 *    and the hard redirect on a failed token refresh.
 *
 * One component now, because a bug fixed in one copy is a bug still shipping in
 * the other.
 */

/* ── Draft shape ────────────────────────────────────────────────────────── */

export interface ArticleDraft {
  titleBn: string;
  titleEn: string;
  subHeadline: string;
  subHeadlineEn: string;
  categoryId: string;
  tagIds: string[];
  bodyBn: JSONContent | null;
  bodyEn: JSONContent | null;
  featuredImageUrl: string;
  featuredImageAltBn: string;
  featuredImageAltEn: string;
  featuredImageCaptionBn: string;
  featuredImageCaptionEn: string;
  featuredImageCredit: string;
  videoUrl: string;
  /** Held as a string because that is what the input yields; coerced on save. */
  videoDurationSec: string;
  seoTitle: string;
  seoDescription: string;
  seoTitleEn: string;
  seoDescriptionEn: string;
  isBreaking: boolean;
  /** `YYYY-MM-DDTHH:mm`, read as Dhaka wall-clock time. */
  scheduledAt: string;
}

const EMPTY_DRAFT: ArticleDraft = {
  titleBn: '',
  titleEn: '',
  subHeadline: '',
  subHeadlineEn: '',
  categoryId: '',
  tagIds: [],
  bodyBn: null,
  bodyEn: null,
  featuredImageUrl: '',
  featuredImageAltBn: '',
  featuredImageAltEn: '',
  featuredImageCaptionBn: '',
  featuredImageCaptionEn: '',
  featuredImageCredit: '',
  videoUrl: '',
  videoDurationSec: '',
  seoTitle: '',
  seoDescription: '',
  seoTitleEn: '',
  seoDescriptionEn: '',
  isBreaking: false,
  scheduledAt: '',
};

/* ── Dhaka time ─────────────────────────────────────────────────────────── */

/**
 * Asia/Dhaka is UTC+6 all year — Bangladesh has run no DST since the 2009–10
 * experiment was abandoned, so a fixed offset is correct rather than merely
 * convenient.
 *
 * This matters because `<input type="datetime-local">` yields the *browser's*
 * wall clock with no zone attached. A picture desk on a laptop still set to
 * Europe/London would otherwise schedule every story five hours late.
 */
const DHAKA_OFFSET_MINUTES = 6 * 60;

const DHAKA_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka',
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** `2026-08-11T18:30` entered as Dhaka time → the matching UTC instant. */
function dhakaLocalToIso(local: string): string | null {
  if (!local) return null;
  const ms = Date.parse(`${local}:00+06:00`);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** A stored instant → the `datetime-local` value showing Dhaka wall time. */
function isoToDhakaLocal(iso?: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return new Date(ms + DHAKA_OFFSET_MINUTES * 60_000).toISOString().slice(0, 16);
}

/* ── Status vocabulary ──────────────────────────────────────────────────── */

const STATUS_LABEL: Record<ArticleStatus, string> = {
  DRAFT: 'Draft',
  PENDING: 'In review',
  PUBLISHED: 'Published',
  SCHEDULED: 'Scheduled',
  ARCHIVED: 'Archived',
};

const STATUS_TONE: Record<ArticleStatus, string> = {
  DRAFT: 'border-line text-content-secondary',
  PENDING: 'border-warn/40 text-warn',
  PUBLISHED: 'border-ok/40 text-ok',
  SCHEDULED: 'border-line-accent text-content-accent',
  ARCHIVED: 'border-line text-content-muted',
};

/* ── Editor (client-only) ───────────────────────────────────────────────── */

const RichTextEditor = dynamic(
  () => import('@/components/admin/RichTextEditor'),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-96 rounded-md border border-line bg-surface-sunken"
        aria-hidden="true"
      />
    ),
  },
);

/* ── Component ──────────────────────────────────────────────────────────── */

interface ArticleFormProps {
  mode: 'create' | 'edit';
  /** Required in edit mode. */
  articleId?: string;
}

export default function ArticleForm({ mode, articleId }: ArticleFormProps) {
  const router = useRouter();
  const toast = useToast();
  const uid = useId();

  const [draft, setDraft] = useState<ArticleDraft>(EMPTY_DRAFT);
  const [status, setStatus] = useState<ArticleStatus>('DRAFT');
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [ready, setReady] = useState(mode === 'create');
  const [loadError, setLoadError] = useState('');
  const [bodyTab, setBodyTab] = useState<'bn' | 'en'>('bn');
  const [seoTab, setSeoTab] = useState<'bn' | 'en'>('bn');

  /**
   * Which action is in flight, for the label; the ref is what actually stops a
   * second request. `setSaving(true)` used to happen *after* an await inside the
   * handler, so a double-click on a slow connection created two articles.
   * React state is asynchronous — only a ref written synchronously closes that
   * window.
   */
  const inFlight = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [baselineJson, setBaselineJson] = useState(() =>
    JSON.stringify(EMPTY_DRAFT),
  );
  const draftJson = useMemo(() => JSON.stringify(draft), [draft]);
  const dirty = ready && draftJson !== baselineJson;

  /* ── Load ─────────────────────────────────────────────────────────────── */

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [catRes, tagRes] = await Promise.all([
          api.get<Category[]>('/categories'),
          // The public list, not `/admin/tags`: that controller is EDITOR+, so
          // for a reporter — the person who writes most of the stories — the
          // tag picker answered 403 and rendered "No tags yet" on every load.
          // Same rows, no role wall.
          api.get<Tag[]>('/tags'),
        ]);
        if (cancelled) return;
        setCategories(catRes.data ?? []);
        setTags(tagRes.data ?? []);
      } catch {
        // Losing the taxonomy lists must not block writing the story.
        if (!cancelled) {
          toast.error('Could not load categories and tags', {
            description: 'Reload the page before saving so the lists are current.',
          });
        }
      }

      if (mode === 'create' || !articleId) return;

      try {
        const res = await api.get<Article>(`/admin/articles/${articleId}`);
        if (cancelled) return;
        const article = res.data;
        const loaded: ArticleDraft = {
          titleBn: article.titleBn ?? '',
          titleEn: article.titleEn ?? '',
          subHeadline: article.subHeadline ?? '',
          subHeadlineEn: article.subHeadlineEn ?? '',
          categoryId: article.categoryId ?? '',
          tagIds: article.articleTags?.map((entry) => entry.tagId) ?? [],
          bodyBn: (article.bodyBn as JSONContent | undefined) ?? null,
          bodyEn: (article.bodyEn as JSONContent | undefined) ?? null,
          featuredImageUrl: article.featuredImageUrl ?? '',
          featuredImageAltBn: article.featuredImageAltBn ?? '',
          featuredImageAltEn: article.featuredImageAltEn ?? '',
          featuredImageCaptionBn: article.featuredImageCaptionBn ?? '',
          featuredImageCaptionEn: article.featuredImageCaptionEn ?? '',
          featuredImageCredit: article.featuredImageCredit ?? '',
          videoUrl: article.videoUrl ?? '',
          videoDurationSec:
            article.videoDurationSec === undefined
              ? ''
              : String(article.videoDurationSec),
          seoTitle: article.seoTitle ?? '',
          seoDescription: article.seoDescription ?? '',
          seoTitleEn: article.seoTitleEn ?? '',
          seoDescriptionEn: article.seoDescriptionEn ?? '',
          // Loaded, not assumed. The edit page never read this, which is why
          // there was no way to un-mark a breaking story.
          isBreaking: Boolean(article.isBreaking),
          scheduledAt: isoToDhakaLocal(article.scheduledAt),
        };
        setDraft(loaded);
        setBaselineJson(JSON.stringify(loaded));
        setStatus(article.status ?? 'DRAFT');
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Failed to load this article',
          );
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
    // `toast` is stable for the lifetime of the provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, articleId]);

  /* ── Unsaved-work guard ───────────────────────────────────────────────── */

  const [discardPrompt, setDiscardPrompt] = useState<{
    resolve: (discard: boolean) => void;
  } | null>(null);

  const confirmDiscard = useCallback(
    () => new Promise<boolean>((resolve) => setDiscardPrompt({ resolve })),
    [],
  );

  useUnsavedChanges({ dirty, confirm: confirmDiscard });

  const {
    recovered,
    clear: clearLocalDraft,
    discardRecovered,
  } = useLocalDraft<ArticleDraft>(
    mode === 'create' ? 'new' : (articleId ?? 'unknown'),
    draft,
    ready,
  );

  // Only worth offering when it actually differs from what the server has —
  // otherwise every visit opens with a pointless "restore?" banner.
  const recoverable =
    recovered && JSON.stringify(recovered) !== baselineJson ? recovered : null;

  /**
   * Drop the local snapshot on the way out when there is nothing unsaved in it.
   *
   * The snapshot is written on a timer from the moment the form is ready, so
   * merely opening an article leaves a `dekhun_draft:` key behind. That key is
   * not inert: the shell reads exactly those keys to decide whether signing out
   * would strand someone's work, so one stale entry makes every future sign-out
   * warn about a draft that does not exist — and a warning that is always wrong
   * is one people learn to click through.
   */
  const keepDraftRef = useRef(false);
  useEffect(() => {
    // Recovered-but-unhandled work counts as worth keeping: the banner is still
    // on screen offering it back, and leaving the page is not a decision to
    // throw it away.
    keepDraftRef.current = dirty || Boolean(recoverable);
  }, [dirty, recoverable]);
  useEffect(
    () => () => {
      if (!keepDraftRef.current) clearLocalDraft();
    },
    [clearLocalDraft],
  );

  /* ── Derived ──────────────────────────────────────────────────────────── */

  const scheduledIso = dhakaLocalToIso(draft.scheduledAt);
  const scheduleInPast = scheduledIso ? Date.parse(scheduledIso) <= Date.now() : false;

  const canSubmit = Boolean(draft.titleBn.trim() && draft.categoryId);

  const patch = useCallback(
    <K extends keyof ArticleDraft>(key: K, value: ArticleDraft[K]) =>
      setDraft((current) => ({ ...current, [key]: value })),
    [],
  );

  /* ── Persistence ──────────────────────────────────────────────────────── */

  const buildPayload = useCallback(
    (nextStatus: ArticleStatus) => {
      /**
       * Emptied fields go as `null`, never `undefined`.
       *
       * `JSON.stringify` drops undefined keys entirely, and the update service
       * only writes a column when its key is present — so deleting the English
       * headline, the standfirst or the credit and saving left the old text in
       * the database, and it reappeared on the next load. `null` is the only
       * value that means "clear this".
       */
      const trim = (value: string) => value.trim() || null;
      const duration = Number.parseInt(draft.videoDurationSec, 10);

      return {
        titleBn: draft.titleBn.trim(),
        titleEn: trim(draft.titleEn),
        subHeadline: trim(draft.subHeadline),
        subHeadlineEn: trim(draft.subHeadlineEn),
        categoryId: draft.categoryId,
        tagIds: draft.tagIds,
        // The one pair that stays `undefined` when empty: these are Prisma
        // `Json?` columns, and a bare null there is a runtime error rather than
        // a cleared field.
        bodyBn: draft.bodyBn ?? undefined,
        bodyEn: draft.bodyEn ?? undefined,
        featuredImageUrl: trim(draft.featuredImageUrl),
        featuredImageAltBn: trim(draft.featuredImageAltBn),
        featuredImageAltEn: trim(draft.featuredImageAltEn),
        featuredImageCaptionBn: trim(draft.featuredImageCaptionBn),
        featuredImageCaptionEn: trim(draft.featuredImageCaptionEn),
        featuredImageCredit: trim(draft.featuredImageCredit),
        videoUrl: trim(draft.videoUrl),
        videoDurationSec: Number.isFinite(duration) ? duration : null,
        seoTitle: trim(draft.seoTitle),
        seoDescription: trim(draft.seoDescription),
        seoTitleEn: trim(draft.seoTitleEn),
        seoDescriptionEn: trim(draft.seoDescriptionEn),
        // Was bound to a checkbox and then dropped on the floor.
        isBreaking: draft.isBreaking,
        status: nextStatus,
        // Explicitly null when the field is empty, which is what makes "Clear
        // publish time" mean anything: omitting the key left the article
        // scheduled and the button did nothing but change the screen.
        scheduledAt: scheduledIso,
      };
    },
    [draft, scheduledIso],
  );

  const markSaved = useCallback(() => {
    setBaselineJson(draftJson);
    clearLocalDraft();
  }, [draftJson, clearLocalDraft]);

  /** Writes the current form to the server and returns the stored article.
   *  Shared by save and by every status transition, so a transition can never
   *  publish a stale body. The response is returned rather than discarded
   *  because it is the only honest answer to "what state is it in now?". */
  const persist = useCallback(
    async (nextStatus: ArticleStatus) => {
      const payload = buildPayload(nextStatus);
      if (mode === 'create') {
        const res = await api.post<Article>('/admin/articles', payload);
        return res.data;
      }
      const res = await api.put<Article>(`/admin/articles/${articleId}`, payload);
      return res.data;
    },
    [buildPayload, mode, articleId],
  );

  async function save(nextStatus: ArticleStatus, label: string) {
    // Synchronous, before any await: this is the double-submit guard.
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(label);

    try {
      if (nextStatus === 'SCHEDULED') {
        if (!scheduledIso) {
          toast.error('Set a publish time first', {
            description: 'A scheduled article needs a date and time in Dhaka time.',
          });
          return;
        }
        if (scheduleInPast) {
          toast.error('That publish time has already passed', {
            description: 'Choose a time in the future, or publish now instead.',
          });
          return;
        }
      }

      const saved = await persist(nextStatus);
      const id = saved?.id ?? articleId;

      /**
       * Report what the server says it is, not what was asked for.
       *
       * The create endpoint does not read `status` from the body, so a POST
       * that meant "submit for review" comes back a DRAFT. Announcing "Sent for
       * review" over that is the same lie the two old buttons told — the story
       * sat in the writer's drafts and no editor ever saw it. So: check, move it
       * explicitly, and when the move is refused (the status endpoint is
       * EDITOR+) say where the article actually is.
       */
      let applied: ArticleStatus = saved?.status ?? nextStatus;

      // Only a create carries an intended status: an edit-mode save asks for no
      // transition, it reuses the status the article already had. Reconciling
      // there would let a stale tab pull a story that the scheduler published
      // minutes ago back off the public site.
      if (mode === 'create' && id && applied !== nextStatus) {
        try {
          const res = await api.patch<Article>(`/admin/articles/${id}/status`, {
            status: nextStatus,
          });
          applied = res.data?.status ?? nextStatus;
        } catch {
          // The article itself is saved; only the transition was refused, and
          // that is reported below rather than as a failed save.
        }
      }

      setStatus(applied);
      markSaved();

      if (mode === 'create' && applied !== nextStatus) {
        toast.info(`Saved as ${STATUS_LABEL[applied].toLowerCase()}`, {
          description: `Your writing is stored, but it could not be moved to ${STATUS_LABEL[nextStatus].toLowerCase()} — only an editor can do that. Ask one to pick it up.`,
          // Held until dismissed: this is the one outcome the writer has to act
          // on, and a story silently stuck in drafts is how work goes missing.
          duration: 0,
        });
      } else {
        // Keyed off what was stored, not what was requested, so the confirmation
        // cannot describe a state the article is not in.
        toast.success(
          applied === 'PENDING'
            ? 'Sent for review'
            : applied === 'SCHEDULED' && scheduledIso
              ? `Scheduled for ${DHAKA_FORMAT.format(new Date(scheduledIso))} Dhaka time`
              : applied === 'PUBLISHED'
                ? 'Published'
                : applied === 'DRAFT'
                  ? 'Draft saved'
                  : 'Changes saved',
        );
      }

      if (mode === 'create') {
        // Straight into the edit screen for the article that now exists, rather
        // than back to a list where the writer has to find it again.
        router.replace(id ? `/admin/articles/${id}` : '/admin/articles');
      }
    } catch (err) {
      toast.error('Could not save this article', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  /**
   * Moves a saved article between statuses.
   *
   * It always writes the form first. The old edit page patched status alone, so
   * "Publish Now" pushed whatever body was last stored — an editor who had just
   * corrected a name published the uncorrected version and had no way to tell.
   * Saving first rather than blocking the button was the choice because the
   * editor's intent is unambiguous ("publish what I am looking at"); refusing
   * and demanding a separate save only makes them press two buttons for the
   * same outcome.
   */
  async function transition(next: ArticleStatus, label: string) {
    if (mode !== 'edit' || !articleId) return;
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(label);

    try {
      if (next === 'SCHEDULED') {
        if (!scheduledIso || scheduleInPast) {
          toast.error('Set a future publish time first');
          return;
        }
      }

      await persist(next);
      await api.patch(`/admin/articles/${articleId}/status`, { status: next });
      setStatus(next);
      markSaved();

      if (next === 'ARCHIVED') {
        // Reversible, so it runs immediately with an escape hatch rather than
        // stopping the editor with a confirmation dialog.
        toast.success('Archived — it is off the public site', {
          duration: 8000,
          action: {
            label: 'Undo',
            onClick: () => void transition('PUBLISHED', 'Restoring'),
          },
        });
      } else {
        toast.success(`Status is now ${STATUS_LABEL[next]}`);
      }
    } catch (err) {
      // A 403 here is not a fault, it is a permission: reporters cannot move an
      // article themselves. "Could not move this article" plus a raw
      // "Forbidden resource" reads as a broken CMS rather than as a rule.
      const forbidden = err instanceof ApiError && err.status === 403;
      toast.error(
        forbidden
          ? `You cannot move this article to ${STATUS_LABEL[next]}`
          : `Could not move this article to ${STATUS_LABEL[next]}`,
        {
          description: forbidden
            ? 'Changing an article’s status is an editor’s job. Ask one to pick it up.'
            : err instanceof Error
              ? err.message
              : undefined,
        },
      );
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  /** Breaking has its own endpoint, so flagging a story writes only that column
   *  and never has to save the whole article. It shares the in-flight guard
   *  with save and transition because they all write the same row. */
  async function toggleBreaking(nextValue: boolean) {
    // The guard comes BEFORE the optimistic flip. Flipping the switch and then
    // bailing out because a save was in flight left the control showing a state
    // the server had never been told about, with no error and no way back.
    if (mode === 'edit' && inFlight.current) return;

    patch('isBreaking', nextValue);

    if (mode !== 'edit' || !articleId) return;
    inFlight.current = true;
    setBusy('breaking');

    try {
      await api.patch(`/admin/articles/${articleId}/breaking`, {
        isBreaking: nextValue,
      });
      setBaselineJson((current) => {
        const parsed = JSON.parse(current) as ArticleDraft;
        return JSON.stringify({ ...parsed, isBreaking: nextValue });
      });
      toast.success(
        nextValue ? 'Marked as breaking news' : 'No longer breaking news',
        {
          action: {
            label: 'Undo',
            onClick: () => void toggleBreaking(!nextValue),
          },
        },
      );
    } catch (err) {
      patch('isBreaking', !nextValue);
      const forbidden = err instanceof ApiError && err.status === 403;
      toast.error(
        forbidden
          ? 'You cannot flag breaking news'
          : 'Could not change the breaking flag',
        {
          description: forbidden
            ? 'The ticker is an editor’s call. Ask one to flag it.'
            : err instanceof Error
              ? err.message
              : undefined,
        },
      );
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  /**
   * Every action button is a real submit button carrying its intended status as
   * its `value`, and the intent is read back off `submitter`.
   *
   * Reading it from the event rather than from a ref set in `onClick` matters:
   * when native validation rejects the form, no submit event fires at all, so a
   * ref would still be holding "PENDING" the next time someone pressed Enter
   * and a draft would quietly go to the review queue.
   */
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const submitter = (event.nativeEvent as SubmitEvent).submitter as
      | HTMLButtonElement
      | null;
    const requested = submitter?.value || 'SAVE';

    const nextStatus: ArticleStatus =
      requested === 'SAVE'
        ? mode === 'create'
          ? 'DRAFT'
          : status
        : (requested as ArticleStatus);

    void save(
      nextStatus,
      requested === 'PENDING'
        ? 'review'
        : requested === 'SCHEDULED'
          ? 'schedule'
          : 'save',
    );
  }

  /** The editor's Cmd/Ctrl+S. Goes through the form so validation still runs. */
  const formRef = useRef<HTMLFormElement>(null);
  const saveFromKeyboard = useCallback(() => {
    // No submitter, so this lands on the plain save path rather than silently
    // publishing or submitting for review.
    formRef.current?.requestSubmit();
  }, []);

  async function handleCancel() {
    if (dirty && !(await confirmDiscard())) return;
    router.push('/admin/articles');
  }

  /* ── Render ───────────────────────────────────────────────────────────── */

  if (!ready) {
    return (
      <div className="grid min-h-[50vh] place-items-center" role="status">
        <p className="text-body-sm text-content-secondary">Loading article…</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-md border border-line bg-surface-raised p-6">
        <h1 className="text-head-sm font-bold text-content">
          This article could not be loaded
        </h1>
        <p className="mt-2 text-body-sm text-content-secondary">{loadError}</p>
        <a
          href="/admin/articles"
          className="pressable mt-4 inline-flex h-9 items-center rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
        >
          Back to articles
        </a>
      </div>
    );
  }

  const busyAll = busy !== null;

  return (
    <>
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-head-md font-bold text-content sm:text-head-lg">
            {mode === 'create' ? 'New article' : 'Edit article'}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex h-6 items-center rounded-full border px-2.5 text-label-xs font-bold uppercase ${STATUS_TONE[status]}`}
            >
              {STATUS_LABEL[status]}
            </span>
            {draft.isBreaking && (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-live px-2.5 text-label-xs font-bold uppercase text-live-contrast">
                <span
                  className="size-1.5 rounded-full bg-current motion-safe:animate-live-pulse"
                  aria-hidden="true"
                />
                Breaking
              </span>
            )}
            <span className="text-meta text-content-muted">
              {dirty ? 'Unsaved changes' : 'All changes saved'}
            </span>
          </div>
        </div>

        {mode === 'edit' && (
          <StatusActions
            status={status}
            busy={busy}
            disabled={busyAll || !canSubmit}
            blockedReason={
              canSubmit
                ? undefined
                : 'Add a Bengali headline and a category before changing status.'
            }
            onTransition={transition}
            canSchedule={Boolean(scheduledIso) && !scheduleInPast}
          />
        )}
      </header>

      {/* ── Recovered work ─────────────────────────────────────────────── */}
      {recoverable && (
        <div
          role="status"
          className="mb-5 rounded-md border border-line-accent bg-surface-accent p-4"
        >
          <p className="text-body-sm font-semibold text-content">
            Unsaved work from this device was recovered
          </p>
          <p className="mt-1 text-meta text-content-secondary">
            A newer version of this article was left in this browser — probably a
            crash, a closed tab, or an expired session.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(recoverable);
                discardRecovered();
                toast.success('Recovered draft restored', {
                  description: 'Nothing has been sent to the server yet — save it.',
                });
              }}
              className="pressable h-9 rounded-sm bg-accent px-4 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover"
            >
              Restore it
            </button>
            <button
              type="button"
              onClick={() => {
                clearLocalDraft();
                toast.info('Recovered draft discarded');
              }}
              className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
            >
              Discard it
            </button>
          </div>
        </div>
      )}

      {/* ── Form ───────────────────────────────────────────────────────── */}
      <form ref={formRef} onSubmit={handleSubmit} className="pb-4">
        {/* Single column below xl. The old grid jumped straight from one column
            to three at `lg`, which put a 240px-wide rich text editor on a
            tablet. */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-5">
            <Card title="Headlines" id={`${uid}-headlines`}>
              <TextField
                id={`${uid}-titleBn`}
                label="Headline (Bengali)"
                required
                lang="bn"
                bengali
                value={draft.titleBn}
                onChange={(value) => patch('titleBn', value)}
                placeholder="বাংলায় শিরোনাম লিখুন"
                size="lg"
              />
              <TextField
                id={`${uid}-titleEn`}
                label="Headline (English)"
                hint="Optional. When empty, the English site shows the Bengali headline."
                value={draft.titleEn}
                onChange={(value) => patch('titleEn', value)}
                placeholder="English headline"
              />
              <TextAreaField
                id={`${uid}-subBn`}
                label="Standfirst (Bengali)"
                rows={2}
                lang="bn"
                bengali
                value={draft.subHeadline}
                onChange={(value) => patch('subHeadline', value)}
                placeholder="সংক্ষিপ্ত সারসংক্ষেপ"
              />
              <TextAreaField
                id={`${uid}-subEn`}
                label="Standfirst (English)"
                rows={2}
                hint="Without this the English site ran a Bengali deck under an English headline."
                value={draft.subHeadlineEn}
                onChange={(value) => patch('subHeadlineEn', value)}
                placeholder="Short summary line"
              />
            </Card>

            <Card
              title="Article body"
              id={`${uid}-body`}
              aside={
                <LanguageTabs
                  idPrefix={`${uid}-body`}
                  value={bodyTab}
                  onChange={setBodyTab}
                  label="Body language"
                />
              }
            >
              {/* Both editors stay mounted so switching tabs does not throw away
                  undo history or the caret position in the other language. */}
              <div
                role="tabpanel"
                id={`${uid}-body-panel-bn`}
                aria-labelledby={`${uid}-body-tab-bn`}
                hidden={bodyTab !== 'bn'}
              >
                <RichTextEditor
                  content={draft.bodyBn ?? undefined}
                  onChange={(json) => patch('bodyBn', json)}
                  placeholder="বাংলায় প্রতিবেদন লিখুন…"
                  ariaLabel="Article body, Bengali"
                  contentLang="bn"
                  onSave={saveFromKeyboard}
                />
              </div>
              <div
                role="tabpanel"
                id={`${uid}-body-panel-en`}
                aria-labelledby={`${uid}-body-tab-en`}
                hidden={bodyTab !== 'en'}
              >
                <RichTextEditor
                  content={draft.bodyEn ?? undefined}
                  onChange={(json) => patch('bodyEn', json)}
                  placeholder="Write the English version…"
                  ariaLabel="Article body, English"
                  contentLang="en"
                  onSave={saveFromKeyboard}
                />
              </div>
            </Card>

            <Card
              title="Search appearance"
              id={`${uid}-seo`}
              description="How this story looks in a search result."
              aside={
                <LanguageTabs
                  idPrefix={`${uid}-seo`}
                  value={seoTab}
                  onChange={setSeoTab}
                  label="SEO language"
                />
              }
            >
              <div
                role="tabpanel"
                id={`${uid}-seo-panel-bn`}
                aria-labelledby={`${uid}-seo-tab-bn`}
                hidden={seoTab !== 'bn'}
                className="space-y-4"
              >
                <TextField
                  id={`${uid}-seoTitle`}
                  label="Meta title (Bengali)"
                  lang="bn"
                  bengali
                  value={draft.seoTitle}
                  onChange={(value) => patch('seoTitle', value)}
                  maxLength={160}
                  counter={{ value: draft.seoTitle.length, ideal: 60, max: 160 }}
                  placeholder="Falls back to the headline"
                />
                <TextAreaField
                  id={`${uid}-seoDescription`}
                  label="Meta description (Bengali)"
                  lang="bn"
                  bengali
                  rows={3}
                  value={draft.seoDescription}
                  onChange={(value) => patch('seoDescription', value)}
                  maxLength={320}
                  counter={{
                    value: draft.seoDescription.length,
                    ideal: 155,
                    max: 320,
                  }}
                  placeholder="Falls back to the standfirst"
                />
                <SerpPreview
                  title={draft.seoTitle || draft.titleBn}
                  description={draft.seoDescription || draft.subHeadline}
                  lang="bn"
                />
              </div>

              <div
                role="tabpanel"
                id={`${uid}-seo-panel-en`}
                aria-labelledby={`${uid}-seo-tab-en`}
                hidden={seoTab !== 'en'}
                className="space-y-4"
              >
                <TextField
                  id={`${uid}-seoTitleEn`}
                  label="Meta title (English)"
                  value={draft.seoTitleEn}
                  onChange={(value) => patch('seoTitleEn', value)}
                  maxLength={160}
                  counter={{ value: draft.seoTitleEn.length, ideal: 60, max: 160 }}
                  placeholder="Falls back to the English headline"
                />
                <TextAreaField
                  id={`${uid}-seoDescriptionEn`}
                  label="Meta description (English)"
                  rows={3}
                  value={draft.seoDescriptionEn}
                  onChange={(value) => patch('seoDescriptionEn', value)}
                  maxLength={320}
                  counter={{
                    value: draft.seoDescriptionEn.length,
                    ideal: 155,
                    max: 320,
                  }}
                  placeholder="Falls back to the English standfirst"
                />
                <SerpPreview
                  title={draft.seoTitleEn || draft.titleEn || draft.titleBn}
                  description={draft.seoDescriptionEn || draft.subHeadlineEn}
                  lang="en"
                />
              </div>
            </Card>
          </div>

          {/* ── Sidebar ──────────────────────────────────────────────── */}
          <aside className="min-w-0 space-y-5">
            <Card title="Publishing" id={`${uid}-publishing`}>
              <div>
                <label
                  htmlFor={`${uid}-category`}
                  className="block text-label-sm font-semibold uppercase text-content-secondary"
                >
                  Category
                  <span className="ml-1 text-live" aria-hidden="true">
                    *
                  </span>
                </label>
                <select
                  id={`${uid}-category`}
                  required
                  value={draft.categoryId}
                  onChange={(event) => patch('categoryId', event.target.value)}
                  className="mt-1.5 h-10 w-full rounded-sm border border-line bg-surface-sunken px-3 text-body-sm text-content transition-colors duration-fast ease-out focus:border-line-accent"
                >
                  <option value="">Select a category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.nameBn}
                      {category.nameEn ? ` (${category.nameEn})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={`${uid}-scheduledAt`}
                  className="block text-label-sm font-semibold uppercase text-content-secondary"
                >
                  Publish at (Dhaka time)
                </label>
                <input
                  id={`${uid}-scheduledAt`}
                  type="datetime-local"
                  value={draft.scheduledAt}
                  onChange={(event) => patch('scheduledAt', event.target.value)}
                  aria-describedby={`${uid}-scheduledAt-hint`}
                  className="mt-1.5 h-10 w-full rounded-sm border border-line bg-surface-sunken px-3 text-body-sm text-content transition-colors duration-fast ease-out focus:border-line-accent"
                />
                <p
                  id={`${uid}-scheduledAt-hint`}
                  className={`mt-1.5 text-meta ${scheduleInPast ? 'text-warn' : 'text-content-muted'}`}
                >
                  {scheduledIso
                    ? scheduleInPast
                      ? `${DHAKA_FORMAT.format(new Date(scheduledIso))} has already passed in Dhaka.`
                      : `Goes live ${DHAKA_FORMAT.format(new Date(scheduledIso))}, Asia/Dhaka (UTC+6).`
                    : 'Entered and stored as Asia/Dhaka time, whatever your own clock says.'}
                </p>
                {draft.scheduledAt && (
                  <button
                    type="button"
                    onClick={() => patch('scheduledAt', '')}
                    className="pressable mt-2 text-meta font-semibold text-content-accent underline underline-offset-2"
                  >
                    Clear publish time
                  </button>
                )}
              </div>

              {/* A real switch, and it goes both ways. */}
              <div className="flex items-start justify-between gap-3 rounded-sm border border-line bg-surface-sunken p-3">
                <span className="min-w-0">
                  <span
                    id={`${uid}-breaking-label`}
                    className="block text-body-sm font-semibold text-content"
                  >
                    Breaking news
                  </span>
                  <span className="mt-0.5 block text-meta text-content-muted">
                    Pins the story to the ticker across the site.
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.isBreaking}
                  aria-labelledby={`${uid}-breaking-label`}
                  // Disabled for ANY request in flight, not just its own: the
                  // handler refuses to send while a save is running, so a switch
                  // that still looked live would flip and mean nothing.
                  disabled={busyAll}
                  onClick={() => void toggleBreaking(!draft.isBreaking)}
                  className={`pressable relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors duration-fast ease-out disabled:opacity-50 ${
                    draft.isBreaking
                      ? 'border-live bg-live'
                      : 'border-line-strong bg-surface-raised'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute top-0.5 size-4 rounded-full bg-surface-raised shadow-sm transition-[left] duration-fast ease-out ${
                      draft.isBreaking ? 'left-[1.4rem]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            </Card>

            <Card title="Tags" id={`${uid}-tags`}>
              {tags.length === 0 ? (
                <p className="text-body-sm text-content-muted">No tags yet.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {tags.map((tag) => {
                    const selected = draft.tagIds.includes(tag.id);
                    return (
                      <li key={tag.id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            patch(
                              'tagIds',
                              selected
                                ? draft.tagIds.filter((id) => id !== tag.id)
                                : [...draft.tagIds, tag.id],
                            )
                          }
                          className={`pressable h-8 rounded-full border px-3 text-body-sm font-medium transition-colors duration-fast ease-out ${
                            selected
                              ? 'border-accent bg-accent text-accent-contrast'
                              : 'border-line text-content-secondary hover:border-line-strong hover:text-content'
                          }`}
                        >
                          {tag.nameBn}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card title="Featured image" id={`${uid}-image`}>
              <ImageUpload
                value={draft.featuredImageUrl}
                onChange={(url) => patch('featuredImageUrl', url)}
                alt={draft.featuredImageAltBn}
                onAltChange={(value) => patch('featuredImageAltBn', value)}
                altLabel="Alt text (Bengali)"
                label="Featured image"
              />
              {draft.featuredImageUrl && (
                <>
                  <TextField
                    id={`${uid}-altEn`}
                    label="Alt text (English)"
                    value={draft.featuredImageAltEn}
                    onChange={(value) => patch('featuredImageAltEn', value)}
                    placeholder="Description for the English site"
                  />
                  <TextField
                    id={`${uid}-captionBn`}
                    label="Caption (Bengali)"
                    lang="bn"
                    bengali
                    value={draft.featuredImageCaptionBn}
                    onChange={(value) => patch('featuredImageCaptionBn', value)}
                    placeholder="ছবির ক্যাপশন"
                  />
                  <TextField
                    id={`${uid}-captionEn`}
                    label="Caption (English)"
                    value={draft.featuredImageCaptionEn}
                    onChange={(value) => patch('featuredImageCaptionEn', value)}
                    placeholder="Caption shown under the photograph"
                  />
                  <TextField
                    id={`${uid}-credit`}
                    label="Credit"
                    value={draft.featuredImageCredit}
                    onChange={(value) => patch('featuredImageCredit', value)}
                    placeholder="Photographer or agency"
                  />
                </>
              )}
            </Card>

            <Card
              title="Video"
              id={`${uid}-video`}
              description="For the broadcast side of the story."
            >
              <TextField
                id={`${uid}-videoUrl`}
                label="Video URL"
                type="url"
                value={draft.videoUrl}
                onChange={(value) => patch('videoUrl', value)}
                placeholder="https://…"
              />
              <TextField
                id={`${uid}-videoDuration`}
                label="Duration (seconds)"
                type="number"
                min={0}
                value={draft.videoDurationSec}
                onChange={(value) => patch('videoDurationSec', value)}
                hint={formatDuration(draft.videoDurationSec)}
                placeholder="e.g. 185"
              />
            </Card>
          </aside>
        </div>

        {/* ── Actions ────────────────────────────────────────────────── */}
        <div className="sticky bottom-0 z-20 mt-5 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-raised/95 p-3 shadow-lg backdrop-blur">
          {/* Deliberately NOT disabled on incomplete input. Disabling the only
              submit button also disables the browser's implicit submission, so
              Enter does nothing and `required` never reports which field is
              missing — the exact silence this form used to have. Pressing save
              with an empty headline now focuses the headline and says so. */}
          {mode === 'create' ? (
            <>
              <SubmitButton
                value="DRAFT"
                disabled={busyAll}
                busy={busy === 'save'}
                variant="secondary"
              >
                Save draft
              </SubmitButton>
              <SubmitButton
                value="PENDING"
                disabled={busyAll}
                busy={busy === 'review'}
                variant="primary"
              >
                Submit for review
              </SubmitButton>
              <SubmitButton
                value="SCHEDULED"
                disabled={busyAll}
                busy={busy === 'schedule'}
                variant="secondary"
              >
                Schedule
              </SubmitButton>
            </>
          ) : (
            <SubmitButton
              value="SAVE"
              disabled={busyAll}
              busy={busy === 'save'}
              variant="primary"
            >
              Save changes
            </SubmitButton>
          )}

          <button
            type="button"
            onClick={() => void handleCancel()}
            disabled={busyAll}
            className="pressable ml-auto h-10 rounded-sm px-4 text-body-sm font-medium text-content-secondary transition-colors duration-fast ease-out hover:text-content disabled:opacity-50"
          >
            Cancel
          </button>
        </div>

        {!canSubmit && (
          <p className="mt-2 text-meta text-content-muted">
            A Bengali headline and a category are required before this can be
            saved.
          </p>
        )}
      </form>

      <Dialog
        open={discardPrompt !== null}
        onClose={() => {
          discardPrompt?.resolve(false);
          setDiscardPrompt(null);
        }}
        title="Leave without saving?"
        description={
          draft.titleBn
            ? `"${draft.titleBn}" has changes that have not been sent to the server. Leaving now discards them.`
            : 'This article has changes that have not been sent to the server. Leaving now discards them.'
        }
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          discardPrompt?.resolve(true);
          setDiscardPrompt(null);
        }}
      />
    </>
  );
}

/* ── Status transitions ─────────────────────────────────────────────────── */

function StatusActions({
  status,
  busy,
  disabled,
  blockedReason,
  canSchedule,
  onTransition,
}: {
  status: ArticleStatus;
  busy: string | null;
  disabled: boolean;
  /** Why the buttons are off. A disabled control with no explanation is a dead
   *  end — the reader has no way to learn what would re-enable it. */
  blockedReason?: string;
  canSchedule: boolean;
  onTransition: (next: ArticleStatus, label: string) => Promise<void>;
}) {
  const actions: {
    next: ArticleStatus;
    label: string;
    key: string;
    tone: 'accent' | 'quiet';
    available: boolean;
  }[] = [
    {
      next: 'PENDING',
      label: 'Submit for review',
      key: 'to-pending',
      tone: 'quiet',
      available: status === 'DRAFT',
    },
    {
      next: 'PUBLISHED',
      label: 'Publish now',
      key: 'to-published',
      tone: 'accent',
      available: status !== 'PUBLISHED',
    },
    {
      next: 'SCHEDULED',
      label: 'Schedule',
      key: 'to-scheduled',
      tone: 'quiet',
      available: status !== 'SCHEDULED' && status !== 'PUBLISHED' && canSchedule,
    },
    {
      next: 'DRAFT',
      label: 'Return to draft',
      key: 'to-draft',
      tone: 'quiet',
      available: status === 'PENDING' || status === 'SCHEDULED' || status === 'ARCHIVED',
    },
    {
      next: 'ARCHIVED',
      // Says what it removes, rather than a bare "Archive".
      label: 'Archive — take off the site',
      key: 'to-archived',
      tone: 'quiet',
      available: status === 'PUBLISHED',
    },
  ];

  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="flex flex-wrap gap-2">
        {actions
          .filter((action) => action.available)
          .map((action) => (
            <button
              key={action.key}
              type="button"
              disabled={disabled}
              title={blockedReason}
              onClick={() => void onTransition(action.next, action.key)}
              className={`pressable h-9 rounded-sm px-3.5 text-body-sm font-semibold transition-colors duration-fast ease-out disabled:opacity-50 ${
                action.tone === 'accent'
                  ? 'bg-accent text-accent-contrast hover:bg-accent-hover'
                  : 'border border-line text-content hover:bg-surface-sunken'
              }`}
            >
              {busy === action.key ? 'Saving…' : action.label}
            </button>
          ))}
      </div>
      {blockedReason && (
        <p className="text-meta text-content-muted">{blockedReason}</p>
      )}
    </div>
  );
}

/* ── Form primitives ────────────────────────────────────────────────────── */

const INPUT_CLASS =
  'mt-1.5 w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

function FieldLabel({
  htmlFor,
  children,
  required,
}: {
  htmlFor: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-label-sm font-semibold uppercase text-content-secondary"
    >
      {children}
      {required && (
        <span className="ml-1 text-live" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );
}

function FieldFooter({
  hintId,
  hint,
  counter,
}: {
  hintId: string;
  hint?: string;
  counter?: { value: number; ideal: number; max: number };
}) {
  if (!hint && !counter) return null;
  return (
    <div className="mt-1.5 flex items-baseline justify-between gap-3">
      <p id={hintId} className="text-meta text-content-muted">
        {hint}
      </p>
      {counter && (
        <span
          data-numeric
          className={`shrink-0 text-meta ${
            counter.value > counter.ideal ? 'text-warn' : 'text-content-muted'
          }`}
        >
          {counter.value}/{counter.ideal}
        </span>
      )}
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
  required,
  type = 'text',
  lang,
  bengali,
  maxLength,
  min,
  counter,
  size = 'md',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  type?: string;
  lang?: string;
  /** Bengali article content, so it gets the Bengali stack. */
  bengali?: boolean;
  maxLength?: number;
  min?: number;
  counter?: { value: number; ideal: number; max: number };
  size?: 'md' | 'lg';
}) {
  const hintId = `${id}-hint`;
  return (
    <div>
      <FieldLabel htmlFor={id} required={required}>
        {label}
      </FieldLabel>
      <input
        id={id}
        type={type}
        value={value}
        required={required}
        lang={lang}
        maxLength={maxLength}
        min={min}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={hint || counter ? hintId : undefined}
        className={`${INPUT_CLASS} ${bengali ? 'font-bn-sans' : ''} ${
          size === 'lg' ? 'text-head-xs' : ''
        }`}
      />
      <FieldFooter hintId={hintId} hint={hint} counter={counter} />
    </div>
  );
}

function TextAreaField({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
  rows = 3,
  lang,
  bengali,
  maxLength,
  counter,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  rows?: number;
  lang?: string;
  bengali?: boolean;
  maxLength?: number;
  counter?: { value: number; ideal: number; max: number };
}) {
  const hintId = `${id}-hint`;
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <textarea
        id={id}
        rows={rows}
        value={value}
        lang={lang}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={hint || counter ? hintId : undefined}
        className={`${INPUT_CLASS} resize-y ${bengali ? 'font-bn-sans' : ''}`}
      />
      <FieldFooter hintId={hintId} hint={hint} counter={counter} />
    </div>
  );
}

function Card({
  title,
  id,
  description,
  aside,
  children,
}: {
  title: string;
  id: string;
  description?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-md border border-line bg-surface-raised p-4 sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="text-head-xs font-bold text-content">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-meta text-content-muted">{description}</p>
          )}
        </div>
        {aside}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

/** Bengali/English switch for the body and SEO panels. */
function LanguageTabs({
  idPrefix,
  value,
  onChange,
  label,
}: {
  idPrefix: string;
  value: 'bn' | 'en';
  onChange: (value: 'bn' | 'en') => void;
  label: string;
}) {
  const options: { key: 'bn' | 'en'; label: string }[] = [
    { key: 'bn', label: 'বাংলা' },
    { key: 'en', label: 'English' },
  ];

  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex shrink-0 gap-0.5 rounded-sm border border-line bg-surface-sunken p-0.5"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const next = value === 'bn' ? 'en' : 'bn';
        onChange(next);
        // Focus has to travel with the selection. Under a roving tabindex the
        // tab left behind becomes tabindex="-1", so leaving focus on it strands
        // the keyboard inside a control that is no longer in the tab order.
        const buttons =
          event.currentTarget.querySelectorAll<HTMLButtonElement>('button');
        buttons[next === 'bn' ? 0 : 1]?.focus();
      }}
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${option.key}`}
          aria-selected={value === option.key}
          aria-controls={`${idPrefix}-panel-${option.key}`}
          // Roving tabindex: a tablist is one tab stop, arrows move within it.
          tabIndex={value === option.key ? 0 : -1}
          onClick={() => onChange(option.key)}
          className={`pressable h-7 rounded-xs px-3 text-body-sm font-medium transition-colors duration-fast ease-out ${
            value === option.key
              ? 'bg-accent text-accent-contrast'
              : 'text-content-secondary hover:text-content'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SubmitButton({
  value,
  disabled,
  busy,
  variant,
  children,
}: {
  /** The status this button means; read back off the submit event. */
  value: string;
  disabled: boolean;
  busy: boolean;
  variant: 'primary' | 'secondary';
  children: ReactNode;
}) {
  return (
    <button
      // A submit button, not a click handler pretending to be one: this is what
      // makes `required` fire and Enter work.
      type="submit"
      name="intent"
      value={value}
      disabled={disabled}
      aria-busy={busy}
      className={`pressable h-10 rounded-sm px-4 text-body-sm font-semibold transition-colors duration-fast ease-out disabled:opacity-45 ${
        variant === 'primary'
          ? 'bg-accent text-accent-contrast hover:bg-accent-hover'
          : 'border border-line text-content hover:bg-surface-sunken'
      }`}
    >
      {busy ? 'Saving…' : children}
    </button>
  );
}

/**
 * A search result, roughly to Google's truncation points.
 *
 * The counters alone told an editor a title was 74 characters without telling
 * them that the last fourteen would never be seen.
 */
function SerpPreview({
  title,
  description,
  lang,
}: {
  title: string;
  description: string;
  lang: 'bn' | 'en';
}) {
  const shownTitle = title.trim() || 'Untitled article';
  const shownDescription =
    description.trim() ||
    'No description yet — search engines will pick their own snippet.';

  return (
    <div className="rounded-sm border border-line bg-surface-sunken p-3">
      <p className="text-label-xs font-semibold uppercase text-content-muted">
        Search preview
      </p>
      <p className="mt-2 truncate text-meta text-content-secondary">
        dekhun.tv › {lang === 'en' ? 'en › ' : ''}article
      </p>
      <p
        lang={lang}
        className={`mt-0.5 line-clamp-2 text-head-xs font-medium text-content-accent ${
          lang === 'bn' ? 'font-bn-sans' : ''
        }`}
      >
        {shownTitle}
      </p>
      <p
        lang={lang}
        className={`mt-1 line-clamp-2 text-body-sm text-content-secondary ${
          lang === 'bn' ? 'font-bn-sans' : ''
        }`}
      >
        {shownDescription}
      </p>
    </div>
  );
}

/** `185` → `3:05`, so nobody has to divide by sixty in their head. */
function formatDuration(raw: string): string | undefined {
  const seconds = Number.parseInt(raw, 10);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')} long`;
}
