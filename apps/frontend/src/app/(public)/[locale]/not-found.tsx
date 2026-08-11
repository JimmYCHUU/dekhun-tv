import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { getCategories, orEmpty } from '@/lib/news-api';
import type { Locale } from '@/i18n/routing';

/**
 * The 404.
 *
 * There was none, so an unknown URL fell through to Next's default page — in
 * English, with no navigation, on a Bengali-primary site. It matters more here
 * than on most sites because the section page now 404s correctly: every junk
 * path that used to render an indexable echo of its own URL arrives here.
 *
 * A dead end on a news site is a reader lost, so it offers the sections rather
 * than only an apology.
 */
export default async function NotFound() {
  const locale = (await getLocale()) as Locale;

  const [t, categoriesResult] = await Promise.all([
    getTranslations('error'),
    getCategories(),
  ]);

  const categories = orEmpty(categoriesResult)
    .filter((c) => !c.parentId)
    .slice(0, 6);

  return (
    <>
      <SiteHeader locale={locale} />

      <main
        id="main"
        className="mx-auto max-w-shell px-4 py-section-lg text-center lg:px-6"
      >
        <p className="text-label-sm font-bold uppercase tracking-wide text-content-accent">
          404
        </p>

        <h1 className="mx-auto mt-3 max-w-3xl text-balance font-bn-display text-head-xl font-bold text-content sm:text-display-sm">
          {t('notFoundTitle')}
        </h1>

        <p className="mx-auto mt-4 max-w-prose text-body-lg text-content-secondary">
          {t('notFoundDescription')}
        </p>

        <Link
          href="/"
          className="pressable mt-8 inline-flex h-11 items-center rounded-sm bg-accent px-5 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover"
        >
          {t('goHome')}
        </Link>

        {/* Labelled, because the header and footer already contribute three
            nav landmarks and an unnamed fourth is noise in a landmark list. */}
        {categories.length > 0 && (
          <nav
            aria-label={t('browseSections')}
            className="mt-12 border-t border-line pt-8"
          >
            <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              {categories.map((category) => (
                <li key={category.id}>
                  <Link
                    href={`/${category.slug}`}
                    className="text-body-sm font-medium text-content-secondary transition-colors duration-fast ease-out hover:text-content-accent"
                  >
                    {locale === 'en'
                      ? (category.nameEn ?? category.nameBn)
                      : category.nameBn}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </main>

      <SiteFooter locale={locale} />
    </>
  );
}
