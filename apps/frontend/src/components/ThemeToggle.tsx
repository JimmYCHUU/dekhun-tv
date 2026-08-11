'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { THEME_STORAGE_KEY } from '@/components/ThemeScript';

/**
 * Light → dark → system, in that order.
 *
 * The three-state cycle exists because "follow the OS" has to be reachable
 * again after an explicit choice. A two-state switch traps the reader in
 * whatever they picked once, which is why an evening dark-mode tap leaves the
 * site dark at breakfast.
 *
 * The theme itself is applied by `ThemeScript` before first paint; this
 * component only writes the same storage key and mirrors the attribute so the
 * change is visible without a reload. `system` *removes* the attribute rather
 * than writing a third value — the CSS already answers `prefers-color-scheme`,
 * and storing "system" as an attribute would freeze it against a later OS
 * change.
 *
 * Hydration: the server cannot know the reader's choice, so the first client
 * render must match the server exactly. The button therefore renders with a
 * fixed neutral icon and a fixed label until mounted. Markup, tag and
 * attributes are identical across that boundary, so nothing reflows and the
 * tab order does not shift.
 */

type ThemeChoice = 'light' | 'dark' | 'system';

/**
 * Two toggles are mounted at once — one in the masthead, one in the mobile
 * drawer — and `storage` only fires in *other* tabs, so it cannot keep them in
 * step. Without this event the drawer's icon and the masthead's icon disagree
 * the moment either is used.
 */
const THEME_CHANGE_EVENT = 'dekhun:themechange';

/** The cycle order. System sits last so the two explicit modes are one tap apart. */
const CYCLE: readonly ThemeChoice[] = ['light', 'dark', 'system'];

function readStoredChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'dark' || stored === 'light' ? stored : 'system';
  } catch {
    // Private mode or blocked storage: the OS preference is the only truth.
    return 'system';
  }
}

function applyAttribute(choice: ThemeChoice) {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
}

function applyChoice(choice: ThemeChoice) {
  applyAttribute(choice);

  try {
    if (choice === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    /* Storage is unavailable; the attribute above still holds for this tab. */
  }

  // The choice travels on the event rather than being re-read from storage:
  // in private mode the write above silently fails, and a listener that trusted
  // storage would immediately snap every toggle back to 'system'.
  window.dispatchEvent(
    new CustomEvent<ThemeChoice>(THEME_CHANGE_EVENT, { detail: choice }),
  );
}

export default function ThemeToggle() {
  const t = useTranslations('theme');
  const [choice, setChoice] = useState<ThemeChoice>('system');
  const [mounted, setMounted] = useState(false);
  /** Only populated after a deliberate change, so nothing is announced on load. */
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    setChoice(readStoredChoice());
    setMounted(true);
  }, []);

  // A second tab (or another window) announces a change through `storage`; the
  // other toggle on this page — masthead and drawer are both mounted — through
  // the custom event. Both land in the same place: adopt the choice, mirror the
  // attribute, redraw this icon.
  useEffect(() => {
    const resync = (next: ThemeChoice) => {
      setChoice(next);
      applyAttribute(next);
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      resync(readStoredChoice());
    };

    const onThemeChange = (event: Event) => {
      resync((event as CustomEvent<ThemeChoice>).detail ?? readStoredChoice());
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
    };
  }, []);

  const advance = useCallback(() => {
    const next = CYCLE[(CYCLE.indexOf(choice) + 1) % CYCLE.length];
    setChoice(next);
    applyChoice(next);
    setAnnouncement(t('current', { mode: t(next) }));
  }, [choice, t]);

  return (
    <>
      <button
        type="button"
        onClick={advance}
        aria-label={t('toggle')}
        // The state is carried by the polite status below rather than by
        // aria-pressed: this is a three-state cycle, and a boolean pressed
        // state would announce two of the three as "not pressed".
        className="
          pressable grid size-9 shrink-0 place-items-center rounded-md
          text-content-secondary
          transition-colors duration-fast ease-out
          hover:bg-surface-sunken hover:text-content
        "
      >
        {/* Before mount the mode is unknown, so a neutral glyph stands in. */}
        <ThemeIcon choice={mounted ? choice : 'system'} />
      </button>

      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </>
  );
}

/**
 * Sun, moon, monitor. Stroke icons at a single weight so the three read as one
 * set — mixing a filled sun with a stroked monitor is the sort of detail that
 * makes an interface look assembled from parts.
 */
function ThemeIcon({ choice }: { choice: ThemeChoice }) {
  const shared = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'size-[18px]',
    'aria-hidden': true,
  };

  if (choice === 'light') {
    return (
      <svg {...shared}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8-1.4 1.4m-10 10-1.4 1.4" />
      </svg>
    );
  }

  if (choice === 'dark') {
    return (
      <svg {...shared}>
        <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2Z" />
      </svg>
    );
  }

  return (
    <svg {...shared}>
      <rect x="3" y="4.5" width="18" height="12" rx="1.5" />
      <path d="M8.5 20h7M12 16.5V20" />
    </svg>
  );
}
