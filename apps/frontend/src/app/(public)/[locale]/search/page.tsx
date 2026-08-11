import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { getCategories, orEmpty } from '@/lib/news-api';
import { localePath } from '../[category]/_listing';
import SearchResults from './SearchResults';
import type { Locale } from '@/i18n/routing';

/**
 * The search page shell.
 *
 * A server component, which the previous version was not: the entire page was
 * `'use client'`, so the metadata was a static Bengali string in a sibling
 * layout, the section filter list was a fourth hardcoded copy of the category
 * list, and none of the interface could be translated.
 *
 * Only the results are interactive, so only the results ship as client code.
 */

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale = rawLocale as Locale;
  const t = await getTranslations({ locale, namespace: 'search' });

  return {
    title: t('title'),
    description: t('label'),
    alternates: {
      // The canonical is the bare search page: every `?q=` is a different
      // address for the same tool.
      canonical: localePath(locale, '/search'),
    },
    // Query pages are infinite, thin and duplicated by definition. Crawl the
    // links out of them, index none of them.
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({ params }: PageProps) {
  const { locale: rawLocale } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);

  const [t, categoriesResult] = await Promise.all([
    getTranslations('search'),
    getCategories(),
  ]);

  // Sections come from the CMS, not from a hardcoded array. Search filters
  // were the fourth copy of that list, and the only one nobody remembered to
  // update.
  const categories = orEmpty(categoriesResult).filter((c) => !c.parentId);

  return (
    <>
      <SiteHeader locale={locale} />

      <main id="main" className="mx-auto max-w-shell px-4 pb-section lg:px-6">
        <header className="border-b border-line pb-6 pt-6 lg:pt-8">
          <h1 className="font-bn-display text-head-lg font-bold text-content sm:text-head-xl">
            {t('title')}
          </h1>
        </header>

        <div className="mt-8">
          {/* `useSearchParams` reads the query, which cannot be known at build
              time, so the island suspends during prerender. The fallback holds
              the same shape rather than collapsing the page to nothing. */}
          <Suspense fallback={<SearchShellFallback label={t('searching')} />}>
            <SearchResults categories={categories} locale={locale} />
          </Suspense>
        </div>
      </main>

      <SiteFooter locale={locale} />
    </>
  );
}

/** Holds the layout while the interactive island arrives. */
function SearchShellFallback({ label }: { label: string }) {
  return (
    <div className="min-h-[60vh]">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex max-w-3xl gap-2">
        <div className="h-12 flex-1 rounded-sm border border-line bg-surface-sunken" />
        <div className="h-12 w-28 rounded-sm bg-surface-sunken" />
      </div>
      <div
        aria-hidden="true"
        className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-12"
      >
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 rounded-sm bg-surface-sunken" />
          ))}
        </div>
        <div className="h-56 rounded-sm bg-surface-sunken lg:order-2" />
      </div>
    </div>
  );
}
