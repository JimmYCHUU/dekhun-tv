'use client';

import HlsPlayer from '@/components/live/HlsPlayer';
import YouTubeFacade from '@/components/live/YouTubeFacade';
import type { LiveState } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * One interface, two providers.
 *
 * The source is an editorial decision, not a code decision — the station may
 * run its own HLS origin today and relay through YouTube tomorrow, possibly in
 * the middle of an incident. Everything above this component is written against
 * "the channel", and only this file knows there is more than one way to deliver
 * it.
 *
 * ── SSR ────────────────────────────────────────────────────────────────────
 *
 * This is a client component but is deliberately NOT wrapped in
 * `dynamic(..., { ssr: false })`. It renders during SSR and produces the poster
 * frame in the server HTML, which is what makes the poster the LCP element and
 * keeps the page intact for crawlers. Nothing in the render path touches
 * `window`, `document`, `matchMedia` or `canPlayType` — every one of those
 * reads lives inside an effect.
 *
 * The wrapper is `aspect-video` with a solid ground, so the box occupies its
 * final size in the first paint and initialising a player costs zero layout
 * shift.
 *
 * The off-air state is handled by the *server* component `OffAirCard`, which is
 * why it is not a branch here: it is the common case on a fresh install and it
 * should not cost a kilobyte of JavaScript.
 */
export default function LivePlayer({
  state,
  locale,
  className = '',
}: {
  state: LiveState;
  locale: Locale;
  className?: string;
}) {
  const stream = state.stream;
  if (!stream) return null;

  const title =
    (locale === 'en' ? stream.titleEn : stream.titleBn) ?? stream.titleBn;
  const posterAlt =
    (locale === 'en' ? stream.posterAltEn : stream.posterAltBn) ?? '';

  if (stream.provider === 'YOUTUBE' && stream.youtubeId) {
    return (
      <YouTubeFacade
        videoId={stream.youtubeId}
        kind={stream.youtubeIdKind ?? 'VIDEO'}
        poster={stream.posterUrl}
        posterAlt={posterAlt}
        title={title}
        className={className}
      />
    );
  }

  if (stream.provider === 'HLS' && stream.hlsUrl) {
    return (
      <HlsPlayer
        src={stream.hlsUrl}
        poster={stream.posterUrl}
        captionsUrl={stream.captionsUrl}
        captionsLang={stream.captionsLang}
        title={title}
        className={className}
      />
    );
  }

  // A provider selected with no source for it. Treated as off air rather than
  // rendered as a broken player — the caller has already decided whether to
  // show this at all.
  return null;
}
