import { buildFeedResponse } from '@/lib/rss';
import { routing } from '@/i18n/routing';

/**
 * The Bengali feed, at the canonical unprefixed URL: /feed.xml.
 *
 * This route sits outside the `[locale]` segment because the locale middleware
 * never sees it. Its matcher excludes every path containing a
 * dot, so `/feed.xml` is not rewritten to `/bn/feed.xml`; it reaches the router
 * as one segment, matches `[locale]/page.tsx` with a locale of "feed.xml" and
 * 404s. Under `localePrefix: 'as-needed'` the unprefixed URL is the Bengali one,
 * so serving the default locale from here is also the correct mapping —
 * `/en/feed.xml` is handled by the sibling route inside `[locale]`.
 */

// A literal, not the shared constant: route segment config is read statically
// from the source by the compiler and an imported value is rejected.
export const revalidate = 300;

export function GET() {
  return buildFeedResponse(routing.defaultLocale, '/feed.xml');
}
