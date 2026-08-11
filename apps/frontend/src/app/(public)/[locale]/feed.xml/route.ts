import { buildFeedResponse } from '@/lib/rss';
import { routing, type Locale } from '@/i18n/routing';

/**
 * The RSS feed for a locale: /bn/feed.xml and /en/feed.xml.
 *
 * Both locales are served from here. Under `localePrefix: 'always'` every
 * locale has a prefix, so there is no unprefixed edition to special-case — the
 * bare `/feed.xml` is only an alias and redirects here.
 *
 * One feed per locale rather than one combined feed: an aggregator subscribing
 * to a bilingual outlet wants the edition it can read, and mixing languages in
 * a single channel makes `<language>` a lie.
 */

// A literal, not the shared constant: route segment config is read statically
// from the source by the compiler, so an imported value is rejected.
export const revalidate = 300;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale: requested } = await params;

  if (!routing.locales.includes(requested as Locale)) {
    return new Response('Not found', { status: 404 });
  }

  return buildFeedResponse(requested as Locale, `/${requested}/feed.xml`);
}
