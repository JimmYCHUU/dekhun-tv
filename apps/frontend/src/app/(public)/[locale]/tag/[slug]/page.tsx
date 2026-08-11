import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import ArticleCard from '@/components/ArticleCard';
import { getArticlesByTag, getTag, orEmpty } from '@/lib/news-api';
import { localeTags, type Locale } from '@/i18n/routing';
import {
  Breadcrumb,
  EmptyNotice,
  Pagination,
  UnavailableNotice,
  listingHref,
  localePath,
  paginationMeta,
  parsePage,
} from '../../[category]/_listing';
import type { Tag } from '@/lib/types';

/**
 * The tag archive.
 *
 * Rebuilt on the same terms as the section page: an unknown tag is a 404
 * rather than a page that echoes the URL segment, an unreachable backend is a
 * degraded page rather than a 404, and the cards come from `ArticleCard`. It
 * previously carried its own inlined card markup and its own Bengali-only
 * `timeAgo`, so an English reader got Bengali timestamps under English chrome.
 */

const PER_PAGE = 24;

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function tagName(tag: Tag, locale: Locale) {
  return locale === 'en' ? (tag.nameEn ?? tag.nameBn) : tag.nameBn;
}

export async function generateMetadata({
  params,
  searchParams,
}: PageProps): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = rawLocale as Locale;
  const page = parsePage((await searchParams).page);

  const [result, t, tTag] = await Promise.all([
    getTag(slug),
    getTranslations({ locale, namespace: 'error' }),
    getTranslations({ locale, namespace: 'tag' }),
  ]);

  if (!result.ok) {
    return {
      title: result.reason === 'not-found' ? t('notFoundTitle') : t('title'),
    };
  }

  const name = tagName(result.data, locale);
  const path = listingHref(`/tag/${slug}`, page);

  return {
    title: `${name} — ${tTag('label')}`,
    description: tTag('description', { name }),
    alternates: {
      canonical: localePath(locale, path),
      languages: {
        bn: localePath('bn', path),
        en: localePath('en', path),
        'x-default': localePath('bn', path),
      },
    },
    openGraph: {
      type: 'website',
      title: name,
      description: tTag('description', { name }),
      locale: localeTags[locale],
      url: localePath(locale, path),
    },
  };
}

export default async function TagPage({ params, searchParams }: PageProps) {
  const { locale: rawLocale, slug } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);

  const page = parsePage((await searchParams).page);

  const [t, tTag, tagResult] = await Promise.all([
    getTranslations('error'),
    getTranslations('tag'),
    getTag(slug),
  ]);

  if (!tagResult.ok) {
    if (tagResult.reason === 'not-found') notFound();

    // Cannot confirm the tag exists, so neither invent a heading from the URL
    // segment nor 404 a URL that is probably real.
    return (
      <>
        <SiteHeader locale={locale} />
        <main id="main" className="mx-auto max-w-shell px-4 py-section lg:px-6">
          <h1 className="sr-only">{t('title')}</h1>
          <UnavailableNotice />
        </main>
        <SiteFooter locale={locale} />
      </>
    );
  }

  const tag = tagResult.data;
  const articlesResult = await getArticlesByTag(slug, PER_PAGE, page);
  const articles = orEmpty(articlesResult);
  const { totalPages } = articlesResult.ok
    ? paginationMeta(articlesResult.meta)
    : { totalPages: 0 };

  if (page > 1 && articlesResult.ok && articles.length === 0) {
    notFound();
  }

  const name = tagName(tag, locale);

  return (
    <>
      <SiteHeader locale={locale} />

      <main id="main" className="mx-auto max-w-shell px-4 pb-section lg:px-6">
        <header className="border-b border-line pb-6 pt-6 lg:pt-8">
          <Breadcrumb
            className="mb-4"
            items={[{ label: tTag('label') }, { label: name }]}
          />

          <p className="text-label-sm font-bold uppercase text-content-accent">
            {tTag('label')}
          </p>
          <h1 className="mt-1.5 text-balance font-bn-display text-head-lg font-bold text-content sm:text-head-xl">
            {name}
          </h1>
          {locale === 'bn' && tag.nameEn && (
            <p className="mt-1.5 text-label-sm uppercase tracking-wide text-content-muted">
              {tag.nameEn}
            </p>
          )}
        </header>

        <div className="mt-8">
          {!articlesResult.ok ? (
            <UnavailableNotice />
          ) : articles.length === 0 ? (
            <EmptyNotice
              message={t('emptyTag')}
              action={
                <Link
                  href="/"
                  className="text-body-sm font-semibold text-content-accent"
                >
                  {t('goHome')}
                </Link>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {articles.map((article, index) => (
                  <ArticleCard
                    key={article.id}
                    article={article}
                    locale={locale}
                    size="sm"
                    showDeck
                    // Only the first card can be the LCP element; marking more
                    // than one makes `priority` meaningless.
                    priority={page === 1 && index === 0}
                    imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />
                ))}
              </div>

              <Pagination
                basePath={`/tag/${slug}`}
                page={page}
                totalPages={totalPages}
                locale={locale}
              />
            </>
          )}
        </div>
      </main>

      <SiteFooter locale={locale} />
    </>
  );
}
