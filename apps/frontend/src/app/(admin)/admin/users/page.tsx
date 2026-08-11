'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import Dialog from '@/components/admin/Dialog';
import { useToast } from '@/components/admin/Toast';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { ApiResponse, User, UserRole } from '@/lib/types';

/**
 * Newsroom accounts.
 *
 * The gap that mattered most was not cosmetic: there was **no way to create a
 * user**. `POST /admin/users` exists, and onboarding a reporter meant opening a
 * database client and writing a bcrypt hash by hand.
 *
 * The rest:
 *  - the SWR request was issued above the role guard, so every editor and
 *    reporter who opened this URL fired a 403 before being told they could not
 *    be here. The guard now runs in a parent component, so the hook is never
 *    mounted for them.
 *  - search fired a request per keystroke
 *  - `ROLE_OPTIONS.find(...) ?? ROLE_OPTIONS[0]` displayed any unrecognised
 *    role as "Reporter" — the interface quietly lying about someone's
 *    privileges is worse than showing a value it does not recognise
 *  - `user.name.charAt(0)` threw on an empty name and took the page with it
 */

const ROLE_LABEL: Record<UserRole, string> = {
  REPORTER: 'Reporter',
  EDITOR: 'Editor',
  SUPER_ADMIN: 'Super Admin',
};

const ROLE_ORDER: UserRole[] = ['REPORTER', 'EDITOR', 'SUPER_ADMIN'];

/** Mirrors the API's IsStrongPassword policy so failures surface before the request. */
const PASSWORD_RULES: { test: (value: string) => boolean; label: string }[] = [
  { test: (v) => v.length >= 12, label: 'at least 12 characters' },
  { test: (v) => /[a-z]/.test(v), label: 'a lowercase letter' },
  { test: (v) => /[A-Z]/.test(v), label: 'an uppercase letter' },
  { test: (v) => /\d/.test(v), label: 'a digit' },
  { test: (v) => /[^A-Za-z0-9]/.test(v), label: 'a symbol' },
];

const FIELD =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

const LABEL =
  'mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary';

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

/** `''.charAt(0)` is empty, not an error — but the old code then called
    `.toUpperCase()` on a value it assumed was a character. */
function initial(name: string | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function generatePassword(): string {
  const alphabet =
    'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*-_=+';
  // Rejection sampling rather than patching characters in: forcing a symbol
  // into a fixed position is a pattern an attacker can rely on. At 20
  // characters a draw satisfying all five rules is overwhelmingly likely, so
  // the loop is bounded and the last candidate is never returned unchecked.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = new Uint32Array(20);
    crypto.getRandomValues(bytes);
    const candidate = Array.from(
      bytes,
      (n) => alphabet[n % alphabet.length],
    ).join('');
    if (PASSWORD_RULES.every((rule) => rule.test(candidate))) return candidate;
  }
  // Unreachable in practice; a deterministic tail beats returning something
  // that fails the policy the server will apply.
  return `Aa1!${Array.from({ length: 16 }, () => alphabet[0]).join('')}`;
}

export default function UsersAdminPage() {
  const { user, isLoading } = useAuth();

  // The guard sits above the data hook on purpose. Rendering "Access Denied"
  // after the request has already gone out is a 403 in the log and a wasted
  // round trip for every non-super-admin who lands here.
  if (isLoading) {
    return (
      <p className="p-12 text-center text-body-sm text-content-muted">
        Checking your permissions…
      </p>
    );
  }

  if (user?.role !== 'SUPER_ADMIN') {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-line bg-surface-raised p-8 text-center">
        <h1 className="text-head-sm font-bold text-content">Access denied</h1>
        <p className="mt-2 text-body-sm text-content-secondary">
          Only super admins can manage newsroom accounts. Ask one of them if you
          need an account changed.
        </p>
        <Link
          href="/admin/dashboard"
          className="pressable mt-4 inline-block text-body-sm font-semibold text-content-accent underline underline-offset-2"
        >
          Back to the dashboard
        </Link>
      </div>
    );
  }

  return <UsersManager currentUserId={user.id} />;
}

function UsersManager({ currentUserId }: { currentUserId: string }) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  // One request per pause, not one per keystroke. Typing an eight-letter name
  // used to issue eight queries, each of which could land out of order.
  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (debouncedSearch) params.set('search', debouncedSearch);

  const { data, isLoading, error, mutate } = useSWR<ApiResponse<User[]>>(
    `/admin/users?${params.toString()}`,
    fetcher,
    { keepPreviousData: true },
  );

  const users = data?.data ?? [];
  const meta = data?.meta;

  const [busyId, setBusyId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetting, setResetting] = useState(false);

  async function changeRole(target: User, role: UserRole) {
    const previous = target.role;
    setBusyId(target.id);
    try {
      await api.patch(`/admin/users/${target.id}/role`, { role });
      await mutate();
      // Reversible in one request, so it runs immediately and offers Undo
      // rather than interrupting with a confirmation.
      toast.success(`${target.name} is now ${ROLE_LABEL[role] ?? role}`, {
        description: 'They will be signed out of all devices.',
        action: {
          label: 'Undo',
          onClick: () => void changeRole(target, previous),
        },
      });
    } catch (err) {
      await mutate();
      toast.error('Could not change the role', {
        description: message(err, 'The server rejected the change.'),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function setActive(target: User, isActive: boolean) {
    setBusyId(target.id);
    try {
      await api.patch(`/admin/users/${target.id}/status`, { isActive });
      await mutate();
      toast.success(
        isActive ? `${target.name} reactivated` : `${target.name} deactivated`,
        {
          description: isActive
            ? 'They can sign in again.'
            : 'They have been signed out and cannot sign in.',
          action: {
            label: 'Undo',
            onClick: () => void setActive(target, !isActive),
          },
        },
      );
    } catch (err) {
      await mutate();
      toast.error('Could not change the account status', {
        description: message(err, 'The server rejected the change.'),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function sendReset() {
    if (!resetTarget) return;
    setResetting(true);
    try {
      await api.post('/auth/forgot-password', { email: resetTarget.email });
      toast.success('Reset code sent', {
        description: `A one-time code is on its way to ${resetTarget.email}.`,
      });
      setResetTarget(null);
    } catch (err) {
      toast.error('Could not send the reset code', {
        description: message(err, 'The server rejected the request.'),
      });
    } finally {
      setResetting(false);
    }
  }

  return (
    <>
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-head-md font-bold text-content">
            Newsroom accounts
          </h1>
          <p className="mt-1 text-body-sm text-content-secondary">
            <span data-numeric>{meta?.total ?? users.length}</span>{' '}
            {(meta?.total ?? users.length) === 1 ? 'account' : 'accounts'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="pressable h-10 shrink-0 self-start rounded-sm bg-accent px-5 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover"
        >
          Add account
        </button>
      </header>

      <div className="mb-5">
        <label htmlFor="user-search" className={LABEL}>
          Search accounts
        </label>
        <input
          id="user-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name or email"
          className={`${FIELD} sm:max-w-sm`}
        />
      </div>

      <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
        {isLoading ? (
          <p className="p-12 text-center text-body-sm text-content-muted">
            Loading accounts…
          </p>
        ) : error ? (
          <div className="p-12 text-center">
            <p className="text-body-sm text-content">Could not load accounts.</p>
            <button
              type="button"
              onClick={() => mutate()}
              className="pressable mt-3 text-body-sm font-semibold text-content-accent underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        ) : users.length === 0 ? (
          <p className="p-12 text-center text-body-sm text-content-muted">
            {debouncedSearch
              ? `No accounts match “${debouncedSearch}”.`
              : 'No accounts yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {users.map((account) => {
              const isSelf = account.id === currentUserId;
              const busy = busyId === account.id;
              const knownRole = account.role in ROLE_LABEL;
              const active = account.isActive ?? true;

              return (
                <li
                  key={account.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:gap-4"
                >
                  {/* Identity */}
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-accent text-body-sm font-bold text-content-accent"
                    >
                      {initial(account.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-semibold text-content">
                        {account.name || 'Unnamed account'}
                        {isSelf && (
                          <span className="ml-2 text-label-xs uppercase text-content-muted">
                            you
                          </span>
                        )}
                      </p>
                      <p className="truncate text-meta text-content-secondary">
                        {account.email}
                      </p>
                    </div>
                  </div>

                  {/* Status + joined */}
                  <div className="flex shrink-0 items-center gap-3">
                    <span
                      className={`inline-flex items-center gap-1.5 text-label-sm font-semibold uppercase ${
                        active ? 'text-ok' : 'text-live'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${
                          active ? 'bg-ok' : 'bg-live'
                        }`}
                      />
                      {active ? 'Active' : 'Suspended'}
                    </span>
                    {account.createdAt && (
                      <span className="text-meta text-content-muted">
                        Joined{' '}
                        <time dateTime={account.createdAt}>
                          {new Date(account.createdAt).toLocaleDateString(
                            'en-GB',
                            { day: 'numeric', month: 'short', year: 'numeric' },
                          )}
                        </time>
                      </span>
                    )}
                  </div>

                  {/* Role */}
                  <div className="shrink-0 lg:w-44">
                    <label
                      htmlFor={`user-role-${account.id}`}
                      className="sr-only"
                    >
                      Role for {account.name || account.email}
                    </label>
                    <select
                      id={`user-role-${account.id}`}
                      value={account.role}
                      disabled={isSelf || busy}
                      onChange={(event) =>
                        void changeRole(account, event.target.value as UserRole)
                      }
                      className={`${FIELD} py-1.5 text-meta disabled:opacity-60 ${
                        knownRole ? '' : 'border-warn text-warn'
                      }`}
                    >
                      {/* An unrecognised role is shown as itself. The previous
                          fallback silently rendered it as "Reporter". */}
                      {!knownRole && (
                        <option value={account.role}>
                          {account.role} (unrecognised)
                        </option>
                      )}
                      {ROLE_ORDER.map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABEL[role]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/activity?userId=${account.id}`}
                      className="pressable inline-flex h-8 items-center rounded-sm border border-line px-3 text-meta font-semibold text-content transition-colors duration-fast ease-out hover:border-line-strong hover:bg-surface-sunken"
                    >
                      Activity
                      <span className="sr-only"> for {account.name}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setResetTarget(account)}
                      className="pressable h-8 rounded-sm border border-line px-3 text-meta font-semibold text-content transition-colors duration-fast ease-out hover:border-line-strong hover:bg-surface-sunken"
                    >
                      Reset password
                      <span className="sr-only"> for {account.name}</span>
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void setActive(account, !active)}
                        className={`pressable h-8 rounded-sm border px-3 text-meta font-semibold transition-colors duration-fast ease-out disabled:opacity-50 ${
                          active
                            ? 'border-line text-live hover:border-live hover:bg-live hover:text-live-contrast'
                            : 'border-line text-ok hover:bg-surface-sunken'
                        }`}
                      >
                        {busy ? '…' : active ? 'Deactivate' : 'Reactivate'}
                        <span className="sr-only"> {account.name}</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {meta && meta.totalPages > 1 && (
        <nav
          aria-label="Account pages"
          className="mt-5 flex items-center justify-center gap-3"
        >
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
            className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-meta text-content-secondary" data-numeric>
            Page {page} of {meta.totalPages}
          </span>
          <button
            type="button"
            onClick={() =>
              setPage((current) => Math.min(meta.totalPages, current + 1))
            }
            disabled={page >= meta.totalPages}
            className="pressable h-9 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-40"
          >
            Next
          </button>
        </nav>
      )}

      <CreateAccountDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          void mutate();
        }}
      />

      {/* Not destructive, but it does invalidate whatever they are using now,
          and it sends mail — worth one deliberate confirmation. */}
      <Dialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Send a password reset code?"
        description={`A one-time code will be emailed to ${resetTarget?.email ?? ''}. Only they can complete the reset — you will not see the new password.`}
        confirmLabel="Send code"
        busy={resetting}
        onConfirm={sendReset}
      />
    </>
  );
}

/**
 * Account creation.
 *
 * The password is set here rather than emailed as an invite link because the
 * API has no invite flow — `POST /admin/users` takes a password outright. The
 * generator and the "Reset password" action together keep the admin from ever
 * needing to invent one.
 */
function CreateAccountDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('REPORTER');
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [creating, setCreating] = useState(false);

  const unmetRules = PASSWORD_RULES.filter((rule) => !rule.test(password));
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const valid = name.trim().length > 0 && emailValid && unmetRules.length === 0;

  function reset() {
    setName('');
    setEmail('');
    setRole('REPORTER');
    setPassword('');
    setRevealed(false);
    setSubmitted(false);
  }

  async function submit() {
    setSubmitted(true);
    if (!valid) return;

    setCreating(true);
    try {
      await api.post('/admin/users', {
        name: name.trim(),
        email: email.trim(),
        role,
        password,
      });
      toast.success(`${name.trim()} can now sign in`, {
        description: 'Share the password with them over a private channel.',
      });
      reset();
      onCreated();
    } catch (err) {
      toast.error('Could not create the account', {
        description: message(
          err,
          'The server rejected it — the email may already be in use.',
        ),
      });
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Add a newsroom account"
      description="The account is active immediately."
      confirmLabel="Create account"
      busy={creating}
      onConfirm={submit}
    >
      {/* The dialog panel does not scroll and the page behind it is locked, so
          five stacked fields need their own scroll region on a short screen. */}
      <div className="-mx-1 max-h-[55vh] space-y-4 overflow-y-auto px-1 py-1">
        <div>
          <label htmlFor="new-user-name" className={LABEL}>
            Full name
          </label>
          <input
            id="new-user-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            className={FIELD}
            aria-invalid={submitted && name.trim().length === 0}
          />
          {submitted && name.trim().length === 0 && (
            <p className="mt-1 text-meta text-live">A name is required.</p>
          )}
        </div>

        <div>
          <label htmlFor="new-user-email" className={LABEL}>
            Email
          </label>
          <input
            id="new-user-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
            className={FIELD}
            aria-invalid={submitted && !emailValid}
          />
          {submitted && !emailValid && (
            <p className="mt-1 text-meta text-live">
              Enter a valid email address — it is how they sign in.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="new-user-role" className={LABEL}>
            Role
          </label>
          <select
            id="new-user-role"
            value={role}
            onChange={(event) => setRole(event.target.value as UserRole)}
            className={FIELD}
          >
            {ROLE_ORDER.map((option) => (
              <option key={option} value={option}>
                {ROLE_LABEL[option]}
              </option>
            ))}
          </select>
          <p className="mt-1 text-meta text-content-muted">
            {role === 'REPORTER'
              ? 'Writes and edits their own drafts.'
              : role === 'EDITOR'
                ? 'Publishes, edits anyone’s work and sends push notifications.'
                : 'Full access, including managing these accounts.'}
          </p>
        </div>

        <div>
          <label htmlFor="new-user-password" className={LABEL}>
            Temporary password
          </label>
          <div className="flex gap-2">
            <input
              id="new-user-password"
              type={revealed ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              // bcrypt hashes the first 72 bytes only, so the API rejects
              // anything longer — without this the form would say "meets the
              // password policy" about a value the server refuses.
              maxLength={72}
              className={`${FIELD} font-mono`}
              aria-describedby="new-user-password-help"
              aria-invalid={submitted && unmetRules.length > 0}
            />
            <button
              type="button"
              onClick={() => setRevealed((current) => !current)}
              className="pressable h-auto shrink-0 rounded-sm border border-line px-3 text-meta font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
            >
              {revealed ? 'Hide' : 'Show'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPassword(generatePassword());
                setRevealed(true);
              }}
              className="pressable h-auto shrink-0 rounded-sm border border-line px-3 text-meta font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
            >
              Generate
            </button>
          </div>
          <p id="new-user-password-help" className="mt-1 text-meta">
            {password.length === 0 ? (
              <span className="text-content-muted">
                Needs 12+ characters with upper and lower case, a digit and a
                symbol.
              </span>
            ) : unmetRules.length > 0 ? (
              <span className="text-warn">
                Still needs {unmetRules.map((rule) => rule.label).join(', ')}.
              </span>
            ) : (
              <span className="text-ok">Meets the password policy.</span>
            )}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
