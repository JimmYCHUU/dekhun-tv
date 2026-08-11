'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

/**
 * Toasts for the CMS.
 *
 * Replaces 19 `window.alert` / `window.confirm` calls. Those were not merely
 * ugly: `alert` blocks the main thread, cannot be styled, cannot carry an
 * action, and — because every success was silent while every failure was a
 * browser dialog — an editor's most common outcome produced no feedback at all.
 *
 * Design notes that matter more than they look:
 *
 *  - **Undo, not confirm.** A confirmation dialog interrupts every delete to
 *    guard against the rare mistake. A toast with Undo lets the common case run
 *    uninterrupted and still recovers the rare one. Destructive actions that
 *    can be deferred should use `promise`/`undo` rather than a modal.
 *  - **Timers pause when the tab is hidden.** Otherwise a toast raised just
 *    before the editor switches tabs is gone when they return, and they never
 *    learn whether their save worked.
 *  - **Transitions, not keyframes.** Toasts are added and removed rapidly;
 *    keyframes restart from zero on interruption whereas transitions retarget.
 */

export type ToastVariant = 'success' | 'error' | 'info';

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: number;
  message: string;
  description?: string;
  variant: ToastVariant;
  action?: ToastAction;
  duration: number;
}

interface ToastInput {
  description?: string;
  action?: ToastAction;
  /** 0 keeps it until dismissed — use for anything the editor must act on. */
  duration?: number;
}

interface ToastApi {
  success: (message: string, opts?: ToastInput) => number;
  error: (message: string, opts?: ToastInput) => number;
  info: (message: string, opts?: ToastInput) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Errors persist: they usually require the editor to do something. */
const DEFAULT_DURATION: Record<ToastVariant, number> = {
  success: 4000,
  info: 5000,
  error: 0,
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (variant: ToastVariant, message: string, opts?: ToastInput) => {
      const id = nextId.current++;
      setToasts((current) => [
        // Newest first, and capped: a burst of failures (a bulk action against
        // a dead backend) must not bury the interface.
        {
          id,
          message,
          description: opts?.description,
          variant,
          action: opts?.action,
          duration: opts?.duration ?? DEFAULT_DURATION[variant],
        },
        ...current.slice(0, 3),
      ]);
      return id;
    },
    [],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (message, opts) => push('success', message, opts),
      error: (message, opts) => push('error', message, opts),
      info: (message, opts) => push('info', message, opts),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within <ToastProvider>');
  }
  return context;
}

function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(
    <div
      // `role="region"` + aria-live so a screen reader announces outcomes
      // without the toast stealing focus — an editor mid-sentence must not be
      // yanked out of the body field because a save succeeded.
      role="region"
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-0 right-0 z-[60] flex w-full max-w-sm flex-col gap-2 p-4"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>,
    document.body,
  );
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: Toast;
  onDismiss: (id: number) => void;
}) {
  const [visible, setVisible] = useState(false);
  const remaining = useRef(toast.duration);
  const startedAt = useRef(Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Enter on the next frame rather than on mount, so the browser has a chance
  // to paint the "from" state — set both in the same frame and there is no
  // transition to run.
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const close = useCallback(() => {
    setVisible(false);
    // Let the exit transition finish before unmounting. Exit is deliberately
    // quicker than enter: the system responding should feel immediate.
    setTimeout(() => onDismiss(toast.id), 160);
  }, [onDismiss, toast.id]);

  useEffect(() => {
    if (!toast.duration) return;

    const run = () => {
      startedAt.current = Date.now();
      timer.current = setTimeout(close, remaining.current);
    };

    const pause = () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      remaining.current -= Date.now() - startedAt.current;
    };

    // A toast raised just before the editor switches tabs would otherwise be
    // gone when they come back, and they would never see the outcome.
    const onVisibility = () =>
      document.visibilityState === 'hidden' ? pause() : run();

    run();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      pause();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [toast.duration, close]);

  const accent =
    toast.variant === 'success'
      ? 'text-ok'
      : toast.variant === 'error'
        ? 'text-live'
        : 'text-content-accent';

  return (
    <div
      // Errors are assertive because the editor's next action depends on them;
      // successes are polite so they do not interrupt.
      role={toast.variant === 'error' ? 'alert' : 'status'}
      aria-live={toast.variant === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => {
        if (timer.current) clearTimeout(timer.current);
      }}
      className={`
        pointer-events-auto flex items-start gap-3 rounded-md border border-line
        bg-surface-raised p-3.5 shadow-lg
        transition-[transform,opacity] duration-menu ease-out
        motion-reduce:transition-opacity
        ${visible ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'}
      `}
    >
      <span className={`mt-0.5 shrink-0 ${accent}`} aria-hidden="true">
        {toast.variant === 'success' ? (
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.7-9.3a1 1 0 0 0-1.4-1.4L9 10.6 7.7 9.3a1 1 0 0 0-1.4 1.4l2 2a1 1 0 0 0 1.4 0l4-4Z"
              clipRule="evenodd"
            />
          </svg>
        ) : toast.variant === 'error' ? (
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM9 6a1 1 0 1 1 2 0v4a1 1 0 1 1-2 0V6Zm1 9a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z"
              clipRule="evenodd"
            />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm1-11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm-2 3a1 1 0 0 1 2 0v4a1 1 0 1 1-2 0v-4Z"
              clipRule="evenodd"
            />
          </svg>
        )}
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold text-content">{toast.message}</p>
        {toast.description && (
          <p className="mt-0.5 text-meta text-content-secondary">
            {toast.description}
          </p>
        )}
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              close();
            }}
            className="pressable mt-2 text-meta font-semibold text-content-accent underline underline-offset-2"
          >
            {toast.action.label}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={close}
        aria-label="Dismiss notification"
        className="pressable -m-1 shrink-0 rounded-xs p-1 text-content-muted transition-colors duration-fast ease-out hover:text-content"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="size-3.5">
          <path d="M6.3 5A1 1 0 0 0 5 6.3L8.6 10 5 13.7A1 1 0 0 0 6.3 15L10 11.4l3.7 3.6a1 1 0 0 0 1.3-1.3L11.4 10 15 6.3A1 1 0 0 0 13.7 5L10 8.6 6.3 5Z" />
        </svg>
      </button>
    </div>
  );
}
