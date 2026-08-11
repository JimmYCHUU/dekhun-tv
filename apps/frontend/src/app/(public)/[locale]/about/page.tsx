import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { getPathname, routing, type Locale } from '@/i18n/routing';

/**
 * About us.
 *
 * The footer has linked to /about, /contact, /privacy and /terms since launch
 * and all four were 404s — the four most-linked pages on the site returned
 * "page not found" to readers and to crawlers assessing whether this is a real
 * publisher.
 *
 * The copy is deliberate placeholder. Nothing here asserts a fact about the
 * organisation: no address, no registration number, no ownership, no editorial
 * claim. Inventing those would be worse than the 404 was. Dekhun TV supplies
 * the real text; the structure, the routing and the metadata are ready for it.
 */

const PATH = '/about';

/** Rendered in this order; each maps to a `sections.<key>` message pair. */
const SECTIONS = [
  'mission',
  'newsroom',
  'standards',
  'corrections',
  'ownership',
] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'about' });

  return {
    title: t('title'),
    description: t('metaDescription'),
    alternates: {
      canonical: getPathname({ href: PATH, locale: locale as Locale }),
      languages: {
        bn: getPathname({ href: PATH, locale: 'bn' }),
        en: getPathname({ href: PATH, locale: 'en' }),
        'x-default': getPathname({ href: PATH, locale: routing.defaultLocale }),
      },
    },
    openGraph: {
      // A standing page, not a story: `article` would have social platforms
      // and Google treat a policy page as a dated news item.
      type: 'website',
      title: t('title'),
      description: t('metaDescription'),
      url: getPathname({ href: PATH, locale: locale as Locale }),
    },
  };
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // Without this the page opts into dynamic rendering the moment it translates.
  setRequestLocale(locale);

  const [t, tPages] = await Promise.all([
    getTranslations('about'),
    getTranslations('pages'),
  ]);

  return (
    <>
      <SiteHeader locale={locale as Locale} />

      <main id="main" className="mx-auto max-w-shell px-4 py-section lg:px-6">
        <article className="max-w-measure">
          {/* A rule rather than a kicker: the geometry carries the broadcast
              language without inventing a label. */}
          <span className="block h-1 w-12 bg-accent" aria-hidden="true" />

          <h1 className="mt-6 font-bn-display text-head-xl font-bold text-content text-balance md:text-display-sm">
            {t('title')}
          </h1>

          <p className="mt-5 text-lede text-content-secondary text-pretty">
            {t('lede')}
          </p>

          <aside className="mt-8 rounded-md border border-line-accent/40 bg-surface-accent p-5">
            <p className="text-label-xs font-bold uppercase text-content-accent">
              {tPages('draftNoticeTitle')}
            </p>
            <p className="mt-2 text-body-sm text-content-secondary">
              {tPages('draftNoticeBody')}
            </p>
          </aside>

          <div className="mt-12 space-y-10">
            {SECTIONS.map((key) => (
              <section key={key}>
                <h2 className="font-bn-display text-head-sm font-bold text-content">
                  {t(`sections.${key}.title`)}
                </h2>
                <p className="mt-3 text-body-lg text-content-secondary text-pretty">
                  {t(`sections.${key}.body`)}
                </p>
              </section>
            ))}
          </div>
        </article>
      </main>

      <SiteFooter locale={locale as Locale} />
    </>
  );
}
