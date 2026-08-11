import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { getPathname, routing, type Locale } from '@/i18n/routing';

/**
 * Contact.
 *
 * Set as a description list, because that is what a contact page is: a set of
 * channels and the address for each. The addresses themselves are missing on
 * purpose — a fabricated newsroom email on a news site is a trap for the reader
 * who sends a tip to it. Each channel shows an explicit "to be supplied" marker
 * so the gap is visible rather than quietly absent.
 */

const PATH = '/contact';

const CHANNELS = ['newsroom', 'advertising', 'corrections', 'office'] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'contact' });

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

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [t, tPages] = await Promise.all([
    getTranslations('contact'),
    getTranslations('pages'),
  ]);

  return (
    <>
      <SiteHeader locale={locale as Locale} />

      <main id="main" className="mx-auto max-w-shell px-4 py-section lg:px-6">
        <article className="max-w-measure">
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

          <dl className="mt-12 divide-y divide-line border-y border-line">
            {CHANNELS.map((key) => (
              <div key={key} className="py-6">
                <dt className="font-bn-display text-head-xs font-bold text-content">
                  {t(`sections.${key}.title`)}
                </dt>
                <dd className="mt-2 text-body text-content-secondary text-pretty">
                  {t(`sections.${key}.body`)}
                </dd>
                <dd className="mt-2 text-label-sm uppercase text-content-muted">
                  {tPages('toBeSupplied')}
                </dd>
              </div>
            ))}
          </dl>
        </article>
      </main>

      <SiteFooter locale={locale as Locale} />
    </>
  );
}
