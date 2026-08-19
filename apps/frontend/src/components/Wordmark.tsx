import { useLocale } from 'next-intl';
import type { Locale } from '@/i18n/routing';

/**
 * The Dekhun TV identity.
 *
 * Replaces `dekhunlogo.jpg` — a raster wordmark, white Bengali type on a flat
 * orange square with a drop shadow. That file could not survive the uses a
 * masthead demands: it had no transparent version, no compact mark for a
 * favicon or an OG card, no dark-theme variant, and a shadow baked into the
 * pixels.
 *
 * The identity is split the way a real one is:
 *
 *   **Mark** — vector, drawn here. A broadcast frame with a play form cut out
 *   of it, so the shape reads as both a screen and a signal. দেখুন means
 *   "watch", so the mark states the brand's verb rather than decorating its
 *   name. It is built from a 24-unit grid with no strokes under 2 units, which
 *   is what keeps it legible at 16px.
 *
 *   **Wordmark** — live text in the brand typeface, not outlines. It therefore
 *   inherits the theme, switches language with the interface, and stays crisp
 *   at any size. Bengali is the primary lockup; the Latin form is a kicker
 *   beneath it rather than an equal partner, which is the correct hierarchy
 *   for a Bangladeshi outlet.
 */

export function Mark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      {/* The tile. A generous radius reads as a screen bezel rather than as a
          generic app icon, and it is the shape that survives at 16px. */}
      <rect width="24" height="24" rx="5.6" className="fill-accent" />
      {/*
        Screen and play form are ONE even-odd path, so the play is a hole rather
        than a shape drawn on top. That keeps the mark to two colours, lets it
        sit on any ground, and means the counter never fills in when the whole
        thing is scaled down to a favicon.
      */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.6 5.6h10.8a2.4 2.4 0 0 1 2.4 2.4v8a2.4 2.4 0 0 1-2.4 2.4H6.6A2.4 2.4 0 0 1 4.2 16V8a2.4 2.4 0 0 1 2.4-2.4Zm4.02 3.63a.85.85 0 0 0-1.32.71v4.12a.85.85 0 0 0 1.32.71l3.24-2.06a.85.85 0 0 0 0-1.42l-3.24-2.06Z"
        className="fill-surface"
      />
    </svg>
  );
}

/**
 * Full lockup: mark plus name.
 *
 * `useLocale` rather than a prop so the header does not have to thread the
 * locale through every call site.
 */
export default function Wordmark({
  className = '',
  showKicker = true,
}: {
  className?: string;
  showKicker?: boolean;
}) {
  const locale = useLocale() as Locale;

  return (
    /* The `em` sizes below need something to resolve against.
       
       Call sites size this lockup by height (`h-8 sm:h-10`), which sets the
       mark but says nothing about type — so every `em` here was resolving
       against the inherited 16px body size instead of the lockup. The kicker,
       at `0.42em`, was shipping at **6.7px**: uppercase, tracked +0.22em and
       set in the muted colour. It was not readable. The wordmark also never
       grew at `sm:` while the mark beside it did, so the lockup came apart at
       the breakpoint.
       
       An explicit font-size here anchors the whole lockup and lets it scale
       with the mark. */
    <span
      className={`inline-flex items-center gap-2.5 text-[1.125rem] sm:text-[1.375rem] ${className}`}
    >
      <Mark className="h-full w-auto shrink-0" />

      <span className="flex flex-col justify-center leading-none">
        {locale === 'bn' ? (
          <span lang="bn" className="font-bn-display text-[1.35em] font-extrabold text-content">
            দেখুন
            {/* The "TV" is set apart in the Latin grotesque: a broadcast
                brand's channel suffix reads as a call sign, not as part of
                the Bengali word. */}
            <span className="ml-1.5 font-sans text-[0.72em] font-bold tracking-[0.02em] text-content-accent">
              TV
            </span>
          </span>
        ) : (
          <span className="font-sans text-[1.25em] font-extrabold tracking-[-0.025em] text-content">
            Dekhun
            <span className="ml-1.5 text-content-accent">TV</span>
          </span>
        )}

        {showKicker && (
          <span className="mt-[0.2em] hidden text-[0.5em] font-semibold uppercase tracking-[0.18em] text-content-muted sm:block">
            {locale === 'bn' ? 'DEKHUN TV' : 'দেখুন টিভি'}
          </span>
        )}
      </span>
    </span>
  );
}
