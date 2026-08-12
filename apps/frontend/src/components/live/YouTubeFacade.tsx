'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

/**
 * A YouTube live embed that costs nothing until it is asked for.
 *
 * The iframe is not rendered on load. A YouTube embed pulls several hundred
 * kilobytes and opens a connection to Google on every page view, including for
 * the large majority of readers who never press play — on a page that carries
 * the on-air bar site-wide, that is a request to Google on essentially every
 * pageview of the site. So the first render is a poster and a button, and the
 * iframe replaces it on a real user gesture.
 *
 * `youtube-nocookie.com` for the same reason: no tracking cookie is set until
 * the reader has chosen to watch.
 *
 * The poster is editor-supplied only. Falling back to
 * `i.ytimg.com/vi/{id}/maxresdefault.jpg` would be convenient and would defeat
 * the entire point — it fires a request to Google on load, which is the thing
 * the facade exists to prevent. With no poster we render the typographic card
 * instead.
 */
export default function YouTubeFacade({
  videoId,
  kind,
  poster,
  posterAlt,
  title,
  className = '',
}: {
  videoId: string;
  kind: 'VIDEO' | 'CHANNEL';
  poster?: string | null;
  posterAlt?: string | null;
  title: string;
  className?: string;
}) {
  const t = useTranslations('live');
  const [active, setActive] = useState(false);

  const src =
    kind === 'CHANNEL'
      ? `https://www.youtube-nocookie.com/embed/live_stream?channel=${encodeURIComponent(videoId)}&autoplay=1&mute=1&playsinline=1`
      : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&cc_load_policy=1`;

  return (
    <div className={`relative aspect-video w-full overflow-hidden bg-studio-950 ${className}`}>
      {active ? (
        <iframe
          src={src}
          title={`${t('watchLive')} — ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          loading="lazy"
          className="absolute inset-0 size-full border-0"
        />
      ) : (
        // A real <button>, so Enter and Space work for free and it lands in the
        // tab order where a reader expects the player to be.
        <button
          type="button"
          onClick={() => setActive(true)}
          aria-label={t('play')}
          className="group absolute inset-0 size-full"
        >
          {poster ? (
            <Image
              src={poster}
              alt={posterAlt ?? ''}
              fill
              sizes="(max-width: 1024px) 100vw, 66vw"
              className="object-cover"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center bg-studio-900">
              <span className="dateline !text-studio-400">{title}</span>
            </span>
          )}

          <span className="absolute inset-0 bg-studio-950/35 transition-colors duration-menu ease-out group-hover:bg-studio-950/20" />

          <span className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center bg-accent text-accent-contrast transition-transform duration-menu ease-out motion-safe:group-hover:scale-105">
            <svg viewBox="0 0 24 24" fill="currentColor" className="size-7 translate-x-px">
              <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
            </svg>
          </span>
        </button>
      )}
    </div>
  );
}
