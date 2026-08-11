import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { getPathname, routing, type Locale } from '@/i18n/routing';

/**
 * Privacy policy.
 *
 * Draft. The only section stating anything definite is `notifications`, and it
 * describes what this codebase actually does — an FCM token is posted to the
 * backend once permission is granted, and the reader's dismissal is kept in
 * their own browser. Everything else is a prompt for the outlet's lawyer;
 * drafting policy language on their behalf would create a legal document nobody
 * at Dekhun TV has agreed to.
 *
 * Not indexed as "noindex" — a policy page is exactly the kind of page a search
 * engine looks for when deciding whether a site is a real publisher.
 */

const PATH = '/privacy';

const SECTIONS = [
  'collection',
  'notifications',
  'storage',
  'thirdParty',
  'rights',
] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'privacy' });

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

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [t, tPages] = await Promise.all([
    getTranslations('privacy'),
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
