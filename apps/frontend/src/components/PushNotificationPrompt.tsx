'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

/**
 * Breaking-news push opt-in.
 *
 * Every string was previously hardcoded Bengali — inside a component rendered
 * on the English site — while a complete `push` namespace already existed in
 * both message files.
 *
 * Three other things this fixes:
 *
 *  - **A failed subscribe was recorded as a success.** The old code wrote
 *    `dekhun_push_subscribed` as soon as it had an FCM token, without checking
 *    the response from `/push/subscribe`. A 500 from the backend therefore
 *    silenced the prompt forever for that reader, and they never received a
 *    single notification.
 *  - **Errors were invisible.** A `finally` block hid the prompt regardless of
 *    outcome, so a denied permission and a successful subscribe looked
 *    identical.
 *  - **It vanished.** There was no exit — the element unmounted mid-frame. It
 *    now leaves the way it arrived.
 *
 * The dynamic `firebase` import is preserved: the SDK is heavy and must not be
 * in the initial bundle of a news site.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

const STORAGE_DISMISSED = 'dekhun_push_dismissed';
const STORAGE_SUBSCRIBED = 'dekhun_push_subscribed';
const STORAGE_TOKEN = 'dekhun_fcm_token';

/** Long enough that the prompt follows a decision to stay, not an arrival. */
const PROMPT_DELAY_MS = 10_000;

/**
 * Mirrors `--dur-panel`. The node has to stay mounted for the exit transition
 * to run, so the unmount is scheduled in JS and the two must not drift.
 */
const EXIT_MS = 280;

type Status = 'idle' | 'working' | 'blocked' | 'failed' | 'done';

function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator
  );
}

/**
 * The permission → token → backend handshake, in one place.
 *
 * Shared by the prompt and by the footer's subscribe button so there is exactly
 * one copy of the flow; the footer's button previously had no handler at all.
 */
function usePushSubscription() {
  const [status, setStatus] = useState<Status>('idle');

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!pushSupported()) {
      setStatus('blocked');
      return false;
    }

    setStatus('working');

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus('blocked');
        return false;
      }

      const { requestFcmToken } = await import('@/lib/firebase');
      const token = await requestFcmToken();
      if (!token) {
        setStatus('failed');
        return false;
      }

      const res = await fetch(`${API_BASE}/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fcmToken: token, deviceType: 'WEB' }),
      });

      // Only record the subscription once the backend has actually accepted
      // it. Writing this on a failed POST is what left readers permanently
      // opted in locally and unknown to the notification service.
      if (!res.ok) {
        setStatus('failed');
        return false;
      }

      localStorage.setItem(STORAGE_SUBSCRIBED, 'true');
      localStorage.setItem(STORAGE_TOKEN, token);
      setStatus('done');
      return true;
    } catch (err) {
      console.error('[push] subscription failed', err);
      setStatus('failed');
      return false;
    }
  }, []);

  return { status, subscribe };
}

export default function PushNotificationPrompt() {
  const t = useTranslations('push');
  const { status, subscribe } = usePushSubscription();

  // Two flags rather than one: `mounted` keeps the node in the DOM, `shown`
  // drives the transition. Collapsing them would remove the element before it
  // could animate out.
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const exitTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!pushSupported()) return;

    if (
      localStorage.getItem(STORAGE_DISMISSED) ||
      localStorage.getItem(STORAGE_SUBSCRIBED)
    ) {
      return;
    }

    // Permission already granted on this origin: refresh the token silently
    // rather than asking a reader something they have already answered.
    if (Notification.permission === 'granted') {
      void subscribe();
      return;
    }

    if (Notification.permission === 'denied') return;

    const timer = window.setTimeout(() => setMounted(true), PROMPT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [subscribe]);

  useEffect(() => {
    if (!mounted) return;

    returnFocusTo.current = document.activeElement as HTMLElement | null;

    // Entrance on the next frame so the browser paints the "before" state and
    // the transition actually runs.
    const frame = requestAnimationFrame(() => setShown(true));

    // Focus is taken ONLY when nothing else holds it. This prompt appears ten
    // seconds in, unasked — pulling focus out of a headline the reader is
    // tabbing through, or out of the search field, would be hostile. When
    // focus is idle on the body, moving it here is what makes the prompt
    // reachable for a keyboard user at all.
    if (document.activeElement === document.body || !document.activeElement) {
      dialogRef.current?.focus();
    }

    return () => cancelAnimationFrame(frame);
  }, [mounted]);

  const close = useCallback((remember: boolean) => {
    if (remember) localStorage.setItem(STORAGE_DISMISSED, 'true');

    // Only worth restoring if the prompt is what currently holds focus. This
    // dialog appears unasked and usually never takes focus at all, so blindly
    // returning it would yank the reader out of whatever they moved to during
    // the ten seconds the prompt was on screen.
    const restore = dialogRef.current?.contains(document.activeElement ?? null);

    setShown(false);
    exitTimer.current = window.setTimeout(() => {
      setMounted(false);
      if (restore) returnFocusTo.current?.focus?.();
    }, EXIT_MS);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      // This is not a modal, so it does not own Escape for the whole document.
      // The drawer and the search field both close on Escape too, and treating
      // those keystrokes as an answer here would write "never ask again" from a
      // keypress aimed at something else. Only a reader who is actually in the
      // prompt — or who has focus nowhere at all — is answering it.
      const active = document.activeElement;
      const addressed =
        !active || active === document.body || dialogRef.current?.contains(active);
      if (!addressed) return;

      // Escape here means "not now", the same as the secondary button.
      close(true);
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mounted, close]);

  useEffect(
    () => () => {
      if (exitTimer.current) window.clearTimeout(exitTimer.current);
    },
    [],
  );

  if (!mounted) return null;

  const message =
    status === 'blocked' ? t('blocked') : status === 'failed' ? t('failed') : '';

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[23rem]">
      <div
        ref={dialogRef}
        role="dialog"
        /*
          Deliberately NOT a modal. `aria-modal="true"` tells assistive tech to
          hide the rest of the document — for an unsolicited corner prompt that
          would silently take an entire news page away from a screen-reader user
          who never asked for this. The page behind stays live and reachable;
          Escape and both buttons dismiss.
        */
        aria-modal="false"
        aria-labelledby="push-prompt-title"
        aria-describedby="push-prompt-description"
        tabIndex={-1}
        className={`
          pointer-events-auto origin-bottom rounded-lg border border-line
          bg-surface-raised p-5 shadow-xl
          transition-[opacity,transform] duration-panel ease-out
          ${shown ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-3 scale-[0.97] opacity-0'}
        `}
      >
        <div className="flex items-start gap-3.5">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-accent text-content-accent"
            aria-hidden="true"
          >
            <BellIcon className="size-5" />
          </span>

          <div className="min-w-0">
            <h2
              id="push-prompt-title"
              className="text-head-xs font-bn-display font-bold text-content text-balance"
            >
              {t('title')}
            </h2>
            <p
              id="push-prompt-description"
              className="mt-1.5 text-body-sm text-content-secondary text-pretty"
            >
              {t('description')}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const subscribed = await subscribe();
              // On failure the prompt stays open carrying the reason — the old
              // one closed either way, so a denial looked like a success.
              if (subscribed) close(false);
            }}
            disabled={status === 'working'}
            className="
              pressable flex-1 rounded-sm bg-accent px-4 py-2.5
              text-body-sm font-semibold text-accent-contrast
              transition-colors duration-fast ease-out
              hover:bg-accent-hover disabled:opacity-60
            "
          >
            {status === 'working' ? t('loading') : t('accept')}
          </button>

          <button
            type="button"
            onClick={() => close(true)}
            className="
              pressable rounded-sm px-4 py-2.5
              text-body-sm font-medium text-content-secondary
              transition-colors duration-fast ease-out hover:text-content
            "
          >
            {t('later')}
          </button>
        </div>

        {/* Always rendered so the live region exists before it has anything to
            announce; a region inserted together with its text is often missed. */}
        <p
          role="status"
          aria-live="polite"
          className={`text-body-sm text-content-muted ${message ? 'mt-3' : ''}`}
        >
          {message}
        </p>
      </div>
    </div>
  );
}

/**
 * The footer's opt-in control.
 *
 * Lives in this module rather than its own file so the subscribe flow is not
 * duplicated. The footer button previously rendered with no `onClick` at all —
 * a control that looked live and did nothing.
 */
export function PushSubscribeButton({ className = '' }: { className?: string }) {
  const t = useTranslations('push');
  const tFooter = useTranslations('footer');
  const { status, subscribe } = usePushSubscription();

  // Read after mount: localStorage does not exist during the server render, and
  // reading it during the first client render would break hydration.
  const [alreadyOn, setAlreadyOn] = useState(false);
  useEffect(() => {
    setAlreadyOn(localStorage.getItem(STORAGE_SUBSCRIBED) === 'true');
  }, []);

  const subscribed = alreadyOn || status === 'done';
  const message =
    status === 'blocked' ? t('blocked') : status === 'failed' ? t('failed') : '';

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => void subscribe()}
        disabled={subscribed || status === 'working'}
        className="
          pressable inline-flex items-center gap-2 rounded-sm bg-accent px-5 py-2.5
          text-body-sm font-semibold text-accent-contrast
          transition-colors duration-fast ease-out
          hover:bg-accent-hover disabled:opacity-60
        "
      >
        <BellIcon className="size-4" />
        {subscribed
          ? t('subscribed')
          : status === 'working'
            ? t('loading')
            : tFooter('subscribe')}
      </button>

      <p
        role="status"
        aria-live="polite"
        className={`text-body-sm ${message ? 'mt-2' : ''}`}
      >
        {message}
      </p>
    </div>
  );
}

/** An emoji bell (🔔) renders as a different glyph on every platform and cannot
    inherit the theme; the mark is drawn instead. */
function BellIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 2.25a6.25 6.25 0 0 0-6.25 6.25v3.36c0 .5-.15.99-.42 1.4l-1.4 2.09a.9.9 0 0 0 .75 1.4h14.64a.9.9 0 0 0 .75-1.4l-1.4-2.09a2.5 2.5 0 0 1-.42-1.4V8.5A6.25 6.25 0 0 0 12 2.25Z" />
      <path d="M9.4 18.75a2.6 2.6 0 0 0 5.2 0H9.4Z" />
    </svg>
  );
}
