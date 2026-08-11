import createIntlMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';

/**
 * Edge middleware. Two jobs.
 *
 * 1. Locale routing. Bengali is served from unprefixed paths and English from
 *    `/en`, so the locale is resolved before render and `<html lang>` is
 *    correct in the initial HTML.
 *
 * 2. A server-side gate on /admin. There was previously no middleware at all,
 *    so admin HTML was served to anonymous visitors and protection consisted
 *    of a client `useEffect` that redirected after hydration. That is not
 *    access control — the page mounted, its effects ran, and it fired API
 *    calls before the redirect landed.
 *
 *    The gate here is a cheap presence check on the session cookie, not a
 *    verification. It exists to stop unauthenticated page loads and the
 *    request storm that followed them. The real authority remains the NestJS
 *    JwtAuthGuard + RolesGuard on every admin endpoint — an edge check cannot
 *    validate a signature cheaply, and must never be the only thing standing
 *    between a visitor and the data.
 */

const intlMiddleware = createIntlMiddleware(routing);

/** Set by the auth layer on sign-in; cleared on sign-out. */
const SESSION_COOKIE = 'dekhun_session';

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // The admin CMS is a single-language internal tool and is deliberately kept
  // outside locale routing — prefixing it would mean /en/admin and /admin
  // being two routes to the same screen.
  if (pathname.startsWith('/admin')) {
    // The sign-in page itself must stay reachable, or the gate locks everyone
    // out including the people trying to get in.
    if (pathname === '/admin/login' || pathname.startsWith('/admin/login/')) {
      return NextResponse.next();
    }

    if (!request.cookies.has(SESSION_COOKIE)) {
      const loginUrl = new URL('/admin/login', request.url);
      // Preserve the destination so an expired session returns the editor to
      // the page they were on rather than dumping them at the dashboard.
      loginUrl.searchParams.set('next', pathname + request.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
  }

  return intlMiddleware(request);
}

export const config = {
  /**
   * Run on everything except Next internals, the API proxy and static files.
   *
   * The exclusion is by KNOWN ASSET EXTENSION rather than "any path containing
   * a dot". The looser form also excluded `/feed.xml`, which is a real
   * localised route — so the RSS feed was never locale-rewritten and 404'd,
   * while `/en/feed.xml` worked. Extension lists are easy to get subtly wrong
   * in exactly this way, so keep this list narrow and deliberate.
   */
  matcher: [
    '/((?!api|_next|_vercel|.*\\.(?:ico|png|jpg|jpeg|gif|svg|webp|avif|woff|woff2|ttf|otf|css|js|map|txt|webmanifest)$).*)',
  ],
};
