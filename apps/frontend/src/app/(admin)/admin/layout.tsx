'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Mark } from '@/components/Wordmark';
import Dialog from '@/components/admin/Dialog';
import { ToastProvider, useToast } from '@/components/admin/Toast';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import type { User, UserRole } from '@/lib/types';

/**
 * The CMS shell.
 *
 * What this replaces: a `fixed inset-y-0 w-64` sidebar with `ml-64` on the
 * content and not a single breakpoint in the file. Below roughly 900px the
 * sidebar sat on top of the page and the CMS could not be used at all —
 * which is a functional failure, not a cosmetic one, because reporters file
 * from phones. The shell is now a two-column grid at `lg` and a top bar plus
 * drawer below it.
 *
 * The other fix is not visible. The old shell rendered `children` unwrapped
 * whenever `!isAuthenticated`, so every admin page mounted, ran its effects and
 * fired tokenless API calls in the gap before the redirect landed. Nothing but
 * a loading state renders until there is a session.
 */

/* ══ Role hierarchy ══════════════════════════════════════════════════════ */

/**
 * Visibility is RANKED, not matched. The old filter compared
 * `item.role === user.role`, which has no hierarchy: an item marked EDITOR
 * vanished for SUPER_ADMIN — the one account that must reach everything.
 *
 * This is chrome. It hides links a user cannot use; it protects nothing. The
 * API's JwtAuthGuard + RolesGuard remain the only authority, and a REPORTER who
 * types /admin/users still gets a 403 from the server.
 */
const ROLE_RANK: Record<UserRole, number> = {
  REPORTER: 0,
  EDITOR: 1,
  SUPER_ADMIN: 2,
};

function canSee(role: UserRole | undefined, minimum: UserRole): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

/* ══ Icons ═══════════════════════════════════════════════════════════════ */

/**
 * One stroke weight, one join style, one grid. The previous set mixed weights
 * and box sizes, which is what makes an icon row read as clip art.
 *
 * Declared above the nav table rather than below it: `NAV_GROUPS` holds direct
 * references to these, and a `const` read before its initialiser throws at
 * module evaluation.
 */
function icon(path: ReactNode) {
  return function Icon({ className = 'size-[18px]' }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
        focusable="false"
      >
        {path}
      </svg>
    );
  };
}

const IconDashboard = icon(
  <>
    <rect x="3" y="3" width="7.5" height="8" rx="1.5" />
    <rect x="13.5" y="3" width="7.5" height="5" rx="1.5" />
    <rect x="13.5" y="10.5" width="7.5" height="10.5" rx="1.5" />
    <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
  </>,
);

const IconArticles = icon(
  <>
    <path d="M5 3.5h9.5L19 8v12.5H5z" />
    <path d="M14 3.5V8h5M8.5 12.5h7M8.5 16h4.5" />
  </>,
);

const IconMedia = icon(
  <>
    <rect x="3" y="4.5" width="18" height="15" rx="2" />
    <circle cx="8.5" cy="10" r="1.6" />
    <path d="m3.5 17 4.7-4.4a1.6 1.6 0 0 1 2.2 0L16 18m-1-2.6 1.6-1.5a1.6 1.6 0 0 1 2.2 0l1.7 1.6" />
  </>,
);

const IconCategories = icon(
  <path d="M3 6.5A2 2 0 0 1 5 4.5h3.4l1.8 2.2H19a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />,
);

const IconTags = icon(
  <>
    <path d="M4 5.5h6.6c.5 0 1 .2 1.4.6l7 7a2 2 0 0 1 0 2.8l-4 4a2 2 0 0 1-2.8 0l-7-7a2 2 0 0 1-.6-1.4V5.5Z" />
    <circle cx="8" cy="9.5" r="1.1" />
  </>,
);

const IconBell = icon(
  <>
    <path d="M18 9a6 6 0 1 0-12 0c0 4.2-1.5 5.7-1.5 5.7h15S18 13.2 18 9Z" />
    <path d="M10.3 18.5a2 2 0 0 0 3.4 0" />
  </>,
);

const IconActivity = icon(<path d="M3 12h4l2.5-6 4.5 12 2.5-6h4.5" />);

const IconUsers = icon(
  <>
    <circle cx="9.5" cy="8" r="3.5" />
    <path d="M3 20a6.5 6.5 0 0 1 13 0M16.5 5.2a3.5 3.5 0 0 1 0 5.6M18 14.4A6.5 6.5 0 0 1 21 20" />
  </>,
);

const IconSignOut = icon(
  <>
    <path d="M14 4.5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h7" />
    <path d="m17 8.5 3.5 3.5L17 15.5M20 12H9.5" />
  </>,
);

const IconExternal = icon(
  <>
    <path d="M13.5 4.5H19.5v6M19.5 4.5 11 13" />
    <path d="M18 14.5v4a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  </>,
);

const IconBroadcast = icon(
  <>
    <circle cx="12" cy="12" r="2" />
    <path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M5.8 5.8a9 9 0 0 0 0 12.4M18.2 5.8a9 9 0 0 1 0 12.4" />
  </>,
);

const IconPlus = icon(<path d="M12 5.5v13M5.5 12h13" />);

const IconMenu = icon(<path d="M4 7h16M4 12h16M4 17h16" />);

const IconClose = icon(<path d="M6 6l12 12M18 6 6 18" />);

/* ══ Navigation ══════════════════════════════════════════════════════════ */

interface NavItem {
  href: string;
  label: string;
  icon: (props: { className?: string }) => JSX.Element;
  /** Lowest role that can use the underlying endpoints. */
  minRole: UserRole;
}

/**
 * Grouped rather than flat. Nine destinations in one undifferentiated list is a
 * scan every time; the groups mean an editor looking for Tags stops reading
 * after the first heading.
 *
 * Minimum roles mirror the backend's `@Roles()` decorators so the rail never
 * offers a screen that answers 403.
 */
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Newsroom',
    items: [
      { href: '/admin/dashboard', label: 'Dashboard', icon: IconDashboard, minRole: 'REPORTER' },
      { href: '/admin/articles', label: 'Articles', icon: IconArticles, minRole: 'REPORTER' },
      { href: '/admin/media', label: 'Media library', icon: IconMedia, minRole: 'REPORTER' },
    ],
  },
  {
    label: 'Organise',
    items: [
      { href: '/admin/categories', label: 'Categories', icon: IconCategories, minRole: 'EDITOR' },
      { href: '/admin/tags', label: 'Tags', icon: IconTags, minRole: 'EDITOR' },
    ],
  },
  {
    label: 'Broadcast',
    items: [
      { href: '/admin/live', label: 'Live TV', icon: IconBroadcast, minRole: 'EDITOR' },
    ],
  },
  {
    label: 'Distribution',
    // No 'Ad slots' entry. `AdSlot` exists as a public component and `model
    // AdSlot` exists in the schema, but there is no /admin/ads route and no
    // backend controller behind it — the link went to a 404. A rail that
    // offers a screen the CMS does not have is the same defect as a button
    // that sends nothing: it costs an editor a navigation to discover it is
    // fiction. Restore it in the same commit that ships the route.
    items: [
      { href: '/admin/notifications', label: 'Notifications', icon: IconBell, minRole: 'EDITOR' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { href: '/admin/activity', label: 'Activity log', icon: IconActivity, minRole: 'EDITOR' },
      { href: '/admin/users', label: 'Users', icon: IconUsers, minRole: 'SUPER_ADMIN' },
    ],
  },
];

/** Matches `--dur-drawer`; the panel is unmounted once its exit has played. */
const DRAWER_MS = 380;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/* ══ Layout ══════════════════════════════════════════════════════════════ */

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      {/* Above the shell rather than inside it, so the sign-in and recovery
          screens — which render without the shell — can raise toasts too, and
          so a toast survives the navigation that follows signing out. */}
      <ToastProvider>
        <AdminShell>{children}</AdminShell>
      </ToastProvider>
    </AuthProvider>
  );
}

function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, isLoading, isAuthenticated, logout } = useAuth();
  const toast = useToast();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const drawerId = useId();

  const runSignOut = useCallback(async () => {
    setSigningOut(true);
    await logout();
    setSigningOut(false);
    setConfirmSignOut(false);
    toast.success('Signed out', {
      description: 'This device’s session has been revoked.',
    });
  }, [logout, toast]);

  /**
   * Signing out is not itself destructive, but it strands anything still only
   * in this browser — so it asks first, and only when there is something to
   * lose. Silence when there is nothing pending is the point: a confirmation on
   * every sign-out trains people to click through confirmations.
   */
  const requestSignOut = useCallback(() => {
    // Close the drawer first. Both it and the Dialog lock body scroll by saving
    // and restoring `overflow`, and a dialog opened *over* the drawer would
    // snapshot the drawer's `hidden` and restore it on close — leaving the page
    // behind permanently unscrollable.
    setDrawerOpen(false);

    if (hasUnsavedDrafts()) {
      setConfirmSignOut(true);
      return;
    }
    void runSignOut();
  }, [runSignOut]);

  // A drawer that survives the navigation it triggered covers the page the
  // editor just asked for.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  /* Sign-in and account recovery render bare: they have no rail, and they must
     stay reachable with no session at all. */
  const isBare =
    pathname === '/admin/login' || pathname.startsWith('/admin/forgot-password');

  if (isBare) return <>{children}</>;

  if (isLoading) return <ShellFallback message="Restoring your session…" />;

  /* THE important line in this file. Rendering `children` here — as the
     previous shell did — mounts the requested admin page without a token: its
     effects run, its SWR fetchers fire, the API answers 401 to every one of
     them, and only then does the redirect land. */
  if (!isAuthenticated || !user) {
    return <ShellFallback message="Taking you to sign in…" />;
  }

  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <a href="#admin-main" className="skip-link">
        Skip to content
      </a>

      {/* The persistent rail. `sticky` inside a grid column rather than
          `fixed` + a matching margin: the two can never drift out of step, and
          the column simply stops existing below `lg`. */}
      <aside className="hidden border-r border-line bg-surface-raised lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <SidebarBody
          user={user}
          signingOut={signingOut}
          onSignOut={requestSignOut}
        />
      </aside>

      <div className="flex min-w-0 flex-col">
        <TopBar
          drawerOpen={drawerOpen}
          drawerId={drawerId}
          onOpenDrawer={() => setDrawerOpen(true)}
        />

        {/* `min-w-0` so a wide table scrolls inside the column instead of
            stretching the grid and forcing the whole page sideways. */}
        <main
          id="admin-main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-8"
        >
          {children}
        </main>
      </div>

      <NavDrawer
        open={drawerOpen}
        panelId={drawerId}
        onClose={() => setDrawerOpen(false)}
        user={user}
        signingOut={signingOut}
        onSignOut={requestSignOut}
      />

      <Dialog
        open={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title="Sign out with unsaved work?"
        description="A draft is still held only in this browser and has not been filed to Dekhun TV. Signing out leaves it on this machine — it will not reach an editor, and it will not be there on another device."
        confirmLabel="Sign out anyway"
        cancelLabel="Stay signed in"
        onConfirm={runSignOut}
        destructive
        busy={signingOut}
      />
    </div>
  );
}

/* ══ Top bar (below lg) ══════════════════════════════════════════════════ */

function TopBar({
  drawerOpen,
  drawerId,
  onOpenDrawer,
}: {
  drawerOpen: boolean;
  drawerId: string;
  onOpenDrawer: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/85 px-3 backdrop-blur-md lg:hidden">
      <button
        type="button"
        onClick={onOpenDrawer}
        aria-expanded={drawerOpen}
        // Only points at the panel while it exists: a dangling aria-controls
        // sends assistive tech to an element that is not in the document.
        aria-controls={drawerOpen ? drawerId : undefined}
        aria-label="Open CMS navigation"
        className="pressable grid size-9 shrink-0 place-items-center rounded-md text-content-secondary transition-colors duration-fast ease-out hover:bg-surface-sunken hover:text-content"
      >
        <IconMenu className="size-5" />
      </button>

      <Link
        href="/admin/dashboard"
        className="flex min-w-0 items-center gap-2 rounded-sm"
      >
        <Mark className="size-7 shrink-0" />
        <span className="truncate text-body-sm font-bold text-content">
          Dekhun TV
          <span className="ml-1.5 text-label-xs font-bold uppercase text-content-muted">
            CMS
          </span>
        </span>
      </Link>

      <div className="ml-auto">
        <NewArticleLink compact />
      </div>
    </header>
  );
}

/* ══ Rail / drawer contents ══════════════════════════════════════════════ */

/**
 * One definition, two containers. The rail and the drawer are the same list of
 * destinations at two sizes; duplicating them is how they end up disagreeing
 * about which screens exist.
 */
function SidebarBody({
  user,
  signingOut,
  onSignOut,
  showBrand = true,
}: {
  user: User;
  signingOut: boolean;
  onSignOut: () => void;
  showBrand?: boolean;
}) {
  const pathname = usePathname();

  return (
    <>
      {showBrand && (
        <div className="border-b border-line px-4 py-4">
          <Link href="/admin/dashboard" className="flex items-center gap-2.5 rounded-sm">
            <Mark className="size-8 shrink-0" />
            <span className="flex flex-col leading-tight">
              <span className="text-head-xs font-extrabold tracking-[-0.02em] text-content">
                Dekhun TV
              </span>
              <span className="text-label-xs font-bold uppercase text-content-muted">
                Newsroom CMS
              </span>
            </span>
          </Link>
        </div>
      )}

      <div className="px-3 py-3">
        <NewArticleLink />
      </div>

      <nav
        aria-label="CMS sections"
        className="flex-1 overflow-y-auto overscroll-contain px-3 pb-3"
      >
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) =>
            canSee(user.role, item.minRole),
          );
          // A heading over an empty group is noise for a reporter.
          if (items.length === 0) return null;

          return (
            <div key={group.label} className="mb-4 last:mb-0">
              <h2 className="px-3 pb-1.5 text-label-xs font-bold uppercase text-content-muted">
                {group.label}
              </h2>
              <ul className="space-y-0.5">
                {items.map((item) => (
                  <li key={item.href}>
                    <NavLink item={item} pathname={pathname} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-line px-3 py-3">
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="pressable flex items-center gap-3 rounded-md px-3 py-2 text-body-sm font-medium text-content-secondary transition-colors duration-fast ease-out hover:bg-surface-sunken hover:text-content"
        >
          <IconExternal className="size-[18px] shrink-0" />
          View public site
          <span className="sr-only">(opens in a new tab)</span>
        </a>

        <div className="mt-2 flex items-center gap-2.5 rounded-md bg-surface-sunken px-3 py-2.5">
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-label-sm font-bold text-accent-contrast"
          >
            {user.name.charAt(0).toUpperCase()}
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-body-sm font-semibold text-content">
              {user.name}
            </span>
            <span className="text-label-xs font-semibold uppercase text-content-muted">
              {ROLE_LABEL[user.role]}
            </span>
          </span>

          <button
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
            aria-label={`Sign out of ${user.name}’s account`}
            className="pressable grid size-8 shrink-0 place-items-center rounded-md text-content-muted transition-colors duration-fast ease-out hover:bg-surface-raised hover:text-live disabled:pointer-events-none disabled:opacity-50"
          >
            <IconSignOut className="size-[18px]" />
          </button>
        </div>
      </div>
    </>
  );
}

const ROLE_LABEL: Record<UserRole, string> = {
  REPORTER: 'Reporter',
  EDITOR: 'Editor',
  SUPER_ADMIN: 'Super admin',
};

/**
 * A rail destination.
 *
 * `aria-current="page"` is the part that was missing: the active item was
 * marked by an orange fill alone, so a screen-reader user had no way to know
 * where in the CMS they were.
 */
function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={`
        pressable relative flex items-center gap-3 rounded-md px-3 py-2
        text-body-sm font-medium
        transition-colors duration-fast ease-out
        before:absolute before:inset-y-1.5 before:left-0 before:w-[3px]
        before:rounded-full before:bg-accent before:origin-center
        before:transition-transform before:duration-menu before:ease-out
        ${
          active
            ? 'bg-surface-accent text-content-accent before:scale-y-100'
            : 'text-content-secondary before:scale-y-0 hover:bg-surface-sunken hover:text-content'
        }
      `}
    >
      <Icon className="size-[18px] shrink-0" />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/** The one action the CMS exists for, so it is the only filled control here. */
function NewArticleLink({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/admin/articles/new"
      className={`
        pressable inline-flex h-9 items-center justify-center gap-2 rounded-md
        bg-accent px-3 text-body-sm font-semibold text-accent-contrast
        transition-colors duration-fast ease-out hover:bg-accent-hover
        ${compact ? '' : 'w-full'}
      `}
    >
      <IconPlus className="size-4 shrink-0" />
      {/* The label is hidden, not removed, on the narrowest phones — the icon
          alone still needs an accessible name. */}
      <span className={compact ? 'sr-only sm:not-sr-only' : ''}>New article</span>
    </Link>
  );
}

/* ══ Drawer (below lg) ═══════════════════════════════════════════════════ */

/**
 * The small-screen navigation drawer.
 *
 * Everything the old shell lacked, because it had no drawer at all: a
 * transform-based slide (so it is composited, not laid out, every frame), a
 * focus trap, Escape, focus restoration, a backdrop and a body scroll lock.
 *
 * Portalled to `<body>` — the top bar above it uses `backdrop-blur`, which
 * makes it the containing block for fixed descendants, so a drawer rendered
 * inside the shell would be positioned against the header rather than the
 * viewport.
 */
function NavDrawer({
  open,
  panelId,
  onClose,
  user,
  signingOut,
  onSignOut,
}: {
  open: boolean;
  panelId: string;
  onClose: () => void;
  user: User;
  signingOut: boolean;
  onSignOut: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const [canPortal, setCanPortal] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);

  useEffect(() => setCanPortal(true), []);

  // Presence and visual state are separate: the panel must exist in its closed
  // position for one frame before it can transition, and must survive its exit
  // before being removed.
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    setShown(false);
    const timer = setTimeout(() => setMounted(false), DRAWER_MS);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted || !open) return;
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [mounted, open]);

  // Focus into the panel, and back to the trigger on close — otherwise a
  // keyboard user who closes the drawer is stranded at the top of the document.
  useEffect(() => {
    if (!open) return;
    returnFocusTo.current = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => panelRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      returnFocusTo.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Rotating a phone into landscape can cross `lg`, which would hide the panel
  // with the body still scroll-locked and focus trapped in a display:none
  // subtree. 1024px is Tailwind's `lg`.
  useEffect(() => {
    if (!open) return;
    const query = window.matchMedia('(min-width: 1024px)');
    const onChange = () => {
      if (query.matches) onClose();
    };
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [open, onClose]);

  function onPanelKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;

    const nodes = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
    );
    if (nodes.length === 0) return;

    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!canPortal || !mounted) return null;

  return createPortal(
    <div className={`fixed inset-0 z-50 lg:hidden ${shown ? '' : 'pointer-events-none'}`}>
      {/* A real button: the backdrop is a dismissal control, so it is exposed
          as one. Drawn from the fixed neutral ramp rather than
          `surface-inverse`, which flips to near-white in dark mode and would
          lay a white sheet over a dark page. */}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close navigation"
        onClick={onClose}
        className={`absolute inset-0 bg-[rgb(var(--n-950)/0.55)] transition-opacity duration-drawer ease-drawer ${
          shown ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-label="CMS navigation"
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
        className={`absolute inset-y-0 left-0 flex w-[min(17.5rem,86vw)] flex-col border-r border-line bg-surface-raised shadow-xl transition-transform duration-drawer ease-drawer ${
          shown ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <Link href="/admin/dashboard" className="flex items-center gap-2.5 rounded-sm">
            <Mark className="size-7 shrink-0" />
            <span className="text-body-sm font-extrabold text-content">
              Dekhun TV
              <span className="ml-1.5 text-label-xs font-bold uppercase text-content-muted">
                CMS
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="pressable grid size-9 shrink-0 place-items-center rounded-md text-content-secondary transition-colors duration-fast ease-out hover:bg-surface-sunken hover:text-content"
          >
            <IconClose className="size-5" />
          </button>
        </div>

        <SidebarBody
          user={user}
          signingOut={signingOut}
          onSignOut={onSignOut}
          showBrand={false}
        />
      </div>
    </div>,
    document.body,
  );
}

/* ══ States ══════════════════════════════════════════════════════════════ */

function ShellFallback({ message }: { message: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-surface px-6">
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-3 text-center"
      >
        <Mark className="size-10 motion-safe:animate-tally-pulse" />
        <p className="text-body-sm text-content-secondary">{message}</p>
      </div>
    </div>
  );
}

/**
 * Whether a half-written article is still sitting in this browser.
 *
 * `useLocalDraft` writes one key per article while the editor types and removes
 * it on a successful save, so a surviving key is the only signal the shell has
 * that signing out would strand someone's work. Sign-out clears the tokens but
 * cannot file the story.
 */
function hasUnsavedDrafts(): boolean {
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      if (localStorage.key(index)?.startsWith('dekhun_draft:')) return true;
    }
  } catch {
    // Blocked storage — there is nothing recoverable to warn about.
  }
  return false;
}
