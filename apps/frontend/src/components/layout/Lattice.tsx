import type { ElementType, ReactNode } from 'react';

/**
 * The twelve-column lattice.
 *
 * Every ruled multi-column row on the site is this component. It exists
 * because the recipe — twelve columns, no horizontal gap, a hairline rule and
 * a fixed inset on every column but the first — was being re-derived by hand
 * at each call site, and one of those derivations was silently broken for the
 * life of the layout.
 *
 * ── The bug this closes ────────────────────────────────────────────────────
 *
 * The old markup reached for `lg:rules-between-x`, a rule hand-authored inside
 * `@layer utilities` in the stylesheet. Tailwind extracted `lg:rules-between-x`
 * from the JSX as a candidate, failed to resolve `rules-between-x` as a known
 * utility, and tree-shook the hand-written rule out of the build. The class
 * shipped as a no-op.
 *
 * The consequence was not cosmetic. `rules-between-x` existed to *cancel* the
 * stacked-column spacing that `rules-between` applies on small screens. With it
 * missing, every column after the first kept `margin-top: 1.5rem` and
 * `padding-top: 1.5rem` plus a stray horizontal rule — so on the front page the
 * first item sat 48px above its three neighbours, the vertical column rules
 * never appeared at all, and with `gap-x-0` the columns ran edge to edge with
 * no gutter, giving column one a wider measure than the rest and making it wrap
 * to two lines where the others wrapped to one.
 *
 * The rules now live in the Tailwind plugin, where variants are real, and the
 * grid recipe lives here, where there is one of it.
 *
 * ── Why `ruled` turns off the horizontal gap ───────────────────────────────
 *
 * When ruled, separation is the rule plus its inset. Adding a grid gap on top
 * would double-space the columns and float the rule in the middle of dead air
 * instead of dividing two blocks of type.
 */
export default function Lattice({
  as: Tag = 'div',
  ruled = false,
  className = '',
  children,
  ...rest
}: {
  as?: ElementType;
  /**
   * Stack with hairline rules between items on small screens, then break into
   * ruled columns at `lg`.
   */
  ruled?: boolean;
  className?: string;
  children: ReactNode;
} & Record<string, unknown>) {
  return (
    <Tag
      className={`
        grid grid-cols-1 lg:grid-cols-12
        ${ruled ? 'rules-y lg:gap-x-0 lg:rules-x' : 'gap-x-gutter gap-y-10'}
        ${className}
      `}
      {...rest}
    >
      {children}
    </Tag>
  );
}
