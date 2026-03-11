import type { MetadataRoute } from 'next';

const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/**
 * Dynamic XML sitemap for Dekhun TV.
 * Fetches all published articles + categories from the API
 * and generates sitemap entries for search engines.
 *
 * Next.js auto-serves this at /sitemap.xml
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];

  // ── Static pages ────────────────────────────────────
  entries.push(
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: 'hourly',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/search`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.5,
    },
  );

  // ── Categories ──────────────────────────────────────
  try {
    const res = await fetch(`${API}/categories`, {
      next: { revalidate: 3600 },
    });
    if (res.ok) {
      const json = await res.json();
      const categories: { slug: string; updatedAt?: string }[] =
        json.data ?? [];

      for (const cat of categories) {
        entries.push({
          url: `${SITE_URL}/${cat.slug}`,
          lastModified: cat.updatedAt ? new Date(cat.updatedAt) : new Date(),
          changeFrequency: 'hourly',
          priority: 0.8,
        });
      }
    }
  } catch {
    // Silently continue if API unavailable
  }

  // ── Published articles (paginated fetch) ────────────
  try {
    let page = 1;
    let hasMore = true;

    while (hasMore) {
      const res = await fetch(
        `${API}/articles?status=PUBLISHED&limit=100&page=${page}`,
        { next: { revalidate: 300 } },
      );

      if (!res.ok) break;

      const json = await res.json();
      const articles: {
        slug: string;
        publishedAt?: string;
        updatedAt?: string;
        category?: { slug: string };
      }[] = json.data ?? [];

      if (articles.length === 0) break;

      for (const article of articles) {
        const categorySlug = article.category?.slug ?? 'news';
        entries.push({
          url: `${SITE_URL}/${categorySlug}/${article.slug}`,
          lastModified: article.updatedAt
            ? new Date(article.updatedAt)
            : article.publishedAt
              ? new Date(article.publishedAt)
              : new Date(),
          changeFrequency: 'daily',
          priority: 0.7,
        });
      }

      const totalPages = json.meta?.totalPages ?? 1;
      hasMore = page < totalPages;
      page++;
    }
  } catch {
    // Silently continue if API unavailable
  }

  return entries;
}
