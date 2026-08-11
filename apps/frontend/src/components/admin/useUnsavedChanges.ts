'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Guards a half-written article against being thrown away.
 *
 * The editor previously had no protection at all. Unsaved work was destroyed,
 * silently and with no prompt, by: a sidebar link, the Cancel button (a bare
 * `router.back()`), signing out, and the hard `window.location.href` redirect
 * that fires when a token refresh fails. For a journalist mid-story that is the
 * worst bug in the CMS — worse than anything cosmetic, because the work is
 * simply gone.
 *
 * Three layers, because no single one covers every exit:
 *
 *  1. `beforeunload` — catches tab close, reload and typing a new URL. The
 *     browser shows its own generic prompt; the message cannot be customised.
 *  2. Anchor interception — catches in-app navigation. The App Router gives no
 *     public navigation-blocking API, so clicks on links are intercepted during
 *     the capture phase and handed to the caller's confirm flow.
 *  3. A local draft snapshot — the backstop. If an exit does slip through, or
 *     the browser crashes, the work is still recoverable on return.
 */

interface Options {
  /** Whether there is anything worth protecting right now. */
  dirty: boolean;
  /**
   * Asks the editor whether to discard. Resolve true to allow navigation.
   * Wire this to a Dialog rather than window.confirm.
   */
  confirm: () => Promise<boolean>;
}

export function useUnsavedChanges({ dirty, confirm }: Options) {
  // Read through a ref inside listeners so they are registered once rather
  // than re-bound on every keystroke.
  const dirtyRef = useRef(dirty);
  const confirmRef = useRef(confirm);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    confirmRef.current = confirm;
  }, [confirm]);

  // Layer 1 — leaving the document entirely.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      // Required by older browsers; the string itself is ignored everywhere now.
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Layer 2 — in-app navigation.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!dirtyRef.current) return;

      // Respect the browser's own affordances: a modified click is the
      // editor deliberately opening elsewhere, and it does not lose this page.
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const anchor = (event.target as HTMLElement).closest('a');
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || anchor.target === '_blank') return;

      // Same-page links are not an exit.
      const destination = new URL(anchor.href, window.location.href);
      if (
        destination.origin === window.location.origin &&
        destination.pathname === window.location.pathname
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      void confirmRef.current().then((discard) => {
        if (!discard) return;
        // The guard has been satisfied, so let this navigation through.
        dirtyRef.current = false;
        window.location.href = anchor.href;
      });
    };

    // Capture phase: Next's Link handles clicks on bubble, so a bubble-phase
    // listener would run after the navigation had already started.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
}

/**
 * Layer 3 — a local snapshot of in-progress work.
 *
 * Deliberately separate from server autosave: this survives a crash, an expired
 * session and a closed laptop, none of which a server draft helps with if the
 * request never left the browser. Keyed per article so two open stories cannot
 * overwrite each other.
 */
export function useLocalDraft<T>(key: string, value: T, enabled: boolean) {
  const [recovered, setRecovered] = useState<T | null>(null);
  const storageKey = `dekhun_draft:${key}`;

  // Offer whatever was left behind last time, once, on mount.
  useEffect(() => {
    if (!enabled) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setRecovered(JSON.parse(raw) as T);
    } catch {
      // Corrupt or unavailable storage must never block the editor loading.
    }
  }, [storageKey, enabled]);

  // Throttled: writing on every keystroke would serialise the whole document
  // into localStorage dozens of times a second.
  useEffect(() => {
    if (!enabled) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(value));
      } catch {
        // Quota exceeded or private mode — the other two layers still apply.
      }
    }, 1200);
    return () => clearTimeout(id);
  }, [storageKey, value, enabled]);

  const clear = useCallback(() => {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* nothing to do */
    }
    setRecovered(null);
  }, [storageKey]);

  const discardRecovered = useCallback(() => setRecovered(null), []);

  return { recovered, clear, discardRecovered };
}
