import type { ElementType, ReactNode } from 'react';

/**
 * The page container. One of these, used everywhere.
 *
 * ── What this replaces ─────────────────────────────────────────────────────
 *
 * `mx-auto max-w-shell px-…` was hand-copied at twenty-six call sites with two
 * different paddings: the masthead and homepage used `px-5 lg:px-8`, while the
 * footer, article, category, tag, search and static pages used `px-4 lg:px-6`.
 * The result was that the content column shifted eight pixels sideways when you
 * navigated from the front page to a story, and the footer never lined up with
 * the header above it. `BreakingTicker` had no padding at all, so its LIVE flag
 * ran flush to an edge everything else was inset from.
 *
 * Alignment is not something twenty-six copies of a class string can hold. It
 * is a property of the layout, so it lives in one component.
 *
 * ── Why the page is now full-bleed ─────────────────────────────────────────
 *
 * `max-w-shell` was 82rem — 1312px. On a 1920px display that left roughly
 * 600px of dead margin, and the site read as a narrow strip floating in space.
 * A centred column of fixed width is the single loudest tell of a templated
 * site, and no broadsheet or broadcaster's front page does it.
 *
 * Width is now bounded by a fluid gutter — `clamp(1.125rem, 3.2vw, 4.5rem)` —
 * and by `--shell-max` at 120rem, which exists only to stop the lattice
 * becoming absurd on a 32-inch display and is not reached at 1920. Reading
 * comfort is enforced per column by `--measure`, which is where it belongs:
 * you constrain the line, not the page.
 */
export default function Shell({
  as: Tag = 'div',
  className = '',
  children,
  ...rest
}: {
  as?: ElementType;
  className?: string;
  children: ReactNode;
} & Record<string, unknown>) {
  return (
    <Tag className={`shell ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
