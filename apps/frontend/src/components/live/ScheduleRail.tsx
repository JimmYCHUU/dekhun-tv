import { getTranslations } from 'next-intl/server';
import { formatTime } from '@/lib/format';
import type { ProgrammeOccurrence } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * The day's running order.
 *
 * A **server component**, rendered from a five-minute cache. A published
 * schedule does not change minute to minute, so polling it would be waste; the
 * *current* row is marked from `nowPlaying`, which is on a 20-second window,
 * and being up to 20 seconds stale about which row is highlighted is not a
 * defect anyone can perceive.
 *
 * Set as a rundown rather than a card grid: a timecode gutter down the left,
 * one hairline per row, and the on-air row marked with the tally rather than
 * with a coloured box. This is what a running order looks like on the wall of a
 * gallery, and it is the reason the page reads as a broadcaster's rather than
 * as a blog's "upcoming events" widget.
 */
export default async function ScheduleRail({
  occurrences,
  nowPlayingId,
  locale,
}: {
  occurrences: ProgrammeOccurrence[];
  nowPlayingId: string | null;
  locale: Locale;
}) {
  const t = await getTranslations('live');
  if (occurrences.length === 0) return null;

  return (
    <section aria-labelledby="schedule-heading">
      <h2
        id="schedule-heading"
        className="rule-section pt-4 font-bn-display text-head-md font-bold text-content"
      >
        {t('schedule')}
      </h2>

      <ol className="mt-6">
        {occurrences.map((item) => {
          const isNow = item.occurrenceId === nowPlayingId;
          const title =
            (locale === 'en' ? item.titleEn : item.titleBn) ?? item.titleBn;
          const titleLang: 'bn' | 'en' =
            locale === 'en' && item.titleEn ? 'en' : 'bn';
          const host =
            (locale === 'en' ? item.hostEn : item.hostBn) ?? item.hostBn;

          return (
            <li
              key={item.occurrenceId}
              // `aria-current="true"` rather than a visual-only highlight: the
              // on-air row is the single most useful fact on this list and it
              // must survive being read aloud.
              aria-current={isNow ? 'true' : undefined}
              className={`
                rule-item flex items-baseline gap-5 py-4
                ${isNow ? 'text-content' : 'text-content-secondary'}
              `}
            >
              <span className="flex w-24 shrink-0 items-center gap-2 font-mono text-label-sm tabular-nums">
                {isNow ? (
                  <span className="tally-dot" aria-hidden="true" />
                ) : (
                  <span className="size-[0.4375rem] shrink-0" aria-hidden="true" />
                )}
                <span className={isNow ? 'text-live' : 'text-content-muted'}>
                  {formatTime(item.startsAt, locale)}
                </span>
              </span>

              <span className="min-w-0 flex-1">
                <span
                  lang={titleLang}
                  className={`block font-bn-display text-head-xs ${
                    isNow ? 'font-bold' : 'font-semibold'
                  }`}
                >
                  {title}
                </span>
                {host && (
                  <span className="mt-1 block text-body-sm text-content-muted">
                    {host}
                  </span>
                )}
              </span>

              <span className="flex shrink-0 items-center gap-3">
                {item.isRepeat && (
                  <span className="dateline">{t('repeat')}</span>
                )}
                {isNow && (
                  <span className="dateline !text-live">{t('onAir')}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
