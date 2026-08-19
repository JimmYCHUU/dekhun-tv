'use client';

import { Link, usePathname } from '@/i18n/routing';
import type { Locale } from '@/i18n/routing';

/**
 * A section link in the masthead strip.
 *
 * The underline is drawn with a pseudo-element scaled on the X axis rather than
 * an animated border, so it composites on the GPU instead of forcing layout —
 * and it grows from the left, which reads as the link being activated rather
 * than merely appearing.
 *
 * Latin labels are set as tracked-out small caps; Bengali labels are not.
 * Bengali has no case, so `uppercase` is a no-op that only risks confusing a
 * screen reader, and +0.09em tracking breaks the joining that holds a Bengali
 * word together — the section names were visibly coming apart.
 *
 * ── Why this is a client component ─────────────────────────────────────────
 *
 * It exists to answer "which section am I in?", and that needs the pathname.
 *
 * `SiteHeader` is a server component and this used to live inside it, which
 * meant `aria-current` was never passed — so the two `aria-[current=page]`
 * rules below, which hold the underline open and lift the label to full
 * contrast, had never once matched. The styling for the active section shipped
 * and was dead. `MobileNav` got this right because it was already a client
 * component; the desktop strip simply never had the pathname to compare
 * against.
 *
 * `usePathname` comes from `@/i18n/routing`, so it returns the path *without*
 * the locale prefix and `/bn/sports` and `/en/sports` both compare as
 * `/sports`.
 */
export default function NavLink({
  href,
  label,
  locale,
  lang = 'en',
  tally,
}: {
  href: string;
  label: string;
  locale: Locale;
  lang?: 'bn' | 'en';
  /**
   * Prefix a tally lamp — reserved for the live feed.
   *
   * `'on'` is the live lamp: tally red, pulsing. `'off'` is a dark, static
   * bulb. The distinction is the whole point of a tally: a lamp that glows red
   * and breathes whether or not the camera is live tells the presenter nothing,
   * and telling a reader the channel is broadcasting when it is not is the one
   * lie this component could tell.
   */
  tally?: 'on' | 'off';
}) {
  const bengali = lang === 'bn' || locale === 'bn';
  const pathname = usePathname();

  // Home matches only itself. Every other entry also owns its story pages, so
  // `/sports/some-headline` keeps the Sports underline lit — a reader inside a
  // story is still inside that section.
  const current =
    href === '/'
      ? pathname === '/'
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      lang={lang}
      aria-current={current ? 'page' : undefined}
      className={`
        relative flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-3
        ${tally === 'on' ? 'text-content' : 'text-content-secondary'}
        transition-colors duration-fast ease-out
        after:absolute after:inset-x-4 after:bottom-0 after:h-[2px]
        after:origin-left after:scale-x-0 after:bg-accent
        after:transition-transform after:duration-menu after:ease-out
        hover:text-content
        motion-safe:hover:after:scale-x-100
        aria-[current=page]:text-content
        aria-[current=page]:after:scale-x-100
        ${
          bengali
            ? 'font-bn-display text-body-sm font-semibold'
            : 'font-mono text-label-sm font-medium uppercase tracking-[0.12em]'
        }
      `}
    >
      {tally === 'on' && <span className="tally-dot shrink-0" aria-hidden="true" />}
      {tally === 'off' && (
        <span
          aria-hidden="true"
          className="size-[0.4375rem] shrink-0 rounded-full bg-border-strong"
        />
      )}
      {label}
    </Link>
  );
}
