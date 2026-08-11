/**
 * Front-page loading state.
 *
 * A skeleton rather than a spinner: the homepage has a fixed, recognisable
 * shape, so drawing that shape tells the reader what is arriving and stops the
 * layout jumping when it does. A centred spinner communicates only "wait".
 *
 * Two deliberate constraints:
 *
 *  - **Synchronous, and a server component.** A Suspense fallback must render
 *    without suspending, so this cannot `await getTranslations`, and there is
 *    nothing interactive here to justify `'use client'`.
 *  - **`aria-hidden` throughout.** With no translated string available, the
 *    honest option is to say nothing: the skeleton is pure decoration, and
 *    Next's route announcer already tells assistive tech the page changed.
 *    A skeleton exposed to a screen reader is a screenful of meaningless boxes.
 */
export default function HomeLoading() {
  return (
    <main id="main" aria-hidden="true">
      {/* ── Lead package ─────────────────────────────────────────────────── */}
      <div className="mx-auto max-w-shell px-4 pt-8 lg:px-6 lg:pt-10">
        <div className="grid gap-x-10 gap-y-10 lg:grid-cols-12">
          <Block className="aspect-[3/4] rounded-lg sm:aspect-[16/10] lg:col-span-8" />

          <div className="lg:col-span-4">
            <Block className="h-5 w-32" />
            <ul className="mt-4 divide-y divide-line">
              {ROWS_3.map((row) => (
                <li key={row} className="py-4 first:pt-0 last:pb-0">
                  <InlineRow />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* ── Latest + most read ───────────────────────────────────────────── */}
      <div className="mt-12 border-y border-line bg-surface-sunken lg:mt-16">
        <div className="mx-auto max-w-shell px-4 py-12 lg:px-6 lg:py-16">
          <div className="grid gap-x-10 gap-y-12 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <Block className="h-6 w-40" />

              <div className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2">
                {ROWS_2.map((row) => (
                  <div key={row}>
                    <Block className="aspect-[16/10] rounded-md" />
                    <Block className="mt-3 h-3 w-20" />
                    <Block className="mt-2.5 h-5 w-full" />
                    <Block className="mt-2 h-5 w-4/5" />
                  </div>
                ))}
              </div>

              <ul className="mt-8 divide-y divide-line border-t border-line">
                {ROWS_3.map((row) => (
                  <li key={row} className="py-4">
                    <InlineRow />
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-4">
              <Block className="h-5 w-28" />
              <ul className="mt-4 divide-y divide-line">
                {ROWS_5.map((row) => (
                  <li key={row} className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
                    <Block className="h-6 w-7 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <InlineRow />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* ── First section block ──────────────────────────────────────────── */}
      <div className="mx-auto max-w-shell px-4 py-12 lg:px-6 lg:py-16">
        <div className="border-t-2 border-content pb-6 pt-3.5">
          <Block className="h-7 w-44" />
        </div>
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Block className="aspect-[16/10] rounded-md" />
            <Block className="mt-3 h-3 w-24" />
            <Block className="mt-2.5 h-6 w-full" />
            <Block className="mt-2 h-6 w-3/4" />
          </div>
          <ul className="divide-y divide-line lg:col-span-5">
            {ROWS_3.map((row) => (
              <li key={row} className="py-4 first:pt-0 last:pb-0">
                <InlineRow />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}

// Stable keys for placeholder rows — index keys on a static list are fine, but
// named constants keep the markup readable.
const ROWS_2 = ['a', 'b'];
const ROWS_3 = ['a', 'b', 'c'];
const ROWS_5 = ['a', 'b', 'c', 'd', 'e'];

/** One skeleton surface, with the sweep the `shimmer` keyframe drives. */
function Block({ className = '' }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-xs bg-line ${className}`}>
      {/* Starts off-screen, so under reduced motion — where the animation is
          suppressed — the sweep is simply absent rather than frozen mid-block. */}
      <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent motion-safe:animate-shimmer" />
    </div>
  );
}

/** The thumbnail-beside-headline row used by `ArticleCard variant="inline"`. */
function InlineRow() {
  return (
    <div className="flex items-start gap-3.5">
      <div className="min-w-0 flex-1">
        <Block className="h-3 w-16" />
        <Block className="mt-2 h-4 w-full" />
        <Block className="mt-2 h-4 w-2/3" />
      </div>
      <Block className="h-16 w-20 shrink-0 rounded-sm" />
    </div>
  );
}
