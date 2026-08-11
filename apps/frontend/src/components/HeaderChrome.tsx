'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Scroll behaviour for the masthead.
 *
 * A news page is long, and a header that occupies fixed space at the top of
 * every screen is space taken from the story. This condenses on scroll and
 * hides entirely when the reader is moving down the page, returning the moment
 * they scroll up — the direction change is a reliable signal that they want
 * navigation again.
 *
 * Implementation notes that matter:
 *
 *  - Reads are batched into a rAF callback, so a fast scroll cannot queue up
 *    layout reads on the main thread.
 *  - Only `transform` is animated. Animating `height` or `top` would force
 *    layout on every frame of a scroll, which is the worst possible place to
 *    pay for it.
 *  - A small threshold prevents the header flickering on the sub-pixel scroll
 *    jitter that trackpads and momentum scrolling produce.
 *  - It never hides while focus is inside it, or a keyboard user tabbing into
 *    search would send the thing they are using off-screen.
 */
export default function HeaderChrome({
  children,
}: {
  children: React.ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  const [condensed, setCondensed] = useState(false);
  const lastY = useRef(0);
  const ticking = useRef(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    /** Ignore movements smaller than this; trackpads emit a lot of noise. */
    const THRESHOLD = 8;
    /** Never hide within this distance of the top. */
    const REVEAL_ZONE = 120;

    const evaluate = () => {
      const y = window.scrollY;
      const delta = y - lastY.current;

      setCondensed(y > 24);

      if (Math.abs(delta) > THRESHOLD) {
        const focusInside =
          headerRef.current?.contains(document.activeElement) ?? false;
        setHidden(delta > 0 && y > REVEAL_ZONE && !focusInside);
        lastY.current = y;
      }

      ticking.current = false;
    };

    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      requestAnimationFrame(evaluate);
    };

    lastY.current = window.scrollY;
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      ref={headerRef}
      data-condensed={condensed || undefined}
      className={`
        sticky top-0 z-40
        bg-surface/85 backdrop-blur-xl backdrop-saturate-150
        transition-transform duration-panel ease-out
        motion-reduce:transform-none
        ${hidden ? '-translate-y-full' : 'translate-y-0'}
      `}
    >
      {children}
    </header>
  );
}
