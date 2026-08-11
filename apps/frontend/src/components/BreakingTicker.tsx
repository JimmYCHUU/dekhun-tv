'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, type Locale } from '@/i18n/routing';
import type { Article } from '@/lib/types';

/**
 * The breaking-news strip.
 *
 * This is the most broadcast-feeling element on the site: a solid LIVE flag
 * against an inverted band, then the headlines rolling past it.
 *
 * **Data comes from the server as a prop.** The old version fetched
 * `/articles/breaking` over SWR on the client, which meant the single most
 * time-critical element on the page was invisible to crawlers, arrived after
 * hydration, and shifted the layout when it did. The parent renders it with
 * `getBreakingArticles()` from `lib/news-api`. `articles` is optional and
 * defaults to empty so an unavailable backend degrades to no strip at all
 * rather than to an empty red band.
 *
 * Three things the previous marquee got wrong:
 *
 *  1. **A fixed 30s duration.** With two items the strip crawled; with twenty
 *     it blurred. The duration is now computed from the actual text length and
 *     handed to CSS as a custom property, so the reading pace is constant
 *     whatever is in the queue.
 *  2. **No way to stop it.** Moving content that cannot be paused is a WCAG
 *     2.2.2 failure outright. It now pauses on hover, on focus-within, and via
 *     a real button.
 *  3. **No landmark.** It was a bare `<div>` with a decorative pulsing dot.
 *
 * The animation itself is a keyframe rather than a transition because it is
 * continuous and has no target state to retarget toward. `ticker-track` is the
 * hook `globals.css` uses to turn the marquee into an ordinary scrollable strip
 * under `prefers-reduced-motion`.
 */

/** Roughly a comfortable reading pace for a strip moving past the eye. */
const CHARS_PER_SECOND = 12;
const MIN_DURATION_S = 18;
const MAX_DURATION_S = 150;

/** Below this the loop shows visible dead space before it repeats. */
const MIN_ITEMS_PER_LOOP = 6;

function headline(article: Article, locale: Locale): string {
  if (locale === 'en' && article.titleEn) return article.titleEn;
  return article.titleBn;
}

export default function BreakingTicker({
  articles = [],
}: {
  articles?: Article[];
}) {
  const t = useTranslations('breaking');
  const locale = useLocale() as Locale;
  const [paused, setPaused] = useState(false);

  if (articles.length === 0) return null;

  // Repeat the set until one loop is wide enough to fill the strip, then run
  // two identical loops: the keyframe translates by exactly -50%, so the second
  // copy is in the first's position at the moment the animation restarts and
  // the seam is invisible.
  const repeats = Math.max(1, Math.ceil(MIN_ITEMS_PER_LOOP / articles.length));
  const loop = Array.from({ length: repeats }, () => articles).flat();

  const characters = loop.reduce(
    // +6 approximates the separator and gap between items.
    (total, article) => total + headline(article, locale).length + 6,
    0,
  );
  const duration = Math.min(
    MAX_DURATION_S,
    Math.max(MIN_DURATION_S, Math.round(characters / CHARS_PER_SECOND)),
  );

  const items = (copy: 'primary' | 'mirror') =>
    loop.map((article, index) => {
      // Only the first pass of the first copy is real content; everything
      // after it exists to fill the loop, and must not be read out or tabbed
      // into a second time.
      const decorative = copy === 'mirror' || index >= articles.length;

      return (
        <li
          key={`${copy}-${article.id}-${index}`}
          className="flex shrink-0 items-center"
          aria-hidden={decorative || undefined}
        >
          <Link
            href={`/${article.category?.slug ?? 'news'}/${article.slug}`}
            tabIndex={decorative ? -1 : undefined}
            className="
              whitespace-nowrap px-5 py-2.5
              font-bn-sans text-body-sm font-medium text-content-inverse
              underline-offset-4 hover:underline
            "
          >
            {headline(article, locale)}
          </Link>
          <span aria-hidden="true" className="size-1 shrink-0 rotate-45 bg-accent" />
        </li>
      );
    });

  return (
    <section
      aria-label={t('region')}
      className="bg-surface-inverse text-content-inverse"
    >
      <div className="mx-auto flex max-w-shell items-stretch">
        {/* The flag. Square corners and a solid fill — this is the one place
            on the site where the geometry should feel like an on-air lower
            third rather than a web component. */}
        <p className="flex shrink-0 items-center gap-2 bg-live px-4 text-label-xs font-bold uppercase text-live-contrast">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-live-contrast motion-safe:animate-live-pulse"
          />
          {t('label')}
        </p>

        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div
            className={`
              ticker-track flex w-max items-stretch
              [animation-name:ticker-scroll]
              [animation-duration:var(--ticker-duration)]
              [animation-timing-function:linear]
              [animation-iteration-count:infinite]
              hover:[animation-play-state:paused]
              focus-within:[animation-play-state:paused]
              motion-reduce:max-w-full
              ${paused ? '[animation-play-state:paused]' : ''}
            `}
            // Proportional speed, expressed as a variable so the keyframe
            // itself stays generic. Longhand animation properties rather than
            // the shorthand: the shorthand would reset play-state and undo the
            // pause utilities above.
            style={{ '--ticker-duration': `${duration}s` } as React.CSSProperties}
          >
            {/* Polite rather than assertive: a genuinely new headline is worth
                announcing, but not worth interrupting whatever is being read. */}
            <ul aria-live="polite" className="flex shrink-0 items-stretch">
              {items('primary')}
            </ul>
            <ul aria-hidden="true" className="flex shrink-0 items-stretch motion-reduce:hidden">
              {items('mirror')}
            </ul>
          </div>

          {/* Fades the headlines into the strip edge instead of cutting them
              mid-word. Decorative, so it never takes the pointer. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-surface-inverse to-transparent"
          />
        </div>

        <button
          type="button"
          onClick={() => setPaused((value) => !value)}
          // The accessible name carries the state, so there is deliberately no
          // aria-pressed: a name that changes *and* a pressed state produces a
          // contradictory double announcement ("Resume, not pressed").
          aria-label={paused ? t('resume') : t('pause')}
          className="
            pressable grid w-10 shrink-0 place-items-center
            text-content-inverse/70
            transition-colors duration-fast ease-out
            hover:text-content-inverse
            motion-reduce:hidden
          "
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </button>
      </div>
    </section>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-3.5" aria-hidden="true">
      <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-3.5" aria-hidden="true">
      <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}
