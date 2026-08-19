/**
 * Front-page loading state.
 *
 * A skeleton rather than a spinner: the homepage has a fixed, recognisable
 * shape, so drawing that shape tells the reader what is arriving and stops the
 * layout jumping when it does. A centred spinner communicates only "wait".
 *
 * It has to track the real page. This file was still drawing the layout from
 * two redesigns ago — an 8/4 split with a `aspect-[3/4] rounded-lg` lead and a
 * sunken "latest + most read" band — so the skeleton resolved into a page that
 * looked nothing like it, which is worse than no skeleton at all. It now mirrors
 * the lead package and the 5/4/3 row beneath it, and uses the same rule
 * utilities so the hairlines land in the same places.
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
      {/* ── Hero ─────────────────────────────────────────────────────────
          The same min-heights the real hero uses, so the swap costs no
          layout shift. Studio ground, because the hero is a studio plate. */}
      <div className="studio relative min-h-[24rem] bg-studio-900 sm:min-h-[30rem] lg:min-h-[34rem]">
        <div className="shell flex h-full min-h-[24rem] flex-col justify-end pb-10 pt-24 sm:min-h-[30rem] sm:pb-24 lg:min-h-[34rem] lg:pb-32">
          <div className="max-w-[20rem] sm:max-w-[32rem] lg:max-w-[44rem]">
            <Block className="h-3 w-24" />
            <Block className="mt-4 h-8 w-full sm:h-10" />
            <Block className="mt-3 h-8 w-4/5 sm:h-10" />
            <Block className="mt-5 h-4 w-3/4" />
          </div>
        </div>
      </div>

      {/* ── Panel row ────────────────────────────────────────────────── */}
      <div className="shell relative z-10 sm:-mt-14 lg:-mt-20">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ROWS_3.map((row) => (
            <div key={row} className="border border-line bg-surface-raised">
              <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                <Block className="h-3 w-20" />
                <Block className="h-3 w-12" />
              </div>
              <div className="px-4 pb-4 pt-3.5">
                <Block className="h-5 w-full" />
                <Block className="mt-2.5 h-5 w-3/4" />
                <Block className="mt-4 h-3 w-full" />
                <Block className="mt-2 h-3 w-5/6" />
              </div>
              <Block className="aspect-[2/1] w-full" />
            </div>
          ))}
        </div>
      </div>

      {/* ── The desk: rail · centre · rail ───────────────────────────── */}
      <div className="shell mt-band lg:mt-band-lg">
        <div className="grid grid-cols-1 rules-y lg:grid-cols-12 lg:gap-x-0 lg:rules-x">
          <div className="lg:col-span-3">
            <Block className="h-4 w-28" />
            <div className="rules-y mt-4">
              {ROWS_5.map((row) => (
                <div key={row}>
                  <Block className="h-4 w-full" />
                  <Block className="mt-2 h-4 w-2/3" />
                  <Block className="mt-2.5 h-3 w-20" />
                </div>
              ))}
            </div>
          </div>

          <div className="rules-y lg:col-span-6">
            <div>
              <Block className="aspect-[3/2] w-full" />
              <Block className="mt-4 h-6 w-full" />
              <Block className="mt-2.5 h-6 w-3/4" />
              <Block className="mt-3 h-3 w-24" />
            </div>
            {ROWS_2.map((row) => (
              <div key={row} className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <Block className="h-4 w-full" />
                  <Block className="mt-2 h-4 w-2/3" />
                  <Block className="mt-2.5 h-3 w-20" />
                </div>
                <Block className="size-[68px] shrink-0 sm:size-[84px]" />
              </div>
            ))}
          </div>

          <div className="lg:col-span-3">
            <Block className="h-4 w-24" />
            <div className="rules-y mt-4">
              {ROWS_5.map((row) => (
                <div key={row} className="flex items-start gap-4">
                  <Block className="h-5 w-7 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <Block className="h-4 w-full" />
                    <Block className="mt-2 h-4 w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          </div>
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
