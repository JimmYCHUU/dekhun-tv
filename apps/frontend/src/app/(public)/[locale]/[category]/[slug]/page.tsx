import { notFound } from 'next/navigation';
import Image from 'next/image';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import ArticleCard from '@/components/ArticleCard';
import ShareButtons from '@/components/ShareButtons';
import { getArticle, getArticlesByCategory, orEmpty } from '@/lib/news-api';
import { formatDateTime, readingTimeMinutes, toISO } from '@/lib/format';
import { renderTipTapJson } from '@/lib/tiptap-renderer';
import { localeTags, type Locale } from '@/i18n/routing';
import Lattice from '@/components/layout/Lattice';
import {
  Breadcrumb,
  UnavailableNotice,
  absoluteUrl,
  localePath,
  siteOrigin,
} from '../_listing';
import type { Article } from '@/lib/types';

/**
 * The article page.
 *
 * Three things were structurally wrong here and all three are SEO-fatal for a
 * news site:
 *
 *  1. A failed upstream request became `null` became `notFound()`. A 429 or a
 *     timeout served as a hard 404 removes a live story from Google's index.
 *     `unavailable` now renders a degraded page at the same URL.
 *  2. `bodyEn` was never rendered. Switching the site to English changed the
 *     chrome and left the article in Bengali.
 *  3. The metadata was Bengali-only, with no hreflang, so the English half of
 *     a bilingual outlet was invisible to search.
 */

interface PageProps {
  params: Promise<{ locale: string; category: string; slug: string }>;
}

/** Title, deck, description and body, each in the reader's language. */
function localised(article: Article, locale: Locale) {
  const en = locale === 'en';
  return {
    title: en && article.titleEn ? article.titleEn : article.titleBn,
    deck:
      en && article.subHeadlineEn ? article.subHeadlineEn : article.subHeadline,
    // Which language each block *actually* rendered in, so `lang` can be set on
    // the element rather than inherited from the page. On `/en` a story filed
    // without English fields still renders Bengali type, and the type scale's
    // `:lang(bn)` metrics — looser leading, no negative tracking — only apply
    // if the element says so. `letter-spacing` inherits, so getting this wrong
    // leaks Latin tracking into Bengali headlines.
    titleLang: (en && article.titleEn ? 'en' : 'bn') as 'bn' | 'en',
    deckLang: (en && article.subHeadlineEn ? 'en' : 'bn') as 'bn' | 'en',
    bodyLang: (en && article.bodyEn ? 'en' : 'bn') as 'bn' | 'en',
    seoTitle: en
      ? (article.seoTitleEn ?? article.titleEn ?? article.titleBn)
      : (article.seoTitle ?? article.titleBn),
    // The English chain ends on the Bengali title, not on `titleEn`: a story
    // filed without any English fields still renders (the headline falls back
    // the same way), and stopping at `titleEn` left those pages with no meta
    // description at all rather than with a Bengali one.
    seoDescription: en
      ? (article.seoDescriptionEn ??
        article.subHeadlineEn ??
        article.titleEn ??
        article.titleBn)
      : (article.seoDescription ?? article.subHeadline ?? article.titleBn),
    body: en && article.bodyEn ? article.bodyEn : article.bodyBn,
    imageAlt: en
      ? (article.featuredImageAltEn ?? article.featuredImageAltBn)
      : article.featuredImageAltBn,
    imageCaption: en
      ? (article.featuredImageCaptionEn ?? article.featuredImageCaptionBn)
      : article.featuredImageCaptionBn,
    categoryName: en
      ? (article.category?.nameEn ?? article.category?.nameBn)
      : article.category?.nameBn,
  };
}

/** Words in the rendered body, for a locale-aware reading estimate. */
function wordCount(html: string): number {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * JSON-LD is injected as raw text, so a `</script>` inside any field would end
 * the block early and everything after it becomes executable markup.
 */
function serialiseJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** Seconds to the ISO-8601 duration schema.org expects, e.g. PT4M12S. */
function isoDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `PT${minutes > 0 ? `${minutes}M` : ''}${rest}S`;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale: rawLocale, category, slug } = await params;
  const locale = rawLocale as Locale;
  const result = await getArticle(slug);

  // No canonical, no hreflang and no OpenGraph for content we could not read:
  // pointing a crawler at a page we cannot describe is worse than saying
  // nothing. The page itself still renders and still returns 200.
  if (!result.ok) {
    const t = await getTranslations({ locale, namespace: 'error' });
    return {
      title: result.reason === 'not-found' ? t('notFoundTitle') : t('title'),
    };
  }

  const article = result.data;
  const { seoTitle, seoDescription, title, imageAlt } = localised(
    article,
    locale,
  );

  const categorySlug = article.category?.slug ?? category;
  const path = `/${categorySlug}/${slug}`;
  const canonical = localePath(locale, path);
  const url = `${siteOrigin()}${canonical}`;

  const image = article.featuredImageUrl
    ? absoluteUrl(article.featuredImageUrl)
    : absoluteUrl('/og-default.png');

  return {
    title: seoTitle,
    description: seoDescription,

    alternates: {
      canonical,
      // Without hreflang the two translations of a story compete as duplicates
      // and one of them is dropped.
      languages: {
        bn: localePath('bn', path),
        en: localePath('en', path),
        'x-default': localePath('bn', path),
      },
    },

    openGraph: {
      type: 'article',
      title,
      description: seoDescription,
      url,
      locale: localeTags[locale],
      publishedTime: article.publishedAt ?? article.createdAt,
      modifiedTime: article.updatedAt,
      section: article.category?.nameEn ?? article.category?.nameBn,
      tags: article.articleTags?.map(({ tag }) => tag.nameBn),
      authors: article.author?.name ? [article.author.name] : undefined,
      // Absolute: a relative og:image is dropped by most crawlers and every
      // messaging app, which is where a news link actually gets shared.
      images: [{ url: image, width: 1200, height: 630, alt: imageAlt ?? title }],
    },

    twitter: {
      card: 'summary_large_image',
      title,
      description: seoDescription,
      images: [image],
    },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { locale: rawLocale, category, slug } = await params;
  const locale = rawLocale as Locale;
  setRequestLocale(locale);

  const [t, tArticle, tBreaking, result] = await Promise.all([
    getTranslations('error'),
    getTranslations('article'),
    getTranslations('breaking'),
    getArticle(slug),
  ]);

  if (!result.ok) {
    if (result.reason === 'not-found') notFound();

    // Degraded, at the correct URL, with a 200. See the note in generateMetadata.
    return (
      <>
        <SiteHeader locale={locale} />
        <main id="main" className="shell py-section">
          <h1 className="sr-only">{t('title')}</h1>
          <UnavailableNotice />
        </main>
        <SiteFooter locale={locale} />
      </>
    );
  }

  const article = result.data;
  const categorySlug = article.category?.slug ?? category;

  // One story, one URL. Serving it under any category segment that happens to
  // be in the path mints a duplicate for every section on the site.
  if (article.category?.slug && article.category.slug !== category) {
    notFound();
  }

  const l = localised(article, locale);
  const bodyHtml = renderTipTapJson(
    l.body as unknown as Parameters<typeof renderTipTapJson>[0],
  );
  const minutes = readingTimeMinutes(wordCount(bodyHtml), locale);

  const relatedResult = await getArticlesByCategory(categorySlug, 5);
  const related = orEmpty(relatedResult)
    .filter((a) => a.id !== article.id)
    .slice(0, 4);

  const path = `/${categorySlug}/${slug}`;
  const url = `${siteOrigin()}${localePath(locale, path)}`;
  const publishedAt = article.publishedAt ?? article.createdAt;
  const tags = article.articleTags?.map(({ tag }) => tag) ?? [];

  /** Ten minutes: below that an "update" is an editor fixing a typo. */
  const wasUpdated =
    new Date(article.updatedAt).getTime() - new Date(publishedAt).getTime() >
    600_000;

  return (
    <>
      <ArticleJsonLd article={article} locale={locale} url={url} path={path} />
      <SiteHeader locale={locale} />

      <main id="main">
        {/* The story sits in a ruled two-column lattice rather than a centred
            block. Centring a 42rem column inside a full-width page leaves the
            whole right-hand side empty, which is the layout the redesign
            exists to remove; the reading measure belongs to the *column*, not
            to the page. */}
        <article className="shell pb-section">
          <Lattice ruled className="pt-6 lg:pt-10">
            <div className="lg:col-span-8">
          {/* ── Masthead of the story ───────────────────────────────────
              Held to an editorial measure so the headline breaks where an
              editor would break it, not where a 1900px viewport happens to. */}
          <div className="max-w-[46rem]">
            <Breadcrumb
              className="mb-6"
              items={[
                {
                  label: l.categoryName ?? categorySlug,
                  href: `/${categorySlug}`,
                },
                { label: l.title },
              ]}
            />

            {article.isBreaking && (
              <p className="mb-3 inline-flex items-center gap-2 text-label-sm font-bold uppercase text-live">
                <span
                  className="size-2 rounded-full bg-live motion-safe:animate-tally-pulse"
                  aria-hidden="true"
                />
                {tBreaking('label')}
              </p>
            )}

            <h1
              lang={l.titleLang}
              className="text-balance font-bn-display text-head-xl font-bold text-content sm:text-display-sm"
            >
              {l.title}
            </h1>

            {l.deck && (
              <p
                lang={l.deckLang}
                className="mt-4 max-w-measure text-pretty text-lede text-content-secondary"
              >
                {l.deck}
              </p>
            )}

            {/* ── Byline ─────────────────────────────────────────────── */}
            <div className="mt-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-y border-line py-4">
              <div className="flex items-center gap-3">
                {article.author?.avatarUrl ? (
                  <Image
                    src={article.author.avatarUrl}
                    alt=""
                    width={40}
                    height={40}
                    sizes="40px"
                    className="size-10 rounded-full object-cover"
                  />
                ) : (
                  <span
                    className="grid size-10 place-items-center rounded-full bg-surface-accent text-body-sm font-bold text-content-accent"
                    aria-hidden="true"
                  >
                    {article.author?.name?.charAt(0) ?? '·'}
                  </span>
                )}

                <div className="min-w-0">
                  {article.author?.name && (
                    <p className="text-body-sm font-semibold text-content">
                      <span className="text-content-muted">
                        {tArticle('by')}{' '}
                      </span>
                      {article.author.name}
                    </p>
                  )}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-label-sm text-content-muted">
                    <time dateTime={toISO(publishedAt)}>
                      {tArticle('publishedOn', {
                        date: formatDateTime(publishedAt, locale),
                      })}
                    </time>
                    <span aria-hidden="true">·</span>
                    <span>{tArticle('readingTime', { minutes })}</span>
                  </p>
                  {/* Only when the story actually changed after publication —
                      a save that moves `updatedAt` by seconds is not an
                      update the reader needs to be told about. */}
                  {wasUpdated && (
                    <p className="mt-0.5 text-label-sm text-content-muted">
                      <time dateTime={toISO(article.updatedAt)}>
                        {tArticle('updatedOn', {
                          date: formatDateTime(article.updatedAt, locale),
                        })}
                      </time>
                    </p>
                  )}
                </div>
              </div>

              <ShareButtons url={url} title={l.title} />
            </div>
          </div>

          {/* ── Lead image ─────────────────────────────────────────────
              Wider than the text column: the photograph is the one element
              on the page that earns the extra width. */}
          {article.featuredImageUrl && (
            <figure className="mt-8">
              <div className="relative aspect-[16/9] overflow-hidden rounded-md bg-surface-sunken">
                <Image
                  src={article.featuredImageUrl}
                  alt={l.imageAlt ?? ''}
                  fill
                  sizes="(max-width: 1024px) 100vw, 62vw"
                  // The only priority image on this page — it is the LCP
                  // element on every article that has one.
                  priority
                  className="object-cover"
                />
              </div>
              {(l.imageCaption || article.featuredImageCredit) && (
                <figcaption className="mt-2.5 flex flex-wrap gap-x-2 text-meta text-content-muted">
                  {l.imageCaption && <span>{l.imageCaption}</span>}
                  {article.featuredImageCredit && (
                    <span className="text-content-muted/80">
                      {tArticle('photoCredit', {
                        credit: article.featuredImageCredit,
                      })}
                    </span>
                  )}
                </figcaption>
              )}
            </figure>
          )}

          {/* ── Body ───────────────────────────────────────────────────
              `.article-body` owns the measure, the leading and the heading
              rhythm; it is the reading surface and nothing here overrides it. */}
          {/* One width for the whole reading column — headline, byline, prose,
              tags and the rules between them. `.article-body` narrows the
              prose itself to the --measure token inside it. */}
          <div className="mt-10 max-w-[46rem]">
            <div
              lang={l.bodyLang}
              className="article-body text-pretty"
              // Sanitised at the renderer: every URL passes an allowlist and
              // every text node is escaped before it reaches this string.
              dangerouslySetInnerHTML={{ __html: bodyHtml }}
            />

            {/* ── Tags ─────────────────────────────────────────────── */}
            {tags.length > 0 && (
              <div className="mt-12 border-t border-line pt-6">
                <h2 className="text-label-sm font-semibold uppercase text-content-muted">
                  {tArticle('tags')}
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <li key={tag.id}>
                      <Link
                        href={`/tag/${tag.slug}`}
                        className="pressable inline-flex rounded-sm border border-line px-3 py-1.5 text-body-sm text-content-secondary transition-colors duration-fast ease-out hover:border-line-strong hover:text-content"
                      >
                        {locale === 'en' ? (tag.nameEn ?? tag.nameBn) : tag.nameBn}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* ── Foot of the story ────────────────────────────────── */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
              <ShareButtons url={url} title={l.title} />
              <p className="text-label-sm text-content-muted" data-numeric>
                {tArticle('views', { count: article.viewsCount })}
              </p>
            </div>
          </div>
            </div>

            {/* ── Related ────────────────────────────────────────────────
                A rail beside the story rather than a band beneath it. On a
                full-width page the right-hand column is there whether it is
                used or not; putting the next stories in it means a reader who
                reaches the end of a paragraph can already see where to go
                next, instead of scrolling past the footer to find out.

                Sticky, because the rail is shorter than the story it sits
                beside — without it the column is empty for most of the scroll.
                `top` clears the sticky masthead. */}
            {related.length > 0 && (
              <aside
                className="lg:col-span-4"
                aria-labelledby="related-heading"
              >
                <div className="lg:sticky lg:top-32">
                  <h2
                    id="related-heading"
                    className="rule-section pt-4 font-bn-display text-head-sm font-bold text-content"
                  >
                    {tArticle('related')}
                  </h2>

                  <ol className="rules-y mt-6">
                    {related.map((item) => (
                      <li key={item.id}>
                        <ArticleCard
                          article={item}
                          locale={locale}
                          variant="inline"
                          size="sm"
                        />
                      </li>
                    ))}
                  </ol>

                  <Link
                    href={`/${categorySlug}`}
                    className="dateline mt-6 inline-block transition-colors duration-fast ease-out hover:text-content-accent"
                  >
                    {tArticle('seeAll')}
                  </Link>
                </div>
              </aside>
            )}
          </Lattice>
        </article>
      </main>

      <SiteFooter locale={locale} />
    </>
  );
}

/**
 * Structured data.
 *
 * This is what gates Google News rich results, so the shape matters more than
 * the markup around it. The previous version was missing `inLanguage`, emitted
 * a bare string for `image`, had no `articleSection`, and never described the
 * video even on video stories.
 */
function ArticleJsonLd({
  article,
  locale,
  url,
  path,
}: {
  article: Article;
  locale: Locale;
  url: string;
  path: string;
}) {
  const l = localised(article, locale);
  const origin = siteOrigin();
  const published = article.publishedAt ?? article.createdAt;
  const image = article.featuredImageUrl
    ? absoluteUrl(article.featuredImageUrl)
    : absoluteUrl('/og-default.png');

  const publisher = {
    '@type': 'Organization',
    name: 'Dekhun TV',
    url: origin,
    logo: {
      '@type': 'ImageObject',
      url: absoluteUrl('/logo.png'),
      width: 512,
      height: 512,
    },
  };

  const newsArticle = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: l.title,
    alternativeHeadline: article.titleEn && locale === 'bn' ? article.titleEn : undefined,
    description: l.seoDescription,
    image: [image],
    datePublished: published,
    dateModified: article.updatedAt ?? published,
    inLanguage: localeTags[locale],
    articleSection: l.categoryName,
    keywords: article.articleTags?.map(({ tag }) => tag.nameBn).join(', ') || undefined,
    author: {
      '@type': 'Person',
      name: article.author?.name ?? 'Dekhun TV',
    },
    publisher,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    isAccessibleForFree: true,
  };

  const video = article.videoUrl
    ? {
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: l.title,
        description: l.seoDescription,
        thumbnailUrl: [
          absoluteUrl(article.videoThumbnailUrl ?? article.featuredImageUrl ?? '/og-default.png'),
        ],
        uploadDate: published,
        contentUrl: absoluteUrl(article.videoUrl),
        duration: article.videoDurationSec
          ? isoDuration(article.videoDurationSec)
          : undefined,
        inLanguage: localeTags[locale],
        publisher,
      }
    : null;

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Dekhun TV',
        item: `${origin}${localePath(locale, '/')}`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: l.categoryName,
        item: `${origin}${localePath(locale, `/${path.split('/')[1]}`)}`,
      },
      { '@type': 'ListItem', position: 3, name: l.title, item: url },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serialiseJsonLd(newsArticle) }}
      />
      {video && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serialiseJsonLd(video) }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serialiseJsonLd(breadcrumb) }}
      />
    </>
  );
}
