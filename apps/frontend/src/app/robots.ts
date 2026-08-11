import type { MetadataRoute } from 'next';

/**
 * robots.txt.
 *
 * Served at /robots.txt. Kept deliberately permissive: this is a news site and
 * every public URL is meant to be crawled. Only the CMS and the API proxy are
 * closed off.
 *
 * `disallow` was previously `/admin` plus `/admin/*` — the wildcard form is
 * redundant, since a robots.txt path is a prefix match, and the pair invites
 * someone to "fix" one of them and think the other still covers it. Search
 * result pages are excluded because they are infinite parameterised
 * combinations of content that already has its own canonical URLs.
 */

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          // The CMS. Middleware already redirects anonymous visitors; this
          // keeps the login screen out of the index as well.
          '/admin',
          // The Next.js API proxy, not the public site.
          '/api/',
          // Query-driven result pages, in both locales.
          '/search?',
          '/en/search?',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
