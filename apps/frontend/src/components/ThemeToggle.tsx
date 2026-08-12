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
 * ── What changed, and why ─────────────────────────────────────────────────
 *
 * The button used to draw sun / moon / monitor for the three *choices*, and it
 * always drew the monitor until hydration finished — so on every load it
 * visibly flipped to the real icon a moment later, and two screenshots taken
 * seconds apart showed two different glyphs for the same state. Worse, the icon
 * was the only signal: an icon-only control with a static "Change theme" label
 * gave no way to tell which of three modes was live.
 *
 * Now the icon shows the *effective* theme — what you are looking at — and it
 * is driven entirely by CSS off the `data-theme` attribute that `ThemeScript`
 * stamps before paint. It is therefore correct in the very first frame, with no
 * flip and no hydration guard.
 *
 * "System" is a modifier on top of that, not a third icon: a small mark appears
 * beside the glyph meaning "this is following your device". That reads as
 * *sun, automatically* rather than as a monitor that could mean anything, and
 * it is the one piece that genuinely cannot be known before mount — so it fades
 * in rather than replacing anything.
 *
 * The accessible name always names the current mode outright, so the state is
 * available without interpreting an icon at all.
 */

type ThemeChoice = 'light' | 'dark' | 'system';

/**
 * Two toggles are mounted at once — one in the masthead, one in the mobile
 * drawer — and `storage` only fires in *other* tabs, so it cannot keep them in
 * step. Without this event the drawer's state and the masthead's disagree the
 * moment either is used.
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

function prefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

/**
 * `data-theme` is now always present — 'system' resolves to the OS value here
 * rather than removing the attribute. Removing it was correct while the
 * stylesheet answered `prefers-color-scheme` itself; it no longer does, because
 * that duplicated the entire dark palette.
 */
function applyAttribute(choice: ThemeChoice) {
  const resolved = choice === 'system' ? (prefersDark() ? 'dark' : 'light') : choice;
  document.documentElement.setAttribute('data-theme', resolved);
}

function applyChoice(choice: ThemeChoice) {
  applyAttribute(choice);

  try {
    if (choice === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    /* Storage is unavailable; the attribute above still holds for this tab. */
  }

  // The choice travels on the event rather than being re-read from storage: in
  // private mode the write above silently fails, and a listener that trusted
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
  // the custom event. Both land in the same place.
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

  // Before mount the stored choice is unknown, so the label describes the
  // control rather than claiming a mode it cannot yet read.
  const label = mounted ? t('current', { mode: t(choice) }) : t('toggle');

  return (
    <>
      <button
        type="button"
        onClick={advance}
        aria-label={label}
        title={label}
        // The state is carried by the accessible name and the polite status
        // below rather than by aria-pressed: this is a three-state cycle, and a
        // boolean pressed state would announce two of the three as "not
        // pressed".
        className="
          pressable relative grid size-9 shrink-0 place-items-center rounded-sm
          text-content-secondary
          transition-colors duration-fast ease-out
          hover:bg-surface-sunken hover:text-content
        "
      >
        {/* Both glyphs ship; CSS picks one off the stamped attribute, so the
            right icon is in the very first painted frame. */}
        <SunIcon className="dark:hidden" />
        <MoonIcon className="hidden dark:block" />

        {/* "Following your device". The only part that needs hydration, so it
            fades in over 160ms instead of swapping the glyph underneath it. */}
        <span
          aria-hidden
          className={`
            pointer-events-none absolute bottom-1 right-1 size-1 rounded-full
            bg-accent transition-opacity duration-fast ease-out
            ${mounted && choice === 'system' ? 'opacity-100' : 'opacity-0'}
          `}
        />
      </button>

      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </>
  );
}

/**
 * Stroke icons at a single weight so the pair reads as one set — mixing a
 * filled sun with a stroked moon is the sort of detail that makes an interface
 * look assembled from parts.
 */
const shared = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function SunIcon({ className }: { className?: string }) {
  return (
    <svg {...shared} className={`size-[18px] ${className ?? ''}`}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8-1.4 1.4m-10 10-1.4 1.4" />
    </svg>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg {...shared} className={`size-[18px] ${className ?? ''}`}>
      <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2Z" />
    </svg>
  );
}
