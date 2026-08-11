'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Mark } from '@/components/Wordmark';
import { useAuth } from '@/lib/auth-context';

/**
 * CMS sign-in.
 *
 * The only screen in the old admin whose labels were already wired correctly,
 * so the markup is kept and the rest is rebuilt: hardcoded hexes replaced with
 * tokens, `autoComplete` added so password managers can actually fill it, a
 * reveal toggle (a mistyped password behind dots is the single commonest reason
 * a journalist believes they are locked out), and a live region so the failure
 * is announced rather than only drawn.
 *
 * The `next` parameter the middleware appends is honoured by `login()` in the
 * auth context, which validates it against open redirects before navigating.
 */
export default function AdminLoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [wasRedirected, setWasRedirected] = useState(false);

  // Read on the client rather than through `useSearchParams`, which would push
  // this route into a Suspense boundary at build time.
  useEffect(() => {
    setWasRedirected(new URLSearchParams(window.location.search).has('next'));
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await login(email.trim(), password);
      // Deliberately no `setSubmitting(false)` on success: `login` navigates,
      // and re-enabling the button first invites a second submission against a
      // page that is already leaving.
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not sign in. Check your connection and try again.',
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-surface px-4 py-10">
      <div className="w-full max-w-[26rem]">
        <div className="mb-7 flex flex-col items-center gap-3 text-center">
          <Mark className="size-11" />
          <div>
            <h1 className="text-head-sm font-extrabold tracking-[-0.02em] text-content">
              Dekhun TV
            </h1>
            <p className="mt-0.5 text-label-sm font-bold uppercase text-content-muted">
              Newsroom CMS
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface-raised p-6 shadow-md sm:p-7">
          {wasRedirected && (
            <p className="mb-5 rounded-md border border-line bg-surface-sunken px-3.5 py-2.5 text-meta text-content-secondary">
              Your session ended. Sign in and you will be returned to the page
              you were on.
            </p>
          )}

          {/* Always present, so a screen reader announces an error that appears
              after the form has already been read. Rendering the region only
              when there is an error means the announcement is missed. */}
          <div role="alert" aria-live="assertive" className="empty:hidden">
            {error && (
              <p className="mb-5 flex items-start gap-2 rounded-md border border-line bg-surface-sunken px-3.5 py-2.5 text-body-sm text-content">
                <svg
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="mt-0.5 size-4 shrink-0 text-live"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM9 6a1 1 0 1 1 2 0v4a1 1 0 1 1-2 0V6Zm1 9a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z"
                    clipRule="evenodd"
                  />
                </svg>
                {error}
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-body-sm font-semibold text-content"
              >
                Email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@dekhuntv.com"
                className="h-11 w-full rounded-md border border-line bg-surface-sunken px-3.5 text-body text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-body-sm font-semibold text-content"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={reveal ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-md border border-line bg-surface-sunken pl-3.5 pr-12 text-body text-content transition-colors duration-fast ease-out focus:border-line-accent"
                />
                <button
                  type="button"
                  onClick={() => setReveal((value) => !value)}
                  aria-pressed={reveal}
                  aria-label={reveal ? 'Hide password' : 'Show password'}
                  className="pressable absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-content-muted transition-colors duration-fast ease-out hover:text-content"
                >
                  <EyeIcon off={reveal} />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="pressable h-11 w-full rounded-md bg-accent text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-60"
            >
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-5 border-t border-line pt-4 text-center">
            <Link
              href="/admin/forgot-password"
              className="text-meta font-medium text-content-accent underline underline-offset-2"
            >
              Forgot your password?
            </Link>
          </div>
        </div>

        <p className="mt-5 text-center text-meta text-content-muted">
          Internal tool. Access is logged.
        </p>
      </div>
    </div>
  );
}

/** Open eye / struck-through eye, drawn on one grid so they read as one pair. */
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-[18px]"
      aria-hidden="true"
    >
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
      {off && <path d="m4 20 16-16" />}
    </svg>
  );
}
