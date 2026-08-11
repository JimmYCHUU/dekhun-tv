import { getTranslations } from 'next-intl/server';
import { getLatestArticles } from '@/lib/news-api';
import { getPathname, localeTags, type Locale } from '@/i18n/routing';
import type { Article } from '@/lib/types';

/**
 * RSS 2.0 feed construction, shared by both feed routes.
 *
 * It lives here rather than inside the route because the Bengali feed cannot be
 * served from the `[locale]` segment at all: the middleware matcher excludes
 * every path containing a dot (`/((?!api|_next|_vercel|.*\..*).*)`), so
 * `/feed.xml` is never rewritten to `/bn/feed.xml` — it reaches the router as a
 * single segment, matches `[locale]/page.tsx` with a locale of "feed.xml" and
 * 404s. The canonical Bengali feed therefore has to be its own route outside
 * the `[locale]` segment, while the route inside it serves `/en/feed.xml`.
 * Both call this.
 *
 * Notes on the implementation:
 *
 *  - **Everything is escaped.** Headlines come from the CMS and routinely
 *    contain `&` and quotation marks; one unescaped ampersand invalidates the
 *    whole document and every reader drops the feed silently.
 *  - **Unavailable is 503, never an empty feed.** An empty `<channel>` looks to
 *    an aggregator like a publisher that stopped publishing. A 503 is a signal
 *    to come back.
 */

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

const ITEM_COUNT = 30;

/**
 * XML text escaping.
 *
 * One pass with a lookup rather than chained `.replace()` calls — chaining has
 * to escape `&` first or it double-escapes every entity it just produced, and
 * that ordering bug is invisible until a headline contains an ampersand.
 */
const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/**
 * Control characters are not representable in XML 1.0 at all, escaped or
 * otherwise, so a stray one pasted into the CMS breaks the whole document.
 * Tab, newline and carriage return are the three that XML does allow.
 *
 * Tested by code point rather than by a regex character class: the class has to
 * be written with escape sequences to be readable, and a mistyped one silently
 * strips real text instead of failing.
 */
function stripControlChars(value: string): string {
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    const forbidden =
      (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      code === 0x7f;
    if (!forbidden) out += char;
  }
  return out;
}

function xml(value: string | undefined | null): string {
  if (!value) return '';
  return stripControlChars(value).replace(
    /[&<>"']/g,
    (char) => XML_ENTITIES[char],
  );
}

function titleFor(article: Article, locale: Locale): string {
  return locale === 'en' && article.titleEn ? article.titleEn : article.titleBn;
}

function deckFor(article: Article, locale: Locale): string {
  return locale === 'en' && article.subHeadlineEn
    ? article.subHeadlineEn
    : (article.subHeadline ?? '');
}

function categoryFor(article: Article, locale: Locale): string {
  if (!article.category) return '';
  return locale === 'en'
    ? (article.category.nameEn ?? article.category.nameBn)
    : article.category.nameBn;
}

function absolute(path: string, locale: Locale): string {
  return `${SITE_URL}${getPathname({ href: path, locale })}`;
}

function itemXml(article: Article, locale: Locale): string {
  const link = absolute(
    `/${article.category?.slug ?? 'news'}/${article.slug}`,
    locale,
  );
  const published = article.publishedAt ?? article.createdAt;
  const category = categoryFor(article, locale);
  const deck = deckFor(article, locale);

  return `    <item>
      <title>${xml(titleFor(article, locale))}</title>
      <link>${xml(link)}</link>
      <guid isPermaLink="true">${xml(link)}</guid>
      <pubDate>${new Date(published).toUTCString()}</pubDate>${
        deck ? `\n      <description>${xml(deck)}</description>` : ''
      }${
        article.author?.name
          ? `\n      <dc:creator>${xml(article.author.name)}</dc:creator>`
          : ''
      }${category ? `\n      <category>${xml(category)}</category>` : ''}${
        article.featuredImageUrl
          ? `\n      <media:content url="${xml(article.featuredImageUrl)}" medium="image" />`
          : ''
      }
    </item>`;
}

/**
 * The feed for one locale.
 *
 * `feedPath` is the URL this document is served from, which is not derivable
 * from the locale: Bengali is served unprefixed from `/feed.xml` while English
 * lives under `/en/feed.xml`. `atom:link rel="self"` has to state the real one
 * or aggregators de-duplicate the two feeds against each other.
 */
export async function buildFeedResponse(
  locale: Locale,
  feedPath: string,
): Promise<Response> {
  const [t, result] = await Promise.all([
    getTranslations({ locale, namespace: 'site' }),
    getLatestArticles(ITEM_COUNT),
  ]);

  if (!result.ok) {
    return new Response('Feed temporarily unavailable', {
      status: 503,
      headers: {
        'Retry-After': '300',
        'Cache-Control': 'no-store',
      },
    });
  }

  const articles = result.data;
  const homeUrl = absolute('/', locale);
  const selfUrl = `${SITE_URL}${feedPath}`;

  // The newest story's timestamp, not "now": a feed whose lastBuildDate moves
  // on every render trains aggregators to re-poll a document that never
  // changed.
  const latest = articles[0]?.publishedAt ?? articles[0]?.createdAt;

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${xml(t('name'))}</title>
    <link>${xml(homeUrl)}</link>
    <description>${xml(t('description'))}</description>
    <language>${xml(localeTags[locale])}</language>
    <atom:link href="${xml(selfUrl)}" rel="self" type="application/rss+xml" />
    <ttl>15</ttl>${
      latest
        ? `\n    <lastBuildDate>${new Date(latest).toUTCString()}</lastBuildDate>`
        : ''
    }
    <image>
      <url>${xml(`${SITE_URL}/icon-512.png`)}</url>
      <title>${xml(t('name'))}</title>
      <link>${xml(homeUrl)}</link>
    </image>
${articles.map((article) => itemXml(article, locale)).join('\n')}
  </channel>
</rss>
`;

  return new Response(body, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      // Readers poll aggressively; serve stale rather than block them while a
      // revalidation runs.
      'Cache-Control':
        'public, max-age=0, s-maxage=300, stale-while-revalidate=900',
    },
  });
}
