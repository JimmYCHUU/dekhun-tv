import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { formatTime } from '@/lib/format';
import type { LiveState } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * What the reader sees when the channel is not broadcasting.
 *
 * A **server component** — it ships zero JavaScript. That matters because this
 * is the default state on a fresh install: the seeded channel is disabled and
 * has no stream URL, so until someone configures a source this is the live
 * page. It has to be the best-looking thing here, not an error state with a
 * broken-plug icon.
 *
 * It also carries the one piece of information a reader in this situation
 * actually wants, which is when the channel comes back.
 */
export default async function OffAirCard({
  state,
  locale,
  className = '',
}: {
  state: LiveState;
  locale: Locale;
  className?: string;
}) {
  const t = await getTranslations('live');
  const stream = state.stream;

  const notice =
    (locale === 'en' ? stream?.offAirNoticeEn : stream?.offAirNoticeBn) ??
    stream?.offAirNoticeBn ??
    null;
  const noticeLang: 'bn' | 'en' =
    locale === 'en' && stream?.offAirNoticeEn ? 'en' : 'bn';

  const poster = stream?.posterUrl ?? null;
  const posterAlt =
    (locale === 'en' ? stream?.posterAltEn : stream?.posterAltBn) ?? '';
  const next = state.upNext[0] ?? null;

  return (
    <div
      className={`relative grid aspect-video w-full place-items-center overflow-hidden bg-studio-950 ${className}`}
    >
      {poster && (
        <>
          <Image
            src={poster}
            alt={posterAlt}
            fill
            sizes="(max-width: 1024px) 100vw, 66vw"
            className="object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-studio-950/55" aria-hidden="true" />
        </>
      )}

      {/* Grain over the flat fill: a large empty black rectangle reads as a
          rendering failure, and a barely-perceptible texture reads as a slate. */}
      <div className="grain absolute inset-0" aria-hidden="true" />

      <div className="relative max-w-[38rem] px-8 text-center">
        <p className="flex items-center justify-center gap-3">
          <span aria-hidden="true" className="h-px w-8 bg-studio-700" />
          <span className="dateline !text-studio-400">{t('offAir')}</span>
          <span aria-hidden="true" className="h-px w-8 bg-studio-700" />
        </p>

        {notice && (
          <p
            lang={noticeLang}
            className="mt-6 font-bn-display text-head-sm text-studio-100"
          >
            {notice}
          </p>
        )}

        {next && (
          <p className="mt-6 font-mono text-label-sm uppercase tabular-nums text-studio-400">
            {t('returnsAt', { time: formatTime(next.startsAt, locale) })}
          </p>
        )}
      </div>
    </div>
  );
}
