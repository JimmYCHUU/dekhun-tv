'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

/**
 * Share controls.
 *
 * Rebuilt for three reasons:
 *
 *  1. The icons were text glyphs — a literal `f`, `▶` and `𝕏`. `𝕏` is a maths
 *     symbol outside most font coverage, so it rendered as tofu on Android and
 *     as a serif capital on Windows. They are real SVG paths now.
 *  2. `copyLink` called `navigator.clipboard.writeText(url)` without awaiting
 *     it and then announced success through `window.alert`. The promise
 *     rejects in an insecure context or when permission is denied, so the
 *     alert claimed a copy that never happened — and an alert blocks the whole
 *     page to say something a button can say itself.
 *  3. Every string was hardcoded Bengali.
 *
 * On a device with the OS share sheet the network buttons are redundant, so
 * they are replaced by a single native share control. That decision can only
 * be made after mount — `navigator.share` does not exist during SSR — hence
 * the effect rather than a render-time check, which would hydrate mismatched.
 */

type CopyState = 'idle' | 'copied' | 'failed';

export default function ShareButtons({
  url,
  title,
}: {
  url: string;
  title: string;
}) {
  const t = useTranslations('article');
  const [canShareNatively, setCanShareNatively] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    setCanShareNatively(typeof navigator !== 'undefined' && 'share' in navigator);
    return () => clearTimeout(resetTimer.current);
  }, []);

  const flash = useCallback((state: CopyState) => {
    setCopyState(state);
    clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopyState('idle'), 2200);
  }, []);

  const copyLink = useCallback(async () => {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      // Awaited: the whole point. A rejected promise is a failed copy.
      await navigator.clipboard.writeText(url);
      flash('copied');
    } catch {
      flash('failed');
    }
  }, [url, flash]);

  const shareNatively = useCallback(async () => {
    try {
      await navigator.share({ title, url });
    } catch {
      // A cancelled share sheet rejects exactly like a failed one, and telling
      // someone their deliberate cancellation went wrong is worse than silence.
    }
  }, [title, url]);

  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);

  return (
    <div className="flex items-center gap-2">
      <span className="mr-0.5 hidden text-label-sm font-semibold uppercase text-content-muted sm:inline">
        {t('share')}
      </span>

      {canShareNatively ? (
        <button
          type="button"
          onClick={shareNatively}
          className={`${CONTROL} gap-2 px-3`}
        >
          <ShareIcon />
          <span className="text-body-sm font-medium">{t('share')}</span>
        </button>
      ) : (
        <>
          <NetworkLink
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
            label={t('shareOn', { network: 'Facebook' })}
          >
            <FacebookIcon />
          </NetworkLink>
          <NetworkLink
            href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
            label={t('shareOn', { network: 'WhatsApp' })}
          >
            <WhatsAppIcon />
          </NetworkLink>
          <NetworkLink
            href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`}
            label={t('shareOn', { network: 'X' })}
          >
            <XIcon />
          </NetworkLink>
        </>
      )}

      <button
        type="button"
        onClick={copyLink}
        aria-label={t('copyLink')}
        className={`${CONTROL} size-9`}
      >
        {copyState === 'copied' ? <CheckIcon /> : <LinkIcon />}
      </button>

      {/* Inline, polite, and the only place the outcome is reported — the
          button's own icon change is not announced by a screen reader. */}
      <span
        role="status"
        aria-live="polite"
        className={`text-label-sm ${
          copyState === 'failed' ? 'text-live' : 'text-content-muted'
        }`}
      >
        {copyState === 'copied' && t('linkCopied')}
        {copyState === 'failed' && t('copyFailed')}
      </span>
    </div>
  );
}

/**
 * One control treatment for all of them. Network brand colours are deliberately
 * absent: four saturated logos beside a headline is decoration, and the design
 * language here is restraint.
 */
const CONTROL =
  'pressable inline-flex items-center justify-center rounded-sm border border-line text-content-secondary transition-colors duration-fast ease-out hover:border-line-strong hover:text-content';

function NetworkLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      // `noopener` is what stops the share window reaching back through
      // window.opener; `nofollow` keeps the share URLs out of the link graph.
      rel="noopener noreferrer nofollow"
      aria-label={label}
      className={`${CONTROL} size-9`}
    >
      {children}
    </a>
  );
}

/* ── Icons ──────────────────────────────────────────────────────────────
   All decorative: each control carries its own accessible name. */

const ICON = 'size-4';

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={ICON} aria-hidden="true">
      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.77-3.91 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.45 2.91h-2.33V22c4.78-.76 8.44-4.92 8.44-9.94Z" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={ICON} aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.47-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.14-.14.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.66-1.6-.91-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.87 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2-1.42.25-.69.25-1.28.18-1.41-.08-.12-.28-.2-.57-.34M12.05 21.8h-.01c-1.77 0-3.5-.48-5.03-1.38l-.36-.22-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26C2.16 6.45 6.6 2.02 12.05 2.02c2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.89-9.88 9.89m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.69 1.45c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.17-3.48-8.42Z" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={ICON} aria-hidden="true">
      <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.22-6.82-5.97 6.82H1.66l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.11l11.97 15.64Z" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={ICON}
      aria-hidden="true"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${ICON} text-content-accent`}
      aria-hidden="true"
    >
      <path d="m5 13 4 4L19 7" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={ICON}
      aria-hidden="true"
    >
      <path d="M12 3v13" />
      <path d="m8 7 4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}
