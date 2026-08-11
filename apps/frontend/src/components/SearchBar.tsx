'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter, type Locale } from '@/i18n/routing';
import { sanitizeHighlight } from '@/lib/sanitize';
import type { ApiResponse } from '@/lib/types';

/**
 * Header search with live suggestions — a real ARIA combobox.
 *
 * What was kept: the 300ms debounce, the two-character floor, close-on-
 * outside-click, and `sanitizeHighlight` over MeiliSearch's `_formatted`
 * output. That last one is load-bearing: `_formatted` is HTML, MeiliSearch
 * does not escape the underlying text, and it goes into
 * `dangerouslySetInnerHTML` — rendering it raw is a stored-XSS sink.
 *
 * What was added:
 *
 *  - **The combobox contract.** `role="combobox"` with `aria-expanded`,
 *    `aria-controls`, `aria-autocomplete` and `aria-activedescendant` over a
 *    `role="listbox"` popup. Previously the suggestions were a plain `<div>`
 *    of links: a screen reader was never told the popup had opened, and there
 *    was no way to reach it from the keyboard at all.
 *  - **Keyboard.** Arrow keys move the active option, Enter opens it, Escape
 *    closes the popup and then clears the field.
 *  - **An AbortController.** Responses arrive out of order — a slow query for
 *    "ঢা" could land after the fast one for "ঢাকা" and replace the correct
 *    results with stale ones. The in-flight request is now cancelled on every
 *    new keystroke.
 *  - **A polite result count**, so the popup opening is audible rather than
 *    purely visual.
 *
 * Focus stays on the input throughout: options are pointed at with
 * `aria-activedescendant` rather than focused. Moving DOM focus into the list
 * would take it out of the text field, and typing would stop working.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

const DEBOUNCE_MS = 300;
const MIN_CHARS = 2;
const MAX_SUGGESTIONS = 6;

interface SearchHit {
  id: string;
  slug: string;
  titleBn: string;
  titleEn?: string;
  categorySlug: string;
  categoryNameBn: string;
  categoryNameEn?: string;
  publishedAt?: string;
  /** MeiliSearch highlight markup. Unescaped — never render without sanitising. */
  _formatted?: {
    titleBn?: string;
    titleEn?: string;
    subHeadline?: string;
  };
}

/** Headline in the reader's language, preferring the highlighted variant. */
function hitTitle(hit: SearchHit, locale: Locale): string {
  if (locale === 'en' && hit.titleEn) return hit._formatted?.titleEn ?? hit.titleEn;
  return hit._formatted?.titleBn ?? hit.titleBn;
}

function hitCategory(hit: SearchHit, locale: Locale): string {
  return locale === 'en'
    ? (hit.categoryNameEn ?? hit.categoryNameBn)
    : hit.categoryNameBn;
}

function hitHref(hit: SearchHit): string {
  return `/${hit.categorySlug || 'news'}/${hit.slug}`;
}

export default function SearchBar({
  /** `masthead` is the compact header field; `panel` fills the mobile drawer. */
  variant = 'masthead',
}: {
  variant?: 'masthead' | 'panel';
}) {
  const t = useTranslations('search');
  const locale = useLocale() as Locale;
  const router = useRouter();

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  /** Drives the entrance transition; see the note where the popup renders. */
  const [entered, setEntered] = useState(false);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Two instances exist at once (masthead and mobile drawer), so these ids
  // cannot be literals — duplicates would point aria-controls at the wrong
  // popup and break both.
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-listbox`;
  const optionId = (index: number) => `${uid}-option-${index}`;

  /* ── Fetch ──────────────────────────────────────────────────────────── */
  useEffect(() => {
    const trimmed = query.trim();

    if (trimmed.length < MIN_CHARS) {
      abortRef.current?.abort();
      setHits([]);
      setOpen(false);
      setLoading(false);
      setFailed(false);
      setActiveIndex(-1);
      return;
    }

    setLoading(true);

    const timer = setTimeout(async () => {
      // Cancel whatever is still in flight before starting the next request,
      // so an earlier, slower response can never overwrite a newer one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch(
          `${API_BASE}/search?q=${encodeURIComponent(trimmed)}&limit=${MAX_SUGGESTIONS}`,
          { signal: controller.signal, headers: { Accept: 'application/json' } },
        );
        if (!res.ok) throw new Error(`search ${res.status}`);

        const json = (await res.json()) as ApiResponse<SearchHit[]>;
        setHits(json.data ?? []);
        setFailed(false);
        setActiveIndex(-1);
        setOpen(true);
      } catch (err) {
        // An abort is the expected outcome of typing, not a failure.
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setHits([]);
        setFailed(true);
        setOpen(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query]);

  // Unmounting mid-request would otherwise leave a setState on a dead component.
  useEffect(() => () => abortRef.current?.abort(), []);

  /* ── Dismissal ──────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  /* ── Entrance ───────────────────────────────────────────────────────── */
  // The popup mounts in its collapsed state and transitions on the next frame.
  // A transition — not a keyframe — because the reader can retarget it at any
  // moment by typing again, and a keyframe would restart from zero each time.
  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  /* ── Actions ────────────────────────────────────────────────────────── */
  function submitQuery(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    setOpen(false);
    inputRef.current?.blur();
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const count = hits.length;

    switch (event.key) {
      case 'ArrowDown': {
        if (!count) return;
        event.preventDefault();
        if (!open) {
          setOpen(true);
          setActiveIndex(0);
          return;
        }
        setActiveIndex((index) => (index + 1) % count);
        return;
      }
      case 'ArrowUp': {
        if (!count) return;
        event.preventDefault();
        if (!open) {
          setOpen(true);
          setActiveIndex(count - 1);
          return;
        }
        setActiveIndex((index) => (index <= 0 ? count - 1 : index - 1));
        return;
      }
      case 'Enter': {
        if (open && activeIndex >= 0 && hits[activeIndex]) {
          // The form's submit would otherwise fire as well and send the reader
          // to the results page instead of the story they selected.
          event.preventDefault();
          const hit = hits[activeIndex];
          setOpen(false);
          setQuery('');
          router.push(hitHref(hit));
        }
        return;
      }
      case 'Escape': {
        // First Escape dismisses the suggestions, second clears the field —
        // so an accidental dismissal does not also destroy what was typed.
        // Either branch consumes the key, and both must say so: this field also
        // renders inside the mobile drawer, whose document-level Escape handler
        // would otherwise close the drawer out from under the reader.
        if (open) {
          event.preventDefault();
          setOpen(false);
          setActiveIndex(-1);
        } else if (query) {
          event.preventDefault();
          setQuery('');
        }
        return;
      }
      case 'Tab': {
        setActiveIndex(-1);
        return;
      }
    }
  }

  // `open` is only ever set from a settled response, so this does not need to
  // exclude the in-flight case. It deliberately does NOT require hits: a search
  // that returns nothing has to say so on screen, not only to the status
  // region, or a sighted reader watches the spinner disappear into silence.
  const showPopup = open && query.trim().length >= MIN_CHARS;

  /** Announced politely; empty while idle so nothing is read on load. */
  const status = loading
    ? t('searching')
    : failed
      ? t('failed')
      : open
        ? hits.length > 0
          ? t('resultsFound', { count: hits.length })
          : t('noResults')
        : '';

  return (
    <div
      ref={wrapperRef}
      className={`relative ${variant === 'panel' ? 'w-full' : ''}`}
      // Tabbing past the popup should close it. `relatedTarget` tells us where
      // focus went; only leaving the component entirely counts.
      onBlur={(event) => {
        if (!wrapperRef.current?.contains(event.relatedTarget as Node)) {
          setOpen(false);
        }
      }}
    >
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          submitQuery(query);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {t('label')}
        </label>

        <div className="relative">
          <SearchIcon />

          <input
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded={showPopup}
            // Only while the popup exists; pointing at an element that is not
            // in the document sends assistive tech nowhere.
            aria-controls={showPopup ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={
              showPopup && activeIndex >= 0 ? optionId(activeIndex) : undefined
            }
            autoComplete="off"
            value={query}
            placeholder={t('placeholder')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => {
              if (hits.length > 0) setOpen(true);
            }}
            className={`
              rounded-md border border-line bg-surface-sunken
              py-1.5 pl-8 pr-8
              font-bn-sans text-body-sm text-content
              placeholder:text-content-muted
              transition-colors duration-fast ease-out
              hover:border-line-strong
              focus:border-line-accent
              ${variant === 'masthead' ? 'w-44 lg:w-60' : 'w-full'}
            `}
          />

          {loading && <Spinner />}

          {!loading && query && (
            <button
              type="button"
              aria-label={t('clear')}
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="
                pressable absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2
                place-items-center rounded-sm text-content-muted
                transition-colors duration-fast ease-out
                hover:text-content
              "
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                className="size-3.5"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </div>
      </form>

      {/* The popup scales from the corner it is anchored to, so it reads as
          coming out of the field rather than materialising over it. Never from
          scale(0): a menu that grows from a point pops, it does not arrive. */}
      {showPopup && (
        <div
          className={`
            absolute z-50 mt-1.5 w-[min(22rem,calc(100vw-2rem))]
            overflow-hidden rounded-lg border border-line bg-surface-raised shadow-xl
            transition-[opacity,transform] duration-menu ease-out
            ${
              // The origin is the corner the popup is anchored to, so it
              // appears to come out of the field rather than over it. Written
              // as one branch each because two competing transform-origin
              // utilities would be resolved by stylesheet order, not by the
              // order they appear in this string.
              variant === 'panel'
                ? 'left-0 origin-top-left'
                : 'right-0 origin-top-right'
            }
            ${entered ? 'scale-100 opacity-100' : 'scale-[0.97] opacity-0'}
          `}
        >
          <div id={listId} role="listbox" aria-label={t('suggestions')}>
            {hits.map((hit, index) => (
              <Link
                key={hit.id}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                // Options are reached with the arrow keys via
                // aria-activedescendant, so they must not also be tab stops.
                tabIndex={-1}
                href={hitHref(hit)}
                onClick={() => {
                  setOpen(false);
                  setQuery('');
                }}
                onMouseMove={() => setActiveIndex(index)}
                className={`
                  block border-b border-line px-4 py-2.5 last:border-b-0
                  transition-colors duration-fast ease-out
                  ${index === activeIndex ? 'bg-surface-sunken' : ''}
                `}
              >
                <span
                  className="
                    font-bn-sans text-body-sm font-medium leading-snug
                    text-content line-clamp-2
                    [&_em]:not-italic [&_em]:font-bold [&_em]:text-content-accent
                  "
                  // Sanitised above; `_formatted` is attacker-influenced HTML.
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHighlight(hitTitle(hit, locale)),
                  }}
                />
                <span className="mt-1 block text-label-xs font-semibold uppercase text-content-muted">
                  {hitCategory(hit, locale)}
                </span>
              </Link>
            ))}
          </div>

          {failed ? (
            <p className="px-4 py-3 text-body-sm text-content-secondary">
              {t('failed')}
            </p>
          ) : hits.length === 0 ? (
            <div className="px-4 py-3">
              <p className="text-body-sm font-medium text-content">
                {t('noResults')}
              </p>
              <p className="mt-0.5 text-meta text-content-muted">
                {t('noResultsHint')}
              </p>
            </div>
          ) : (
            <div className="border-t border-line bg-surface-sunken">
              <Link
                href={`/search?q=${encodeURIComponent(query.trim())}`}
                onClick={() => setOpen(false)}
                className="
                  block px-4 py-2.5 text-body-sm font-semibold text-content-accent
                  transition-colors duration-fast ease-out
                  hover:text-accent-hover
                "
              >
                {t('allResults', { query: query.trim() })}
                <span aria-hidden="true"> →</span>
              </Link>
            </div>
          )}
        </div>
      )}

      <span role="status" aria-live="polite" className="sr-only">
        {status}
      </span>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-content-muted"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

/** Continuous, so a keyframe is correct here — there is nothing to interrupt. */
function Spinner() {
  return (
    <span
      className="
        absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 rounded-full
        border-2 border-line border-t-accent
        motion-safe:animate-spin
      "
      aria-hidden="true"
    />
  );
}
