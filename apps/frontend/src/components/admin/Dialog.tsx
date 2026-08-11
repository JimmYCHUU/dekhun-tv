'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Modal dialog for the CMS.
 *
 * Replaces `window.confirm`, which cannot be styled, blocks the main thread,
 * and gives an editor no context about what they are about to destroy — the
 * previous confirmations said things like "Are you sure?" with no indication of
 * which article.
 *
 * Use this only for actions that CANNOT be undone or deferred. Anything
 * recoverable should run immediately and offer Undo in a toast instead; a
 * confirmation on every delete trains people to dismiss confirmations.
 *
 * The focus contract, none of which the old admin had:
 *  - focus moves into the dialog on open, onto the least destructive control
 *  - Tab is trapped inside while it is open
 *  - Escape closes
 *  - focus returns to the element that opened it
 *  - the page behind is inert to pointer and scroll
 */
export default function Dialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  destructive = false,
  busy = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  destructive?: boolean;
  busy?: boolean;
  children?: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;

    returnFocusTo.current = document.activeElement as HTMLElement | null;
    // Focus the SAFE control, not the destructive one: a stray Enter should
    // cancel, never confirm.
    cancelRef.current?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables || focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      // Returning focus is what makes a dialog feel like it belongs to the
      // control that opened it rather than to the page.
      returnFocusTo.current?.focus();
    };
  }, [open, onClose]);

  const handleConfirm = useCallback(async () => {
    await onConfirm();
  }, [onConfirm]);

  if (!mounted || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4">
      {/* Scrim uses the fixed neutral ramp rather than a semantic surface
          token: `surface-inverse` flips to near-white in dark mode, which
          would put a white sheet over a dark page. */}
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-[rgb(var(--n-950)/0.55)] backdrop-blur-[2px] motion-safe:animate-[rise_160ms_var(--ease-out)]"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        // Modals scale from centre — unlike a popover, they are not anchored to
        // a trigger, so a directional origin would be arbitrary.
        className="relative w-full max-w-md rounded-lg border border-line bg-surface-raised p-6 shadow-xl motion-safe:animate-rise"
      >
        <h2 id={titleId} className="text-head-sm font-bold text-content">
          {title}
        </h2>

        {description && (
          <p
            id={descriptionId}
            className="mt-2 text-body-sm text-content-secondary"
          >
            {description}
          </p>
        )}

        {children && <div className="mt-4">{children}</div>}

        <div className="mt-6 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            disabled={busy}
            className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-50"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className={`pressable h-9 rounded-sm px-4 text-body-sm font-semibold transition-colors duration-fast ease-out disabled:opacity-60 ${
              destructive
                ? 'bg-live text-live-contrast hover:brightness-110'
                : 'bg-accent text-accent-contrast hover:bg-accent-hover'
            }`}
          >
            {busy ? '…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
