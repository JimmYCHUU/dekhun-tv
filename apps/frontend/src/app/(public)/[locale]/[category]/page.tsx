import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import ArticleCard from '@/components/ArticleCard';
import {
  getArticlesByCategory,
  getArticlesByTag,
  getCategory,
  getTagsForCategory,
  orEmpty,
} from '@/lib/news-api';
import { localeTags, type Locale } from '@/i18n/routing';
import type { Article, Category, Tag } from '@/lib/types';
import {
  Breadcrumb,
  EmptyNotice,
  Pagination,
  SectionHeading,
  UnavailableNotice,
  firstParam,
  listingHref,
  localePath,
  paginationMeta,
  parsePage,
} from './_listing';

/**
 * The section page.
 *
 * `[category]` is the root catch-all for this locale, so **every** unmatched
 * path on the domain lands here. The previous version never checked that the
 * category existed: it fell back to the URL segment, printed it as an `<h1>`,
 * self-canonicalised, and returned 200 — so `/asdf`, `/wp-admin` and every
 * broken inbound link became an indexable page. That is the single most
 * important fix in this file: an unknown slug is a 404.
 *
 * Filtering is server-side. The old client component filtered whatever twenty
 * articles the current page happened to contain, and hid pagination entirely
 * while a tag was active — so "filter by topic" silently meant "filter this
 * page by topic".
 */

/** One lead story, a four-item rail, and a grid that fills four columns. */
const PER_PAGE = 21;

interface PageProps {
  params: Promise<{ locale: string; category: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The tag list carries a published-article count the base `Tag` type omits. */
type TagWithCount = Tag & { _count?: { articleTags: number } };

function categoryName(category: Category, locale: Locale, fallback: string) {
  const name = locale === 'en' ? (category.nameEn ?? category.nameBn) : category.nameBn;
  return name || fallback;
}

function tagName(tag: Tag, locale: Locale) {
  return locale === 'en' ? (tag.nameEn ?? tag.nameBn) : tag.nameBn;
}

export async function generateMetadata({
  params,
  searchParams,
}: PageProps): Promise<Metadata> {
  const { locale: rawLocale, category: slug } = await params;
  const locale = rawLocale as Locale;
  const query = await searchParams;
  const page = parsePage(query.page);
  const activeTag = firstParam(query.tag);

  const [result, t, tSection] = await Promise.all([
    getCategory(slug),
    getTranslations({ locale, namespace: 'error' }),
    getTranslations({ locale, namespace: 'section' }),
  ]);

  if (!result.ok) {
    return {
      title: result.reason === 'not-found' ? t('notFoundTitle') : t('title'),
    };
  }

  const name = categoryName(result.data, locale, slug);
  const path = listingHref(`/${slug}`, page);

  return {
    title: name,
    description: tSection('description', { name }),
    alternates: {
      canonical: localePath(locale, path),
      languages: {
        bn: localePath('bn', path),
        en: localePath('en', path),
        'x-default': localePath('bn', path),
      },
    },
    // A topic filter is faceted navigation: the same stories under a second
    // address. Crawl it, follow the links out of it, do not index it.
    robots: activeTag ? { index: false, follow: true } : undefined,
    openGraph: {
      type: 'website',
      title: name,
      description: tSection('description', { name }),
      locale: localeTags[locale],
      url: localePath(locale, path),
    },
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { locale: rawLocale, category: slug } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);

  const query = await searchParams;
  const page = parsePage(query.page);
  const activeTag = firstParam(query.tag);

  const [t, tSection, categoryResult, tagsResult] = await Promise.all([
    getTranslations('error'),
    getTranslations('section'),
    getCategory(slug),
    getTagsForCategory(slug),
  ]);

  if (!categoryResult.ok) {
    // The fix. Anything that is not a real section is not a page — this is
    // the root catch-all, so without it every unmatched path on the domain
    // renders as an indexable section front.
    if (categoryResult.reason === 'not-found') notFound();

    // Unreachable backend. We cannot confirm the section exists, so we do not
    // print its slug as a headline and we do not 404 it either: the URL stays
    // valid and the next crawl gets the real page.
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

  const category = categoryResult.data;
  const name = categoryName(category, locale, slug);
  const subsections = category.children ?? [];

  const tags = (orEmpty(tagsResult) as TagWithCount[]).filter(
    (tag) => (tag._count?.articleTags ?? 0) > 0,
  );

  // The filter is honoured only for a tag this section actually carries.
  // `?tag=` is user input arriving on the site's root catch-all, and an
  // unvalidated value ran a site-wide tag query whose results were then
  // printed under this section's masthead — `/politics?tag=recipes` listed
  // recipes beneath a "Politics" h1, and the breadcrumb named no tag at all
  // because this same lookup had already failed to find one.
  const activeTagRecord = tags.find((tag) => tag.slug === activeTag);
  const appliedTag = activeTagRecord?.slug;

  // Still not a true intersection: the upstream tag query is not scoped to a
  // category, so a tag shared with another section pulls that section's
  // stories in. Closing it needs a combined category+tag filter in news-api.
  const articlesResult = appliedTag
    ? await getArticlesByTag(appliedTag, PER_PAGE, page)
    : await getArticlesByCategory(slug, PER_PAGE, page);

  const articles = orEmpty(articlesResult);
  const { totalPages } = articlesResult.ok
    ? paginationMeta(articlesResult.meta)
    : { totalPages: 0 };

  // An empty page beyond the first is not a page — without this, a crawler
  // walking `?page=` produces an unbounded run of near-identical thin URLs.
  if (page > 1 && articlesResult.ok && articles.length === 0) {
    notFound();
  }

  // The editorial layout only makes sense on an unfiltered first page; a
  // filtered result is a list, and dressing item one as a lead misrepresents it.
  const featured = page === 1 && !appliedTag;
  const lead: Article | undefined = featured ? articles[0] : undefined;
  const rail = featured ? articles.slice(1, 5) : [];
  const grid = featured ? articles.slice(5) : articles;

  return (
    <>
      <SiteHeader locale={locale} />

      <main id="main" className="mx-auto max-w-shell px-4 pb-section lg:px-6">
        {/* ── Section masthead ─────────────────────────────────────── */}
        <header className="border-b border-line pb-6 pt-6 lg:pt-8">
          <Breadcrumb
            className="mb-4"
            items={
              activeTagRecord
                ? [
                    { label: name, href: `/${slug}` },
                    { label: tagName(activeTagRecord, locale) },
                  ]
                : [{ label: name }]
            }
          />

          <h1 className="text-balance font-bn-display text-head-lg font-bold text-content sm:text-head-xl">
            {name}
          </h1>

          {/* The other language's name, as a quiet subtitle — this is a
              bilingual masthead, not a translation of one. */}
          {locale === 'bn' && category?.nameEn && (
            <p className="mt-1.5 text-label-sm uppercase tracking-wide text-content-muted">
              {category.nameEn}
            </p>
          )}

          {subsections.length > 0 && (
            <nav
              aria-label={tSection('subsections')}
              className="mt-5 flex flex-wrap gap-x-5 gap-y-2"
            >
              {subsections.map((child) => (
                <Link
                  key={child.id}
                  href={`/${child.slug}`}
                  className="text-body-sm font-medium text-content-secondary transition-colors duration-fast ease-out hover:text-content-accent"
                >
                  {categoryName(child, locale, child.slug)}
                </Link>
              ))}
            </nav>
          )}
        </header>

        {/* ── Topic filter ─────────────────────────────────────────────
            Links, not buttons: filtering changes what the page shows, so it
            gets its own URL, survives Back, and can be shared. */}
        {tags.length > 0 && (
          <nav
            aria-label={tSection('topics')}
            className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0"
          >
            <FilterChip href={`/${slug}`} active={!appliedTag}>
              {tSection('allStories')}
            </FilterChip>
            {tags.map((tag) => (
              <FilterChip
                key={tag.id}
                href={listingHref(`/${slug}`, 1, { tag: tag.slug })}
                active={tag.slug === appliedTag}
              >
                {tagName(tag, locale)}
              </FilterChip>
            ))}
          </nav>
        )}

        {/* ── Stories ──────────────────────────────────────────────── */}
        <div className="mt-8">
          {!articlesResult.ok ? (
            <UnavailableNotice />
          ) : articles.length === 0 ? (
            <EmptyNotice
              message={appliedTag ? t('emptyTag') : t('emptyCategory')}
              action={
                appliedTag ? (
                  <Link
                    href={`/${slug}`}
                    className="text-body-sm font-semibold text-content-accent"
                  >
                    {tSection('allStories')}
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              {lead && (
                <section className="mb-12 grid gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-7 xl:col-span-8">
                    <ArticleCard
                      article={lead}
                      locale={locale}
                      variant="overlay"
                      size="lg"
                      showDeck
                      // The one image above the fold on this page.
                      priority
                      imageSizes="(max-width: 1024px) 100vw, 66vw"
                      className="h-full min-h-[22rem] lg:min-h-[28rem]"
                    />
                  </div>

                  {rail.length > 0 && (
                    <div className="flex flex-col divide-y divide-line lg:col-span-5 xl:col-span-4">
                      {rail.map((item) => (
                        <ArticleCard
                          key={item.id}
                          article={item}
                          locale={locale}
                          variant="inline"
                          size="sm"
                          className="py-4 first:pt-0 last:pb-0"
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {grid.length > 0 && (
                <section>
                  <SectionHeading>
                    {activeTagRecord
                      ? tSection('taggedWith', {
                          tag: tagName(activeTagRecord, locale),
                        })
                      : tSection('moreStories')}
                  </SectionHeading>

                  <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {grid.map((item) => (
                      <ArticleCard
                        key={item.id}
                        article={item}
                        locale={locale}
                        size="sm"
                        showDeck
                        imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      />
                    ))}
                  </div>
                </section>
              )}

              <Pagination
                basePath={`/${slug}`}
                page={page}
                totalPages={totalPages}
                locale={locale}
                extraParams={{ tag: appliedTag }}
              />
            </>
          )}
        </div>
      </main>

      <SiteFooter locale={locale} />
    </>
  );
}

/** A filter as a link. `aria-current` is what tells a screen reader which one is on. */
function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`pressable shrink-0 whitespace-nowrap rounded-sm border px-3.5 py-1.5 text-body-sm font-medium transition-colors duration-fast ease-out ${
        active
          ? 'border-accent bg-accent text-accent-contrast'
          : 'border-line text-content-secondary hover:border-line-strong hover:text-content'
      }`}
    >
      {children}
    </Link>
  );
}
