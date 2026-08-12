'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import Dialog from '@/components/admin/Dialog';
import ImageUpload from '@/components/admin/ImageUpload';
import { useToast } from '@/components/admin/Toast';
import { api } from '@/lib/api';
import {
  dhakaClock,
  dhakaLocalToUtc,
  dhakaToday,
  utcToDhakaParts,
} from '@/lib/dhaka-time';
import type {
  ApiResponse,
  Category,
  LiveChannel,
  LiveState,
  Programme,
  ProgrammeRecurrence,
} from '@/lib/types';

/**
 * Live TV — stream settings and the broadcast schedule.
 *
 * One route, two panels. The schedule is meaningless without knowing which
 * stream it belongs to, and splitting them across two routes would force an
 * editor to hold that mapping in their head.
 *
 * Chrome is English-only, matching the rest of the CMS. The *content* fields
 * are bilingual because the public site is.
 *
 * Three decisions worth stating:
 *
 *  - **The provider is a radio group that hides the other side's fields.** A
 *    form showing both an HLS URL and a YouTube id at once invites the "I
 *    filled in the YouTube id but it's still on HLS" support ticket.
 *  - **The on-air control carries a resolved-state readout.** An override
 *    switch that does not say what it currently resolves to is how a channel
 *    gets left forced off overnight.
 *  - **Times are two plain inputs plus a fixed Asia/Dhaka label, never
 *    `datetime-local`.** See the note in `lib/dhaka-time.ts` — that input is
 *    read in the browser's zone and would shift the whole schedule silently.
 */

const FIELD =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';
const LABEL = 'block text-label-sm font-semibold uppercase text-content-muted';
const CARD = 'rounded-sm border border-line bg-surface-raised p-6';

/** Mirrors the API DTO exactly, so the client refuses what the server would. */
const HLS_PATTERN = /^https?:\/\/[^\s]+\.m3u8(\?[^\s]*)?$/i;
const YT_VIDEO = /^[A-Za-z0-9_-]{11}$/;
const YT_CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;

const RECURRENCE_LABEL: Record<ProgrammeRecurrence, string> = {
  NONE: 'Once',
  DAILY: 'Every day',
  WEEKLY: 'Every week',
};

interface ProgrammeDraft {
  id?: string;
  titleBn: string;
  titleEn: string;
  hostBn: string;
  hostEn: string;
  descriptionBn: string;
  date: string;
  from: string;
  to: string;
  recurrence: ProgrammeRecurrence;
  recurrenceUntil: string;
  isRepeat: boolean;
  isPublished: boolean;
  categoryId: string;
}

function emptyDraft(): ProgrammeDraft {
  return {
    titleBn: '',
    titleEn: '',
    hostBn: '',
    hostEn: '',
    descriptionBn: '',
    date: dhakaToday(),
    from: '19:00',
    to: '20:00',
    recurrence: 'DAILY',
    recurrenceUntil: '',
    isRepeat: false,
    isPublished: true,
    categoryId: '',
  };
}

export default function AdminLivePage() {
  const channelSWR = useSWR<ApiResponse<LiveChannel>>('/admin/live/channel', (u: string) =>
    api.get<LiveChannel>(u),
  );
  const stateSWR = useSWR<ApiResponse<LiveState>>('/live', (u: string) =>
    api.get<LiveState>(u),
    { refreshInterval: 30_000 },
  );
  const programmesSWR = useSWR<ApiResponse<Programme[]>>(
    '/admin/live/programmes?limit=100&includeUnpublished=true',
    (u: string) => api.get<Programme[]>(u),
  );
  const categoriesSWR = useSWR<ApiResponse<Category[]>>('/categories', (u: string) =>
    api.get<Category[]>(u),
  );

  const channel = channelSWR.data?.data ?? null;
  const live = stateSWR.data?.data ?? null;
  const programmes = programmesSWR.data?.data ?? [];
  const categories = categoriesSWR.data?.data ?? [];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-head-lg font-bold text-content">
          Live TV
        </h1>
        <p className="mt-1 max-w-measure text-body-sm text-content-secondary">
          The stream the public site plays, and the running order shown beside
          it. All times are Asia/Dhaka.
        </p>
      </header>

      {channelSWR.error && (
        <p className={`${CARD} text-body-sm text-content`}>
          No live channel is configured. Run the database seed to create one.
        </p>
      )}

      {channel && (
        <>
          <AirControl
            channel={channel}
            live={live}
            onChanged={() => {
              void channelSWR.mutate();
              void stateSWR.mutate();
            }}
          />
          <StreamSettings
            channel={channel}
            onSaved={() => {
              void channelSWR.mutate();
              void stateSWR.mutate();
            }}
          />
          <ScheduleManager
            programmes={programmes}
            categories={categories}
            loading={!programmesSWR.data && !programmesSWR.error}
            onChanged={() => {
              void programmesSWR.mutate();
              void stateSWR.mutate();
            }}
          />
        </>
      )}
    </div>
  );
}

/* ══ On-air control ═══════════════════════════════════════════════════════ */

function AirControl({
  channel,
  live,
  onChanged,
}: {
  channel: LiveChannel;
  live: LiveState | null;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const set = async (airState: LiveChannel['airState']) => {
    setBusy(true);
    try {
      const res = await api.patch<LiveChannel>(
        `/admin/live/channel/${channel.id}/air`,
        { airState },
      );
      if (res.error) throw new Error(res.error);
      toast.success(`Air state set to ${airState.replace('_', ' ').toLowerCase()}`);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change air state');
    } finally {
      setBusy(false);
    }
  };

  const onAir = live?.isOnAir ?? false;
  const nowTitle = live?.nowPlaying?.titleBn ?? null;
  const until = live?.nowPlaying ? dhakaClock(live.nowPlaying.endsAt) : null;

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <h2 className={LABEL}>On air</h2>

          {/* The readout. Without this an editor cannot tell what the override
              currently resolves to, only what they last clicked. */}
          <p className="mt-3 flex flex-wrap items-center gap-3">
            <span
              className={
                onAir
                  ? 'tally-dot'
                  : 'inline-block size-[0.4375rem] rounded-full bg-border-strong'
              }
              aria-hidden="true"
            />
            <span
              className={`font-mono text-label-sm font-semibold uppercase tracking-[0.12em] ${
                onAir ? 'text-live' : 'text-content-muted'
              }`}
            >
              {onAir ? 'On air' : 'Off air'}
            </span>
            <span className="text-body-sm text-content-secondary">
              {channel.isEnabled
                ? nowTitle
                  ? `${RECURRENCE_NOTE[channel.airState]} · “${nowTitle}” until ${until}`
                  : RECURRENCE_NOTE[channel.airState]
                : 'The channel is disabled — no live surface renders on the site.'}
            </span>
          </p>
        </div>

        <div
          role="group"
          aria-label="Air state"
          className="flex shrink-0 overflow-hidden rounded-sm border border-line"
        >
          {(['AUTO', 'FORCE_ON', 'FORCE_OFF'] as const).map((value) => (
            <button
              key={value}
              type="button"
              disabled={busy}
              aria-pressed={channel.airState === value}
              onClick={() => void set(value)}
              className={`
                px-4 py-2 text-label-sm font-semibold uppercase
                transition-colors duration-fast ease-out
                disabled:opacity-50
                ${
                  channel.airState === value
                    ? 'bg-accent text-accent-contrast'
                    : 'bg-surface-sunken text-content-secondary hover:text-content'
                }
              `}
            >
              {value === 'AUTO' ? 'Auto' : value === 'FORCE_ON' ? 'Force on' : 'Force off'}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

const RECURRENCE_NOTE: Record<LiveChannel['airState'], string> = {
  AUTO: 'Following the schedule',
  FORCE_ON: 'Forced on air, ignoring the schedule',
  FORCE_OFF: 'Forced off air, ignoring the schedule',
};

/* ══ Stream settings ══════════════════════════════════════════════════════ */

function StreamSettings({
  channel,
  onSaved,
}: {
  channel: LiveChannel;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState(channel);
  const [busy, setBusy] = useState(false);

  useEffect(() => setForm(channel), [channel]);

  const patch = <K extends keyof LiveChannel>(key: K, value: LiveChannel[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const hlsError =
    form.provider === 'HLS' && form.hlsUrl && !HLS_PATTERN.test(form.hlsUrl)
      ? 'Must be an http(s) URL ending in .m3u8'
      : '';
  const ytError =
    form.provider === 'YOUTUBE' && form.youtubeId
      ? form.youtubeIdKind === 'CHANNEL'
        ? YT_CHANNEL.test(form.youtubeId)
          ? ''
          : 'A channel id starts with UC and is 24 characters'
        : YT_VIDEO.test(form.youtubeId)
          ? ''
          : 'A video id is 11 characters'
      : '';

  const embedPreview =
    form.provider === 'YOUTUBE' && form.youtubeId && !ytError
      ? form.youtubeIdKind === 'CHANNEL'
        ? `https://www.youtube-nocookie.com/embed/live_stream?channel=${form.youtubeId}`
        : `https://www.youtube-nocookie.com/embed/${form.youtubeId}`
      : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (hlsError || ytError) return;
    setBusy(true);
    try {
      const res = await api.put<LiveChannel>(`/admin/live/channel/${channel.id}`, {
        titleBn: form.titleBn,
        titleEn: form.titleEn,
        descriptionBn: form.descriptionBn,
        descriptionEn: form.descriptionEn,
        provider: form.provider,
        // Clearing the other provider's settings is expressible because the
        // DTO accepts an explicit null on these fields.
        hlsUrl: form.provider === 'HLS' ? (form.hlsUrl || null) : null,
        youtubeId: form.provider === 'YOUTUBE' ? (form.youtubeId || null) : null,
        youtubeIdKind: form.provider === 'YOUTUBE' ? form.youtubeIdKind : null,
        captionsUrl: form.captionsUrl || null,
        captionsLang: form.captionsLang || null,
        posterUrl: form.posterUrl || null,
        posterAltBn: form.posterAltBn || null,
        posterAltEn: form.posterAltEn || null,
        offAirNoticeBn: form.offAirNoticeBn || null,
        offAirNoticeEn: form.offAirNoticeEn || null,
        isEnabled: form.isEnabled,
      });
      if (res.error) throw new Error(res.error);
      toast.success('Stream settings saved');
      onSaved();
    } catch (err) {
      // The server's message verbatim — "An HLS channel needs a manifest URL
      // before it can be enabled" teaches something; "Failed to save" does not.
      toast.error(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${CARD} space-y-6`}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-head-sm font-bold text-content">
          Stream
        </h2>
        <label className="flex items-center gap-2 text-body-sm text-content">
          <input
            type="checkbox"
            checked={form.isEnabled}
            onChange={(e) => patch('isEnabled', e.target.checked)}
            className="size-4 accent-[rgb(var(--accent))]"
          />
          Enabled
        </label>
      </div>

      {/* Provider: the two option sets are mutually exclusive and only the
          selected one is shown. */}
      <fieldset>
        <legend className={LABEL}>Provider</legend>
        <div className="mt-2 flex gap-4">
          {(['HLS', 'YOUTUBE'] as const).map((value) => (
            <label key={value} className="flex items-center gap-2 text-body-sm text-content">
              <input
                type="radio"
                name="provider"
                checked={form.provider === value}
                onChange={() => patch('provider', value)}
                className="size-4 accent-[rgb(var(--accent))]"
              />
              {value === 'HLS' ? 'HLS (our own origin)' : 'YouTube'}
            </label>
          ))}
        </div>
      </fieldset>

      {form.provider === 'HLS' ? (
        <div>
          <label htmlFor="hlsUrl" className={LABEL}>
            Manifest URL
          </label>
          <input
            id="hlsUrl"
            value={form.hlsUrl ?? ''}
            onChange={(e) => patch('hlsUrl', e.target.value)}
            placeholder="https://origin.example.com/live/master.m3u8"
            className={`${FIELD} mt-2`}
          />
          <p className={`mt-1.5 text-label-sm ${hlsError ? 'text-live' : 'text-content-muted'}`}>
            {hlsError || 'An http(s) URL ending in .m3u8'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <div>
            <label htmlFor="youtubeId" className={LABEL}>
              YouTube id
            </label>
            <input
              id="youtubeId"
              value={form.youtubeId ?? ''}
              onChange={(e) => patch('youtubeId', e.target.value)}
              className={`${FIELD} mt-2`}
            />
            <p className={`mt-1.5 text-label-sm ${ytError ? 'text-live' : 'text-content-muted'}`}>
              {ytError || embedPreview || 'A video id, or a UC… channel id'}
            </p>
          </div>
          <div>
            <label htmlFor="ytKind" className={LABEL}>
              Id names a
            </label>
            <select
              id="ytKind"
              value={form.youtubeIdKind ?? 'VIDEO'}
              onChange={(e) =>
                patch('youtubeIdKind', e.target.value as 'VIDEO' | 'CHANNEL')
              }
              className={`${FIELD} mt-2`}
            >
              <option value="VIDEO">Video</option>
              <option value="CHANNEL">Channel</option>
            </select>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Text label="Title (Bengali)" value={form.titleBn} onChange={(v) => patch('titleBn', v)} />
        <Text label="Title (English)" value={form.titleEn ?? ''} onChange={(v) => patch('titleEn', v)} />
        <Text
          label="Off-air notice (Bengali)"
          value={form.offAirNoticeBn ?? ''}
          onChange={(v) => patch('offAirNoticeBn', v)}
        />
        <Text
          label="Off-air notice (English)"
          value={form.offAirNoticeEn ?? ''}
          onChange={(v) => patch('offAirNoticeEn', v)}
        />
        <Text
          label="Captions URL (optional WebVTT)"
          value={form.captionsUrl ?? ''}
          onChange={(v) => patch('captionsUrl', v)}
        />
        <Text
          label="Captions language"
          value={form.captionsLang ?? ''}
          onChange={(v) => patch('captionsLang', v)}
        />
      </div>

      {/* The poster is what the off-air card and the YouTube facade both show,
          so it is the single most visible field on this form. */}
      <ImageUpload
        label="Poster / off-air frame"
        value={form.posterUrl ?? ''}
        onChange={(v) => patch('posterUrl', v)}
        alt={form.posterAltBn ?? ''}
        onAltChange={(v) => patch('posterAltBn', v)}
        altLabel="Poster alt text (Bengali)"
      />

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy || Boolean(hlsError || ytError)}
          className="pressable rounded-sm bg-accent px-5 py-2.5 text-label-sm font-semibold uppercase text-accent-contrast disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save stream settings'}
        </button>
        <a
          href="/bn/live"
          target="_blank"
          rel="noreferrer"
          className="text-label-sm font-semibold uppercase text-content-accent"
        >
          Open live page ↗
        </a>
      </div>
    </form>
  );
}

function Text({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD} mt-2`}
      />
    </label>
  );
}

/* ══ Schedule ═════════════════════════════════════════════════════════════ */

function ScheduleManager({
  programmes,
  categories,
  loading,
  onChanged,
}: {
  programmes: Programme[];
  categories: Category[];
  loading: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<ProgrammeDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Programme | null>(null);

  const rows = useMemo(
    () =>
      [...programmes].sort((a, b) =>
        dhakaClock(a.startsAt).localeCompare(dhakaClock(b.startsAt)),
      ),
    [programmes],
  );

  /**
   * Overlaps are warned about, never blocked. Dropping a special bulletin
   * inside a rolling-headlines block is a legitimate and frequent editorial
   * act; the server resolves it as latest-start-wins.
   */
  const overlapping = useMemo(() => {
    const ids = new Set<string>();
    for (let i = 0; i < rows.length; i += 1) {
      for (let j = i + 1; j < rows.length; j += 1) {
        const a = rows[i];
        const b = rows[j];
        if (a.recurrence !== b.recurrence) continue;
        const aFrom = dhakaClock(a.startsAt);
        const aTo = dhakaClock(a.endsAt);
        const bFrom = dhakaClock(b.startsAt);
        const bTo = dhakaClock(b.endsAt);
        if (aFrom < bTo && bFrom < aTo) {
          ids.add(a.id);
          ids.add(b.id);
        }
      }
    }
    return ids;
  }, [rows]);

  const openEdit = (p: Programme) => {
    const from = utcToDhakaParts(p.startsAt);
    const to = utcToDhakaParts(p.endsAt);
    setDraft({
      id: p.id,
      titleBn: p.titleBn,
      titleEn: p.titleEn ?? '',
      hostBn: p.hostBn ?? '',
      hostEn: p.hostEn ?? '',
      descriptionBn: p.descriptionBn ?? '',
      date: from.date,
      from: from.time,
      to: to.time,
      recurrence: p.recurrence,
      recurrenceUntil: p.recurrenceUntil
        ? utcToDhakaParts(p.recurrenceUntil).date
        : '',
      isRepeat: p.isRepeat,
      isPublished: p.isPublished,
      categoryId: p.categoryId ?? '',
    });
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      // A slot ending at or before it starts is the midnight case: 23:00–00:00
      // means the following day, not a negative duration.
      const startsAt = dhakaLocalToUtc(draft.date, draft.from);
      let endsAt = dhakaLocalToUtc(draft.date, draft.to);
      if (endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 86_400_000);

      const body = {
        titleBn: draft.titleBn,
        titleEn: draft.titleEn || undefined,
        hostBn: draft.hostBn || undefined,
        hostEn: draft.hostEn || undefined,
        descriptionBn: draft.descriptionBn || undefined,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        recurrence: draft.recurrence,
        recurrenceUntil: draft.recurrenceUntil
          ? dhakaLocalToUtc(draft.recurrenceUntil, '23:59').toISOString()
          : null,
        isRepeat: draft.isRepeat,
        isPublished: draft.isPublished,
        categoryId: draft.categoryId || null,
      };

      const res = draft.id
        ? await api.put<Programme>(`/admin/live/programmes/${draft.id}`, body)
        : await api.post<Programme>('/admin/live/programmes', body);
      if (res.error) throw new Error(res.error);

      toast.success(draft.id ? 'Programme updated' : 'Programme added');
      setDraft(null);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save programme');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: Programme) => {
    try {
      const res = await api.delete(`/admin/live/programmes/${p.id}`);
      if (res.error) throw new Error(res.error);
      toast.success(`Removed “${p.titleBn}”`);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete');
    } finally {
      setPendingDelete(null);
    }
  };

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-head-sm font-bold text-content">
            Schedule
          </h2>
          <p className="mt-1 text-body-sm text-content-secondary">
            All times Asia/Dhaka (UTC+6).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDraft(emptyDraft())}
          className="pressable rounded-sm bg-accent px-4 py-2 text-label-sm font-semibold uppercase text-accent-contrast"
        >
          Add programme
        </button>
      </div>

      {loading ? (
        <p className="mt-6 text-body-sm text-content-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="mt-6 text-body-sm text-content-muted">
          No programmes yet. The live page will show the off-air card.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-line">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline gap-x-5 gap-y-2 py-3">
              <span className="w-28 shrink-0 font-mono text-label-sm tabular-nums text-content-muted">
                {dhakaClock(p.startsAt)}–{dhakaClock(p.endsAt)}
              </span>

              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-semibold text-content">
                  {p.titleBn}
                </span>
                {p.titleEn && (
                  <span className="block text-label-sm text-content-muted">
                    {p.titleEn}
                  </span>
                )}
                {overlapping.has(p.id) && (
                  <span className="mt-1 block text-label-sm text-warn">
                    Overlaps another slot — the later start wins on air.
                  </span>
                )}
              </span>

              <span className="dateline shrink-0">
                {RECURRENCE_LABEL[p.recurrence]}
              </span>
              {p.isRepeat && <span className="dateline shrink-0">Repeat</span>}
              {!p.isPublished && (
                <span className="dateline shrink-0 !text-warn">Unpublished</span>
              )}

              <span className="flex shrink-0 gap-3">
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="text-label-sm font-semibold uppercase text-content-accent"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    // A one-off is recoverable by re-creating it, so it does
                    // not earn a modal. A recurring slot removes every future
                    // airing, which does.
                    p.recurrence === 'NONE' ? void remove(p) : setPendingDelete(p)
                  }
                  className="text-label-sm font-semibold uppercase text-content-muted hover:text-live"
                >
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {draft && (
        <Dialog
          open
          onClose={() => setDraft(null)}
          title={draft.id ? 'Edit programme' : 'Add programme'}
          description="All times are Asia/Dhaka (UTC+6)."
          confirmLabel={busy ? 'Saving…' : 'Save'}
          busy={busy}
          onConfirm={save}
        >
          <div className="grid gap-4">
            <Text
              label="Title (Bengali)"
              value={draft.titleBn}
              onChange={(v) => setDraft({ ...draft, titleBn: v })}
            />
            <Text
              label="Title (English)"
              value={draft.titleEn}
              onChange={(v) => setDraft({ ...draft, titleEn: v })}
            />

            <div className="grid grid-cols-3 gap-3">
              <label className="block">
                <span className={LABEL}>Date</span>
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  className={`${FIELD} mt-2`}
                />
              </label>
              <label className="block">
                <span className={LABEL}>From</span>
                <input
                  type="time"
                  value={draft.from}
                  onChange={(e) => setDraft({ ...draft, from: e.target.value })}
                  className={`${FIELD} mt-2`}
                />
              </label>
              <label className="block">
                <span className={LABEL}>To</span>
                <input
                  type="time"
                  value={draft.to}
                  onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                  className={`${FIELD} mt-2`}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={LABEL}>Repeats</span>
                <select
                  value={draft.recurrence}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      recurrence: e.target.value as ProgrammeRecurrence,
                    })
                  }
                  className={`${FIELD} mt-2`}
                >
                  {(['NONE', 'DAILY', 'WEEKLY'] as const).map((r) => (
                    <option key={r} value={r}>
                      {RECURRENCE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={LABEL}>Until (optional)</span>
                <input
                  type="date"
                  value={draft.recurrenceUntil}
                  disabled={draft.recurrence === 'NONE'}
                  onChange={(e) =>
                    setDraft({ ...draft, recurrenceUntil: e.target.value })
                  }
                  className={`${FIELD} mt-2 disabled:opacity-50`}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Text
                label="Presenter (Bengali)"
                value={draft.hostBn}
                onChange={(v) => setDraft({ ...draft, hostBn: v })}
              />
              <label className="block">
                <span className={LABEL}>Section (optional)</span>
                <select
                  value={draft.categoryId}
                  onChange={(e) =>
                    setDraft({ ...draft, categoryId: e.target.value })
                  }
                  className={`${FIELD} mt-2`}
                >
                  <option value="">None</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn ?? c.nameBn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex gap-6">
              <label className="flex items-center gap-2 text-body-sm text-content">
                <input
                  type="checkbox"
                  checked={draft.isRepeat}
                  onChange={(e) => setDraft({ ...draft, isRepeat: e.target.checked })}
                  className="size-4 accent-[rgb(var(--accent))]"
                />
                This is a rerun
              </label>
              <label className="flex items-center gap-2 text-body-sm text-content">
                <input
                  type="checkbox"
                  checked={draft.isPublished}
                  onChange={(e) =>
                    setDraft({ ...draft, isPublished: e.target.checked })
                  }
                  className="size-4 accent-[rgb(var(--accent))]"
                />
                Published
              </label>
            </div>
          </div>
        </Dialog>
      )}

      {pendingDelete && (
        <Dialog
          open
          onClose={() => setPendingDelete(null)}
          title="Delete this recurring programme?"
          description={`“${pendingDelete.titleBn}” will be removed from every future airing.`}
          confirmLabel="Delete"
          destructive
          onConfirm={() => remove(pendingDelete)}
        />
      )}
    </section>
  );
}
