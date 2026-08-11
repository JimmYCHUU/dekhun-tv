import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { formatNumber } from '@/lib/format';
import { getPathname, routing, type Locale } from '@/i18n/routing';

/**
 * Terms of use.
 *
 * Draft, for the same reason as the privacy policy: these are the outlet's
 * legal commitments, and an agent is not in a position to make them. Each
 * section states what the final text has to cover.
 */

const PATH = '/terms';

const SECTIONS = [
  'acceptance',
  'content',
  'copyright',
  'liability',
  'changes',
] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'terms' });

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

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [t, tPages] = await Promise.all([
    getTranslations('terms'),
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

          <ol className="mt-12 space-y-10">
            {SECTIONS.map((key, index) => (
              <li key={key}>
                <h2 className="flex gap-3 font-bn-display text-head-sm font-bold text-content">
                  {/* Numbered because terms get cited by clause. Formatted
                      rather than interpolated: a Bengali page numbers its
                      clauses ১, ২, ৩, not 1, 2, 3. */}
                  <span className="text-content-muted" data-numeric>
                    {formatNumber(index + 1, locale as Locale)}.
                  </span>
                  {t(`sections.${key}.title`)}
                </h2>
                <p className="mt-3 text-body-lg text-content-secondary text-pretty">
                  {t(`sections.${key}.body`)}
                </p>
              </li>
            ))}
          </ol>
        </article>
      </main>

      <SiteFooter locale={locale as Locale} />
    </>
  );
}
