'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mark } from '@/components/Wordmark';
import { useToast } from '@/components/admin/Toast';
import { api } from '@/lib/api';

/**
 * Account recovery.
 *
 * This screen did not exist. The sign-in page has always linked to
 * `/admin/forgot-password`, so a locked-out journalist — the one person who
 * cannot ask an admin to reset them from inside the CMS — reached a 404. The
 * backend has implemented the whole flow the entire time.
 *
 * Two steps against two endpoints:
 *   POST /auth/forgot-password { email }               → a 6-digit OTP, 10 min
 *   POST /auth/reset-password  { email, otp, newPassword }
 *
 * Step one deliberately gives the same answer whether or not the address is
 * registered. That is the backend's anti-enumeration behaviour and the copy
 * here must not undo it by implying the account was found.
 */

/** Mirrors the API's IsStrongPassword policy, so a rejection is never a surprise. */
const PASSWORD_RULES: { label: string; test: (value: string) => boolean }[] = [
  { label: 'At least 12 characters', test: (v) => v.length >= 12 },
  { label: 'A lowercase letter', test: (v) => /[a-z]/.test(v) },
  { label: 'An uppercase letter', test: (v) => /[A-Z]/.test(v) },
  { label: 'A number', test: (v) => /\d/.test(v) },
  { label: 'A symbol', test: (v) => /[^A-Za-z0-9]/.test(v) },
];

/** The backend throttles requests to 3 per 15 minutes; this keeps people under it. */
const RESEND_COOLDOWN_SECONDS = 60;

type Step = 'request' | 'reset';

function messageFrom(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const toast = useToast();

  const [step, setStep] = useState<Step>('request');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const unmetRules = PASSWORD_RULES.filter((rule) => !rule.test(password));
  const mismatch = confirmation.length > 0 && confirmation !== password;

  async function requestCode(resend: boolean) {
    setError('');
    setSubmitting(true);

    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setStep('reset');
      toast.info(resend ? 'New code sent' : 'Check your email', {
        description:
          'If that address belongs to an account, a 6-digit code is on its way. It expires in 10 minutes.',
      });
    } catch (err) {
      setError(
        messageFrom(err, 'Could not request a code. Please try again shortly.'),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(event: FormEvent) {
    event.preventDefault();

    // Checked here as well as on the server so a mistyped password costs a
    // keystroke rather than one of five rate-limited attempts.
    if (unmetRules.length > 0 || mismatch) {
      setError('Fix the password requirements below before continuing.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      await api.post('/auth/reset-password', {
        email: email.trim(),
        otp: otp.trim(),
        newPassword: password,
      });
      toast.success('Password changed', {
        description: 'Sign in with your new password.',
      });
      router.replace('/admin/login');
    } catch (err) {
      setError(messageFrom(err, 'Could not reset the password. Try again.'));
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
              Reset your password
            </h1>
            <p className="mt-1 text-body-sm text-content-secondary">
              {step === 'request'
                ? 'We will email you a 6-digit code.'
                : `Enter the code sent to ${email.trim()} and choose a new password.`}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface-raised p-6 shadow-md sm:p-7">
          {/* Present at all times so a failure raised after the form was read is
              still announced. */}
          <div role="alert" aria-live="assertive" className="empty:hidden">
            {error && (
              <p className="mb-5 rounded-md border border-line bg-surface-sunken px-3.5 py-2.5 text-body-sm text-content">
                {error}
              </p>
            )}
          </div>

          {step === 'request' ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void requestCode(false);
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="recover-email"
                  className="mb-1.5 block text-body-sm font-semibold text-content"
                >
                  Work email
                </label>
                <input
                  id="recover-email"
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

              <button
                type="submit"
                disabled={submitting}
                className="pressable h-11 w-full rounded-md bg-accent text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-60"
              >
                {submitting ? 'Sending…' : 'Send code'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label
                  htmlFor="recover-otp"
                  className="mb-1.5 block text-body-sm font-semibold text-content"
                >
                  6-digit code
                </label>
                <input
                  id="recover-otp"
                  name="otp"
                  type="text"
                  required
                  // `one-time-code` is what lets iOS and Android offer the code
                  // straight from the notification.
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  autoFocus
                  value={otp}
                  onChange={(e) =>
                    setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  aria-describedby="recover-otp-hint"
                  className="h-11 w-full rounded-md border border-line bg-surface-sunken px-3.5 text-head-sm font-semibold tracking-[0.35em] text-content [font-variant-numeric:tabular-nums] transition-colors duration-fast ease-out focus:border-line-accent"
                />
                <p
                  id="recover-otp-hint"
                  className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-content-muted"
                >
                  <span>Expires 10 minutes after it was sent.</span>
                  <button
                    type="button"
                    onClick={() => void requestCode(true)}
                    disabled={submitting || cooldown > 0}
                    className="pressable font-semibold text-content-accent underline underline-offset-2 disabled:pointer-events-none disabled:text-content-muted disabled:no-underline"
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                  </button>
                </p>
              </div>

              <div>
                <label
                  htmlFor="recover-password"
                  className="mb-1.5 block text-body-sm font-semibold text-content"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="recover-password"
                    name="new-password"
                    type={reveal ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-describedby="password-rules"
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

                <ul id="password-rules" className="mt-2.5 space-y-1">
                  {PASSWORD_RULES.map((rule) => {
                    const met = rule.test(password);
                    return (
                      <li
                        key={rule.label}
                        className={`flex items-center gap-2 text-meta ${
                          met ? 'text-ok' : 'text-content-muted'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-3.5 shrink-0 place-items-center rounded-full border ${
                            met ? 'border-ok bg-ok/15' : 'border-line-strong'
                          }`}
                        >
                          {met && (
                            <svg
                              viewBox="0 0 12 12"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="size-2.5"
                            >
                              <path d="m2.5 6.2 2.3 2.3L9.5 3.8" />
                            </svg>
                          )}
                        </span>
                        {rule.label}
                        {/* State conveyed by colour alone would be invisible to
                            a screen reader and to anyone who cannot separate
                            green from grey. */}
                        <span className="sr-only">{met ? ' — met' : ' — not yet met'}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div>
                <label
                  htmlFor="recover-confirm"
                  className="mb-1.5 block text-body-sm font-semibold text-content"
                >
                  Confirm new password
                </label>
                <input
                  id="recover-confirm"
                  name="confirm-password"
                  type={reveal ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  aria-invalid={mismatch}
                  aria-describedby={mismatch ? 'confirm-error' : undefined}
                  className={`h-11 w-full rounded-md border bg-surface-sunken px-3.5 text-body text-content transition-colors duration-fast ease-out ${
                    mismatch ? 'border-live' : 'border-line focus:border-line-accent'
                  }`}
                />
                {mismatch && (
                  <p id="confirm-error" className="mt-1.5 text-meta text-live">
                    The two passwords do not match.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="pressable h-11 w-full rounded-md bg-accent text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-60"
              >
                {submitting ? 'Setting password…' : 'Set new password'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setStep('request');
                  setOtp('');
                  setError('');
                }}
                disabled={submitting}
                className="pressable h-9 w-full rounded-md text-meta font-medium text-content-secondary transition-colors duration-fast ease-out hover:text-content disabled:pointer-events-none disabled:opacity-60"
              >
                Use a different email
              </button>
            </form>
          )}

          <div className="mt-5 border-t border-line pt-4 text-center">
            <Link
              href="/admin/login"
              className="text-meta font-medium text-content-accent underline underline-offset-2"
            >
              Back to sign in
            </Link>
          </div>
        </div>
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
