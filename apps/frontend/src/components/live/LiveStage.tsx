'use client';

import useSWR from 'swr';
import { useTranslations } from 'next-intl';
import LivePlayer from '@/components/live/LivePlayer';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/format';
import type { ApiResponse, LiveState } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * The live page's stage: the player, plus the on-air readout beside it.
 *
 * This is the only surface on the site that polls, and the interval is derived
 * from the payload rather than fixed.
 *
 * ── Why polling and not websockets ─────────────────────────────────────────
 *
 * There is no websocket, no SSE and no Redis pub/sub anywhere in this
 * codebase. Adding one means sticky sessions at the proxy, a fan-out channel
 * across replicas, and a new class of connection-leak bug — for a signal that
 * changes a handful of times an hour.
 *
 * The cost of the poll is one Redis GET on a single key, stampede-collapsed
 * per process by `CacheService.getOrSet`'s in-flight map. Ten thousand
 * concurrent viewers at a 60-second mean interval is roughly 170 requests a
 * second against one key — noise for Redis, and it never reaches Postgres.
 *
 * ── Why the interval is derived ────────────────────────────────────────────
 *
 * `nextTransitionAt` is the next instant the answer can change. Polling faster
 * than that learns nothing. So mid-programme this backs off toward 90 seconds,
 * and approaching a handover it tightens to 15 — dense exactly when something
 * is about to happen and sparse the rest of the time.
 *
 * If sub-second latency is ever needed, the upgrade is an SSE endpoint emitting
 * on the same cache bust; the payload shape does not change.
 */

/** Never faster than this, never slower than that. */
const MIN_INTERVAL_MS = 15_000;
const MAX_INTERVAL_MS = 90_000;

function intervalFor(state: LiveState | undefined): number {
  if (!state?.nextTransitionAt) return 60_000;
  const remaining = Date.parse(state.nextTransitionAt) - Date.now();
  return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, remaining));
}

export default function LiveStage({
  initial,
  locale,
}: {
  initial: LiveState;
  locale: Locale;
}) {
  const t = useTranslations('live');

  const { data } = useSWR<ApiResponse<LiveState>>(
    '/live',
    (url: string) => api.get<LiveState>(url),
    {
      fallbackData: { data: initial, error: null, meta: null },
      refreshInterval: (latest) => intervalFor(latest?.data ?? undefined),
      // A backgrounded tab must not poll. This is the difference between a
      // parked tab costing nothing and costing a request a minute, forever.
      refreshWhenHidden: false,
      // Coming back to the tab should show truth immediately rather than
      // waiting out the remainder of an interval.
      revalidateOnFocus: true,
      keepPreviousData: true,
    },
  );

  const state = data?.data ?? initial;
  const now = state.nowPlaying;

  const nowTitle = now
    ? ((locale === 'en' ? now.titleEn : now.titleBn) ?? now.titleBn)
    : null;
  const nowLang: 'bn' | 'en' = locale === 'en' && now?.titleEn ? 'en' : 'bn';
  const host = now
    ? ((locale === 'en' ? now.hostEn : now.hostBn) ?? now.hostBn)
    : null;

  return (
    <div className="grid gap-y-8 lg:grid-cols-12 lg:gap-x-gutter">
      <div className="lg:col-span-8">
        <LivePlayer state={state} locale={locale} />
      </div>

      <div className="lg:col-span-4">
        <p className="flex items-center gap-2.5">
          <span className="tally-dot" aria-hidden="true" />
          <span className="dateline !text-live">{t('onAir')}</span>
        </p>

        {now && nowTitle ? (
          <>
            <h2
              lang={nowLang}
              className="mt-4 font-bn-display text-head-lg font-bold text-content"
            >
              {nowTitle}
            </h2>

            <p className="mt-3 font-mono text-label-sm tabular-nums text-content-muted">
              {formatTime(now.startsAt, locale)} — {formatTime(now.endsAt, locale)}
              {now.isRepeat && <span className="ml-3">· {t('repeat')}</span>}
            </p>

            {host && (
              <p className="mt-2 text-body-sm text-content-secondary">
                <span className="text-content-muted">{t('host')} </span>
                {host}
              </p>
            )}

            {/* A progress bar for the current programme. Driven off the
                server's clock rather than the browser's, which is why
                `serverTime` is stamped fresh on every response instead of
                being cached with the rest of the payload. */}
            <ProgressBar
              startsAt={now.startsAt}
              endsAt={now.endsAt}
              serverTime={state.serverTime}
            />
          </>
        ) : (
          <p className="mt-4 text-body text-content-secondary">
            {(locale === 'en'
              ? state.stream?.descriptionEn
              : state.stream?.descriptionBn) ?? state.stream?.descriptionBn}
          </p>
        )}

        {state.upNext.length > 0 && (
          <div className="mt-9">
            <h3 className="rule-item pt-4 dateline">{t('upNext')}</h3>
            <ol className="mt-4 space-y-3.5">
              {state.upNext.slice(0, 3).map((item) => {
                const title =
                  (locale === 'en' ? item.titleEn : item.titleBn) ??
                  item.titleBn;
                return (
                  <li
                    key={item.occurrenceId}
                    className="flex items-baseline gap-4"
                  >
                    <span className="shrink-0 font-mono text-label-sm tabular-nums text-content-muted">
                      {formatTime(item.startsAt, locale)}
                    </span>
                    <span
                      className="min-w-0 text-body-sm text-content"
                      lang={locale === 'en' && item.titleEn ? 'en' : 'bn'}
                    >
                      {title}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * How far through the current programme we are.
 *
 * Rendered from the server's clock, not `Date.now()`, so it stays honest on a
 * device whose clock is wrong — and so the first client render matches the
 * server's. It does not tick: a bar that animates every second on a page that
 * is already playing video is motion for its own sake, and it re-renders on
 * every poll anyway.
 */
function ProgressBar({
  startsAt,
  endsAt,
  serverTime,
}: {
  startsAt: string;
  endsAt: string;
  serverTime: string;
}) {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  const now = Date.parse(serverTime);
  const span = end - start;
  if (!(span > 0)) return null;

  const pct = Math.min(100, Math.max(0, ((now - start) / span) * 100));

  return (
    <div
      className="mt-5 h-0.5 w-full bg-line"
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full bg-live transition-[width] duration-panel ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
