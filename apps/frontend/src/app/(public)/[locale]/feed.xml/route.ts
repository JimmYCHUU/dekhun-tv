import { buildFeedResponse, SITE_URL } from '@/lib/rss';
import { routing, type Locale } from '@/i18n/routing';

/**
 * The prefixed feed: /en/feed.xml.
 *
 * The Bengali feed is NOT served from here. The locale middleware skips any
 * path containing a dot, so `/feed.xml` never gets rewritten into this segment —
 * it lives at `app/feed.xml/route.ts` instead, and the two share the builder in
 * `@/lib/rss`.
 *
 * `/bn/feed.xml` is reachable for the same reason (no middleware to redirect
 * it), so it is sent to the canonical unprefixed URL rather than serving a
 * second copy of the same document under a second address — a duplicate feed
 * splits subscriber counts and makes aggregators show the same story twice.
 */

export const revalidate = 300;

/** Only the prefixed locales; the default locale is served unprefixed. */
export function generateStaticParams() {
  return routing.locales
    .filter((locale) => locale !== routing.defaultLocale)
    .map((locale) => ({ locale }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale: requested } = await params;

  if (requested === routing.defaultLocale) {
    return Response.redirect(new URL('/feed.xml', SITE_URL), 308);
  }

  if (!routing.locales.includes(requested as Locale)) {
    return new Response('Not found', { status: 404 });
  }

  return buildFeedResponse(requested as Locale, `/${requested}/feed.xml`);
}
