'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useSWRConfig } from 'swr';
import { api } from '@/lib/api';
import type { LoginResponse, User } from '@/lib/types';

/**
 * Session state for the CMS.
 *
 * Four defects are fixed here, all of them consequential:
 *
 *  1. **The edge guard was blind.** `src/middleware.ts` gates every /admin route
 *     on a `dekhun_session` cookie, but nothing ever set one, so a signed-in
 *     editor was bounced to the login page on every hard navigation. The cookie
 *     is written on sign-in and on session restore, and cleared on sign-out.
 *  2. **Sign-out did not sign you out.** It cleared localStorage and stopped
 *     there; the refresh token stayed valid server-side for its full 30 days.
 *     On a shared newsroom machine that is a live session anyone can resume by
 *     restoring the value. Sign-out now calls POST /auth/logout to revoke it.
 *  3. **Tabs disagreed.** Signing out in one tab left every other tab holding a
 *     dead session and firing authenticated requests. A `storage` listener now
 *     propagates both sign-out and sign-in across tabs.
 *  4. **The cache outlived the session.** SWR keys are global, so the next
 *     person to sign in on the same browser saw the previous user's article
 *     list, media library and drafts render from cache before their own data
 *     arrived. The cache is dropped on sign-out.
 */

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Resolves once the server has been told; never rejects. */
  logout: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Presence flag read by the edge middleware. Deliberately NOT the token:
 * it carries no credential, it is not httpOnly (it is written from the client,
 * where the tokens live), and it proves nothing. Its only job is to let the
 * edge refuse anonymous page loads before React mounts. Authorisation remains
 * the API's JwtAuthGuard + RolesGuard.
 */
const SESSION_COOKIE = 'dekhun_session';

/** Matches the refresh token's life, so the cookie never expires first. */
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

const DEFAULT_LANDING = '/admin/dashboard';

function writeSessionCookie() {
  if (typeof document === 'undefined') return;
  // Secure only over TLS — setting it on http://localhost makes the cookie
  // silently unwritable and the middleware would lock developers out.
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${SESSION_COOKIE}=1; Path=/; Max-Age=${SESSION_MAX_AGE}; SameSite=Lax${secure}`;
}

function eraseSessionCookie() {
  if (typeof document === 'undefined') return;
  // Path must match the one it was written with or the browser deletes nothing.
  document.cookie = `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

interface StoredSession {
  user: User;
  token: string;
}

/**
 * Read-only view of what is in storage. Deliberately writes nothing: it is
 * called from the `storage` listener, where localStorage is shared with a tab
 * that may be mid-way through a sign-in.
 */
function readStoredSession(): StoredSession | null {
  try {
    const stored = localStorage.getItem('dekhun_user');
    const token = localStorage.getItem('dekhun_access_token');
    if (!stored || !token) return null;
    return { user: JSON.parse(stored) as User, token };
  } catch {
    // Blocked storage (private mode, a hardened browser) or a corrupt record.
    return null;
  }
}

/**
 * Where to land after signing in.
 *
 * The middleware appends `?next=` when it turns an editor away, so an expired
 * session returns them to the story they were on rather than to the dashboard.
 *
 * Read straight off `window.location` rather than through `useSearchParams`,
 * which would force every admin route into a Suspense boundary at build time.
 *
 * Only same-origin absolute paths are honoured: an unchecked `next` is an open
 * redirect, and a link that signs an editor in and then drops them on an
 * attacker's page is exactly how CMS credentials get harvested.
 */
export function resolveNextDestination(): string {
  if (typeof window === 'undefined') return DEFAULT_LANDING;

  const target = new URLSearchParams(window.location.search).get('next');
  if (!target) return DEFAULT_LANDING;
  // `//host` and `/\host` are protocol-relative — absolute URLs wearing a
  // leading slash.
  if (!target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\')) {
    return DEFAULT_LANDING;
  }
  // Bouncing back to the sign-in screen would loop.
  if (target.startsWith('/admin/login')) return DEFAULT_LANDING;

  return target;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const { mutate } = useSWRConfig();

  /**
   * The signed-in id, readable from listeners that are registered once and
   * would otherwise close over a stale `user`.
   */
  const userIdRef = useRef<string | null>(null);
  useEffect(() => {
    userIdRef.current = user?.id ?? null;
  }, [user]);

  /**
   * Set while `logout()` is navigating, so the redirect effect below leaves the
   * login URL bare. Without it, a deliberate sign-out raced the effect and
   * landed on `/admin/login?next=<the page they signed out of>`, which shows
   * the "your session ended" note after an intentional sign-out and then hands
   * the NEXT person to use the machine the page the last one was reading.
   */
  const signingOut = useRef(false);

  /** Drops every cached response. See note 4 above. */
  const clearCache = useCallback(() => {
    void mutate(() => true, undefined, { revalidate: false });
  }, [mutate]);

  const clearSession = useCallback(() => {
    api.clearToken();
    eraseSessionCookie();
    clearCache();
    setUser(null);
  }, [clearCache]);

  /** Take up the session currently in storage. Writes nothing back. */
  const adoptSession = useCallback((session: StoredSession) => {
    api.setToken(session.token);
    // Rewritten on every adoption so an editor who returns each day never
    // reaches the cookie's expiry while their refresh token is still good.
    writeSessionCookie();
    setUser(session.user);
  }, []);

  // Restore on mount.
  useEffect(() => {
    const session = readStoredSession();
    if (session) adoptSession(session);
    else clearSession();
    setIsLoading(false);
  }, [adoptSession, clearSession]);

  /**
   * Cross-tab sync. `storage` fires only in the *other* tabs, so nothing here
   * can loop back on the tab that made the change.
   */
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // A null key means another tab called localStorage.clear().
      if (
        event.key !== null &&
        event.key !== 'dekhun_access_token' &&
        event.key !== 'dekhun_user'
      ) {
        return;
      }

      const session = readStoredSession();

      if (session) {
        // Whoever was signed in a moment ago may not be who is signed in now —
        // but a plain token REFRESH in another tab fires this handler too, and
        // the api client rotates the access token roughly every fifteen
        // minutes. Clearing on every event dropped the editor's whole SWR cache
        // on a timer: the article list, the media grid and the dashboard all
        // blanked back to their skeletons while nobody had touched anything.
        // Only a change of person invalidates what is cached.
        if (session.user.id !== userIdRef.current) clearCache();
        adoptSession(session);
        return;
      }

      // Signing in writes three keys in sequence, so this handler runs while
      // the session is still half-written and `readStoredSession` legitimately
      // finds nothing. Only a REMOVAL is a sign-out. Treating a partial write
      // as one would not merely sign this tab out — `clearSession` calls
      // `api.clearToken()`, which would delete from shared storage the very
      // tokens the other tab is in the middle of establishing.
      if (event.newValue !== null) return;

      clearCache();
      clearSession();
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [adoptSession, clearCache, clearSession]);

  /**
   * Client-side redirects. These are a convenience on top of the edge gate,
   * not the gate itself — the middleware has already turned anonymous page
   * loads away before any of this runs.
   */
  useEffect(() => {
    if (isLoading) return;

    const isLogin = pathname === '/admin/login';
    // Account recovery has to stay reachable while signed out; it is the one
    // screen a locked-out journalist can get to.
    const isRecovery = pathname.startsWith('/admin/forgot-password');

    if (isLogin || isRecovery) {
      // The sign-out navigation has landed.
      signingOut.current = false;
      if (user) router.replace(resolveNextDestination());
      return;
    }

    if (!user) {
      // `logout()` is already on its way to a bare /admin/login. See the note
      // on the ref: stamping `next=` here would resume a session the person
      // deliberately ended.
      if (signingOut.current) return;
      const target = `${pathname}${window.location.search}`;
      router.replace(`/admin/login?next=${encodeURIComponent(target)}`);
    }
  }, [user, isLoading, pathname, router]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<LoginResponse>('/auth/login', {
        email,
        password,
      });
      const { accessToken, refreshToken, user: loggedInUser } = res.data;

      // The access token is written LAST on purpose. Other tabs adopt a session
      // when they see it land, so everything it needs to be paired with is
      // already in storage by then.
      localStorage.setItem('dekhun_refresh_token', refreshToken);
      localStorage.setItem('dekhun_user', JSON.stringify(loggedInUser));
      api.setToken(accessToken);
      // Before navigating: the destination is an /admin route and the edge
      // gate reads this cookie on the very next request.
      writeSessionCookie();
      // A different person may have used this browser last.
      clearCache();
      setUser(loggedInUser);

      router.replace(resolveNextDestination());
    },
    [router, clearCache],
  );

  const logout = useCallback(async () => {
    // Claimed before the await: `clearSession()` below drops `user`, and the
    // redirect effect runs on that render — well before this function returns.
    signingOut.current = true;

    let refreshToken: string | null = null;
    try {
      refreshToken = localStorage.getItem('dekhun_refresh_token');
    } catch {
      /* nothing to revoke */
    }

    try {
      // Sent while the access token is still on the client — the endpoint is
      // guarded. Passing the refresh token revokes THIS device only, so signing
      // out of the newsroom desktop does not knock the same editor off their
      // phone mid-story.
      await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
    } catch {
      // An already-expired session or an unreachable API must never leave
      // someone stuck signed in on a shared machine. Local teardown proceeds.
    }

    clearSession();
    router.replace('/admin/login');
  }, [clearSession, router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        logout,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
