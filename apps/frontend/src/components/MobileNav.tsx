'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/routing';
import SearchBar from '@/components/SearchBar';
import LanguageToggle from '@/components/LanguageToggle';
import ThemeToggle from '@/components/ThemeToggle';
import type { Category } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * The small-screen navigation drawer.
 *
 * The previous version was a bare `{open && <div>}`: no `aria-expanded`, no
 * Escape, no focus trap, no focus restoration, no scroll lock, and it appeared
 * and vanished instantly. A drawer that arrives with no transition gives the
 * reader no sense of where it came from — and one that never returns focus
 * strands a keyboard user at the top of the document.
 *
 * Two implementation details worth stating outright:
 *
 *  1. **It is portalled to `<body>`.** The header applies `backdrop-blur` and
 *     a `transform`, both of which make it the containing block for fixed
 *     descendants — a `position: fixed` drawer rendered inside it would be
 *     positioned against the header, not the viewport, and would be clipped
 *     the moment the header slid away on scroll.
 *
 *  2. **Mount and visual state are separate.** The panel has to exist in the
 *     DOM for one frame in its closed position before it can transition into
 *     the open one, and it has to survive its exit transition before being
 *     removed. `mounted` tracks presence; `shown` tracks the transition target.
 */

/** Matches `--dur-drawer`; the panel is removed once its exit has played. */
const DRAWER_MS = 380;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function MobileNav({
  categories,
  locale,
}: {
  categories: Category[];
  locale: Locale;
}) {
  const t = useTranslations('nav');
  const tTheme = useTranslations('theme');
  const tLanguage = useTranslations('language');
  const pathname = usePathname();

  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  /** Portals cannot render during SSR — `document` does not exist there. */
  const [canPortal, setCanPortal] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const panelId = useId();

  useEffect(() => setCanPortal(true), []);

  const close = useCallback(() => setOpen(false), []);

  /* ── Presence and transition state ──────────────────────────────────── */
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;

    setShown(false);
    const timer = setTimeout(() => setMounted(false), DRAWER_MS);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted || !open) return;
    // One frame in the closed position, then transition. Setting both in the
    // same commit would produce no transition at all.
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [mounted, open]);

  /* ── Focus ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!mounted || !open) return;
    // The panel itself rather than the first link: a screen reader then
    // announces the dialog and its name before reading the navigation.
    panelRef.current?.focus();
  }, [mounted, open]);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    // Focus must go back to what opened the drawer, including when it closed
    // because the reader navigated.
    triggerRef.current?.focus();
  }, [open]);

  /* ── Escape ─────────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      // The drawer contains a combobox whose own Escape dismisses its
      // suggestions. React's delegated listener runs before this document-level
      // one, so an Escape it already consumed arrives here marked handled —
      // without this check, dismissing the suggestion list would also tear down
      // the whole drawer around the reader.
      if (event.defaultPrevented) return;
      close();
    }

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  /* ── Scroll lock ────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!open) return;
    // No scrollbar-width compensation: this drawer only exists below `md`,
    // where scrollbars are overlaid and reserving space would shift the page.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  /* ── Close on navigation ────────────────────────────────────────────── */
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  /* ── Close when the drawer stops applying ───────────────────────────── */
  // The panel is `md:hidden`, so a rotation or resize past that breakpoint
  // would hide it with the body still scroll-locked and focus trapped inside a
  // display:none subtree. 768px is Tailwind's `md`.
  useEffect(() => {
    if (!open) return;

    const query = window.matchMedia('(min-width: 768px)');
    const onChange = () => {
      if (query.matches) close();
    };

    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [open, close]);

  /** Wraps Tab at both ends so focus cannot escape behind the backdrop. */
  function onPanelKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;

    const nodes = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
    );
    if (nodes.length === 0) return;

    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const isCurrent = (href: string) =>
    href === '/'
      ? pathname === '/'
      : pathname === href || pathname.startsWith(`${href}/`);

  const drawer = (
    <div
      className={`fixed inset-0 z-50 md:hidden ${shown ? '' : 'pointer-events-none'}`}
    >
      {/* A real button, not a div with a click handler: the backdrop is a
          dismissal control and is exposed as one. It is deliberately out of
          the tab order — the panel has an explicit close button.

          The scrim is drawn from the neutral ramp rather than from
          `surface-inverse`, because the semantic inverse flips with the theme:
          in dark mode it resolves to a near-white, and a 55% white sheet over a
          near-black page washes the whole document out. Ramp steps are the one
          part of the token layer that is deliberately theme-stable, which is
          the same reason `.scrim-editorial` reaches for `--n-950`. */}
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('closeMenu')}
        onClick={close}
        className={`
          absolute inset-0 bg-[rgb(var(--n-950)/0.55)]
          transition-opacity duration-drawer ease-drawer
          ${shown ? 'opacity-100' : 'opacity-0'}
        `}
      />

      <div
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-label={t('menu')}
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
        className={`
          absolute inset-y-0 right-0 flex w-[min(21rem,86vw)] flex-col
          border-l border-line bg-surface-raised shadow-xl
          transition-transform duration-drawer ease-drawer
          ${shown ? 'translate-x-0' : 'translate-x-full'}
        `}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-label-sm font-bold uppercase text-content-muted">
            {t('menu')}
          </p>
          <button
            type="button"
            onClick={close}
            aria-label={t('closeMenu')}
            className="
              pressable grid size-9 place-items-center rounded-md
              text-content-secondary
              transition-colors duration-fast ease-out
              hover:bg-surface-sunken hover:text-content
            "
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              className="size-5"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="border-b border-line px-4 py-3">
          <SearchBar variant="panel" />
        </div>

        <nav
          aria-label={t('mainNavigation')}
          className="flex-1 overflow-y-auto overscroll-contain px-2 py-3"
        >
          {/* `stagger` only delays opacity and translate — every link is
              clickable from the first frame. */}
          <ul className="stagger">
            <li>
              <DrawerLink href="/" label={t('home')} current={isCurrent('/')} />
            </li>
            {categories.map((category) => {
              const href = `/${category.slug}`;
              return (
                <li key={category.id}>
                  <DrawerLink
                    href={href}
                    label={
                      locale === 'en'
                        ? (category.nameEn ?? category.nameBn)
                        : category.nameBn
                    }
                    current={isCurrent(href)}
                  />
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="space-y-3 border-t border-line px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-label-sm font-semibold uppercase text-content-muted">
              {tLanguage('label')}
            </span>
            <LanguageToggle />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-label-sm font-semibold uppercase text-content-muted">
              {tTheme('label')}
            </span>
            <ThemeToggle />
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        // Only points at the panel while it exists — a dangling aria-controls
        // is worse than none, it sends AT to an element that is not there.
        aria-controls={mounted ? panelId : undefined}
        aria-label={open ? t('closeMenu') : t('openMenu')}
        className="
          pressable grid size-9 shrink-0 place-items-center rounded-md
          text-content-secondary
          transition-colors duration-fast ease-out
          hover:bg-surface-sunken hover:text-content
          md:hidden
        "
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          className="size-5"
          aria-hidden="true"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {canPortal && mounted && createPortal(drawer, document.body)}
    </>
  );
}

/**
 * A drawer section link.
 *
 * The active row is marked with a solid accent rule rather than a fill — at
 * this size a filled row reads as a button, and the drawer is a list of
 * destinations.
 */
function DrawerLink({
  href,
  label,
  current,
}: {
  href: string;
  label: string;
  current: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={`
        relative block rounded-md px-3 py-2.5
        font-bn-sans text-head-xs font-semibold
        transition-colors duration-fast ease-out
        before:absolute before:inset-y-2 before:left-0 before:w-0.5
        before:origin-center before:scale-y-0 before:bg-accent
        before:transition-transform before:duration-menu before:ease-out
        ${
          current
            ? 'text-content before:scale-y-100'
            : 'text-content-secondary hover:bg-surface-sunken hover:text-content'
        }
      `}
    >
      {label}
    </Link>
  );
}
