import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { getLiveState } from '@/lib/news-api';
import { formatTime } from '@/lib/format';
import type { Locale } from '@/i18n/routing';

/**
 * The station's on-air strip, under the masthead, on every page.
 *
 * A **server component** that returns `null` when the channel is off. That is
 * the whole performance story: on the overwhelming majority of page loads this
 * contributes no markup, no JavaScript and no request — Next's Data Cache keys
 * on URL, so the `getLiveState` fetch is deduped across every route and the
 * whole site costs one upstream call per 20-second window.
 *
 * ── Why it does not poll ───────────────────────────────────────────────────
 *
 * A poll here would multiply by *total site traffic* rather than by live
 * viewers. A 20-second ISR window is the right freshness for a status strip;
 * the only surface that polls is the live page itself, where the reader is
 * actually watching.
 *
 * ── Why it cannot hurt LCP or CLS ──────────────────────────────────────────
 *
 * It carries no image and no large text, so it cannot become the LCP element.
 * It is in the server HTML from the first byte and never changes client-side,
 * so it introduces no shift. The fixed height stops a two-line Bengali
 * programme title from reflowing the nav above it.
 *
 * ── Why it is quiet ────────────────────────────────────────────────────────
 *
 * `BreakingTicker` keeps sole ownership of the solid tally-red band and the
 * marquee. This bar is a lamp and a line of text. Two red animated bands
 * stacked on top of each other would make neither of them mean anything —
 * "these five stories are urgent" and "the channel is broadcasting" are
 * different claims and must not look like the same one.
 */
export default async function OnAirBar({ locale }: { locale: Locale }) {
  const [t, result] = await Promise.all([
    getTranslations('live'),
    getLiveState(),
  ]);

  if (!result.ok) return null;
  const state = result.data;
  if (!state.isOnAir || !state.stream) return null;

  const now = state.nowPlaying;
  const nowTitle = now
    ? ((locale === 'en' ? now.titleEn : now.titleBn) ?? now.titleBn)
    : ((locale === 'en' ? state.stream.titleEn : state.stream.titleBn) ??
      state.stream.titleBn);
  const nowLang: 'bn' | 'en' =
    locale === 'en' && (now?.titleEn ?? state.stream.titleEn) ? 'en' : 'bn';

  const next = state.upNext[0] ?? null;
  const nextTitle = next
    ? ((locale === 'en' ? next.titleEn : next.titleBn) ?? next.titleBn)
    : null;

  return (
    <div className="studio border-b border-line">
      <Link
        href="/live"
        className="shell flex h-9 items-center gap-3 text-content transition-colors duration-fast ease-out hover:text-content-accent"
      >
        <span className="flex shrink-0 items-center gap-2">
          <span className="tally-dot" aria-hidden="true" />
          <span className="dateline !text-live">{t('onAir')}</span>
        </span>

        <span className="min-w-0 flex-1 truncate text-body-sm" lang={nowLang}>
          {nowTitle}
        </span>

        {next && nextTitle && (
          // The handover is the piece of information a reader actually wants
          // from a status strip, and it is the first thing to drop when there
          // is no room for it.
          <span className="hidden shrink-0 items-center gap-2 md:flex">
            <span className="dateline">{t('upNext')}</span>
            <span className="font-mono text-label-sm tabular-nums text-content-secondary">
              {formatTime(next.startsAt, locale)}
            </span>
          </span>
        )}
      </Link>
    </div>
  );
}
