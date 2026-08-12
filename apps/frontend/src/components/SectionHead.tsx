import type { ElementType, ReactNode } from 'react';
import { Link } from '@/i18n/routing';

/**
 * The opener above every block on the site.
 *
 * A heavy rule, a slug line, and — when the block continues somewhere — a way
 * through to it. One component so the rule weight, the numeral and the baseline
 * are identical everywhere; when this was inline markup repeated per block, the
 * three copies had already drifted apart.
 *
 * ── The rundown numeral ────────────────────────────────────────────────────
 *
 * `০১ /` in mono, in the accent, before the section name. A television
 * newsroom runs the hour off a *rundown*: a numbered running order of what airs
 * and when. Numbering the blocks says this page was ordered by someone, which
 * is exactly what a front page is claiming and what an unnumbered stack of
 * identical sections fails to say. It is set in Bengali numerals on `/bn` and
 * Latin on `/en`, because a numeral the reader cannot read is decoration.
 *
 * ── The layout faults this closes ──────────────────────────────────────────
 *
 * The previous row was `flex items-baseline justify-between` with no `gap`, no
 * `min-w-0` on the heading and no `shrink-0` on the link. Both flex children
 * default to `min-width: auto`, so a long Bengali section name could not shrink
 * and pushed "See all" past the container's padding box and off the edge of the
 * shell.
 *
 * Separately, the link under "Latest news" on the front page was hardcoded to
 * `/politics` — a heading that said one thing above a link that went somewhere
 * else entirely. `href` is now required whenever a link is shown, so that class
 * of mistake cannot be made silently.
 */
export default function SectionHead({
  as: Tag = 'h2',
  id,
  title,
  titleLang,
  href,
  linkLabel,
  index,
  locale,
  className = '',
  children,
}: {
  as?: ElementType;
  id?: string;
  title: ReactNode;
  /** Set when the title is Bengali on an English page, so the metrics correct. */
  titleLang?: 'bn' | 'en';
  /** Where the block continues. Omit for a block that is complete in itself. */
  href?: string;
  linkLabel?: string;
  /** 1-based position in the running order. */
  index?: number;
  locale: string;
  className?: string;
  /** Extra furniture on the right, before the link — filters, a count. */
  children?: ReactNode;
}) {
  const numeral =
    typeof index === 'number'
      ? new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en', {
          minimumIntegerDigits: 2,
        }).format(index)
      : null;

  return (
    <div
      className={`rule-section flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 pt-4 ${className}`}
    >
      <Tag
        id={id}
        // `min-w-0` is what lets a long name shrink instead of shoving the link
        // out of the container.
        className="flex min-w-0 items-baseline gap-3 font-bn-display text-head-md font-bold text-content"
      >
        {numeral && (
          <span
            aria-hidden="true"
            className="shrink-0 font-mono text-label-sm font-medium tabular-nums text-accent"
          >
            {numeral}
            <span className="text-border-strong"> /</span>
          </span>
        )}
        <span className="truncate" lang={titleLang}>
          {title}
        </span>
      </Tag>

      <div className="flex shrink-0 items-baseline gap-4">
        {children}
        {href && linkLabel && (
          <Link
            href={href}
            className="dateline shrink-0 transition-colors duration-fast ease-out hover:text-content-accent"
          >
            {linkLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
