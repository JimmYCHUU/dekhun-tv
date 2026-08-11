import type { MetadataRoute } from 'next';
import {
  getArticlesByCategory,
  getCategories,
  getTagsForCategory,
  orEmpty,
} from '@/lib/news-api';
import { getPathname, routing, type Locale } from '@/i18n/routing';

/**
 * XML sitemap, served at /sitemap.xml.
 *
 * The previous one listed the Bengali half of a bilingual site and nothing
 * else: no `/en` URLs, no hreflang, no tags, and none of the static pages. To a
 * crawler the English edition did not exist, and the two translations of a
 * story looked like duplicates competing with each other rather than
 * alternates.
 *
 * What changed:
 *
 *  - **Both locales, with alternates.** Every path is emitted once per locale,
 *    each entry carrying the full `hreflang` set plus `x-default`.
 *  - **Paths come from the routing config.** `getPathname` applies the
 *    `as-needed` prefix rule, so Bengali stays unprefixed and English gets
 *    `/en` — hardcoding that here is how the two would drift apart.
 *  - **It goes through the data layer.** The old file made raw `fetch` calls
 *    with their own cache settings, duplicating the client in news-api and
 *    bypassing its timeout — a hung backend hung sitemap generation.
 *  - **Failure degrades.** An unavailable API truncates the sitemap; it never
 *    produces a sitemap that claims the missing URLs are gone.
 */

/** Absolute URLs are mandatory in a sitemap; relative ones are ignored. */
const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

export const revalidate = 3600;

type Frequency = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;

/** 100 is the page size; the caps below keep us far inside the 50,000-URL
    ceiling per sitemap file once both locales are counted. */
const PAGE_SIZE = 100;
const MAX_PAGES_PER_SECTION = 25;
const MAX_ARTICLES = 20_000;

const STATIC_PAGES: { path: string; changeFrequency: Frequency; priority: number }[] =
  [
    { path: '/', changeFrequency: 'hourly', priority: 1 },
    { path: '/search', changeFrequency: 'monthly', priority: 0.3 },
    { path: '/about', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/contact', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/privacy', changeFrequency: 'yearly', priority: 0.2 },
    { path: '/terms', changeFrequency: 'yearly', priority: 0.2 },
  ];

function absolute(path: string, locale: Locale): string {
  return `${SITE_URL}${getPathname({ href: path, locale })}`;
}

/**
 * One entry per locale for the same page, each listing every translation.
 *
 * Google requires the alternate set to be reciprocal — every version must list
 * every version, itself included — which is why the same `languages` map is
 * attached to all of them.
 */
function localised(
  path: string,
  options: {
    changeFrequency: Frequency;
    priority: number;
    lastModified?: Date;
  },
): MetadataRoute.Sitemap {
  const languages: Record<string, string> = {};
  for (const locale of routing.locales) {
    languages[locale] = absolute(path, locale);
  }
  languages['x-default'] = absolute(path, routing.defaultLocale);

  return routing.locales.map((locale) => ({
    url: absolute(path, locale),
    lastModified: options.lastModified,
    changeFrequency: options.changeFrequency,
    priority: options.priority,
    alternates: { languages },
  }));
}

function toDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * Every published story, walked section by section.
 *
 * The data layer exposes articles per category rather than as one flat list, so
 * the walk is per section and the sections run in parallel. A category that
 * starts failing part-way through contributes what it managed rather than
 * aborting the whole sitemap.
 */
async function collectArticles(
  categorySlugs: string[],
): Promise<{ path: string; lastModified?: Date }[]> {
  // Keyed by slug: a story can legitimately come back under more than one
  // section query, and a duplicate URL in a sitemap is a validation error.
  const bySlug = new Map<string, { path: string; lastModified?: Date }>();

  await Promise.all(
    categorySlugs.map(async (slug) => {
      for (let page = 1; page <= MAX_PAGES_PER_SECTION; page++) {
        if (bySlug.size >= MAX_ARTICLES) return;

        const result = await getArticlesByCategory(slug, PAGE_SIZE, page);
        if (!result.ok) return;

        for (const article of result.data) {
          bySlug.set(article.slug, {
            path: `/${article.category?.slug ?? slug}/${article.slug}`,
            lastModified:
              toDate(article.updatedAt) ?? toDate(article.publishedAt),
          });
        }

        // A short page is the last page. Trusting `meta.totalPages` instead
        // would loop forever whenever the backend omits it.
        if (result.data.length < PAGE_SIZE) return;
      }
    }),
  );

  return [...bySlug.values()];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const categories = orEmpty(await getCategories());
  const categorySlugs = categories.map((category) => category.slug);

  const [articles, tagResults] = await Promise.all([
    collectArticles(categorySlugs),
    Promise.all(categorySlugs.map((slug) => getTagsForCategory(slug))),
  ]);

  const tagSlugs = new Set<string>();
  for (const result of tagResults) {
    for (const tag of orEmpty(result)) tagSlugs.add(tag.slug);
  }

  return [
    ...STATIC_PAGES.flatMap((page) =>
      localised(page.path, {
        changeFrequency: page.changeFrequency,
        priority: page.priority,
      }),
    ),

    ...categories.flatMap((category) =>
      localised(`/${category.slug}`, {
        changeFrequency: 'hourly',
        priority: 0.8,
      }),
    ),

    ...[...tagSlugs].flatMap((slug) =>
      localised(`/tag/${slug}`, {
        changeFrequency: 'daily',
        priority: 0.4,
      }),
    ),

    ...articles.flatMap((article) =>
      localised(article.path, {
        changeFrequency: 'weekly',
        priority: 0.7,
        lastModified: article.lastModified,
      }),
    ),
  ];
}
