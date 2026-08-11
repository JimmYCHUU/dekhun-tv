import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import ArticleCard from '@/components/ArticleCard';
import ShareButtons from '@/components/ShareButtons';
import AdSlot from '@/components/AdSlot';
import {
  renderTipTapJson,
  injectAdAfterParagraph,
  estimateReadingTime,
} from '@/lib/tiptap-renderer';
import type { Article, ApiResponse } from '@/lib/types';

const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/* ── Data fetching ──────────────────────────────────────── */
async function getArticle(slug: string): Promise<Article | null> {
  try {
    const res = await fetch(`${API}/articles/${slug}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ApiResponse<Article>;
    return json.data;
  } catch {
    return null;
  }
}

async function getRelatedArticles(
  categorySlug: string,
  excludeId: string,
): Promise<Article[]> {
  try {
    const res = await fetch(
      `${API}/articles?status=PUBLISHED&category=${categorySlug}&limit=4`,
      { cache: 'no-store' },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as ApiResponse<Article[]>;
    return (json.data ?? []).filter((a) => a.id !== excludeId);
  } catch {
    return [];
  }
}

/* ── Metadata generation ────────────────────────────────── */
interface PageProps {
  params: { category: string; slug: string };
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const article = await getArticle(params.slug);
  if (!article) return { title: 'Not Found' };

  const url = `${SITE_URL}/${params.category}/${params.slug}`;
  const description =
    article.seoDescription || article.subHeadline || article.titleBn;

  return {
    title: article.seoTitle || `${article.titleBn} — দেখুন টিভি`,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title: article.titleBn,
      description,
      url,
      type: 'article',
      publishedTime: article.publishedAt ?? article.createdAt,
      authors: article.author?.name ? [article.author.name] : undefined,
      images: article.featuredImageUrl
        ? [{ url: article.featuredImageUrl, width: 1200, height: 630 }]
        : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: article.titleBn,
      description,
      images: article.featuredImageUrl ? [article.featuredImageUrl] : undefined,
    },
  };
}

/* ── JSON-LD structured data ────────────────────────────── */
function ArticleJsonLd({ article, url }: { article: Article; url: string }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.titleBn,
    alternativeHeadline: article.titleEn || undefined,
    description:
      article.seoDescription || article.subHeadline || article.titleBn,
    image: article.featuredImageUrl || undefined,
    datePublished: article.publishedAt || article.createdAt,
    dateModified: article.updatedAt,
    url,
    author: {
      '@type': 'Person',
      name: article.author?.name,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Dekhun TV',
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/logo.png`,
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}

/* ── Page component ─────────────────────────────────────── */
export default async function ArticleDetailPage({ params }: PageProps) {
  const article = await getArticle(params.slug);
  if (!article) notFound();

  const related = await getRelatedArticles(params.category, article.id);
  const articleUrl = `${SITE_URL}/${params.category}/${params.slug}`;
  const readingTime = estimateReadingTime(
    (article.bodyBn as unknown) as Parameters<typeof estimateReadingTime>[0],
  );

  // Render body HTML
  let bodyHtml = renderTipTapJson(
    (article.bodyBn as unknown) as Parameters<typeof renderTipTapJson>[0],
  );

  // Inject in-article ad after 3rd paragraph
  const inArticleAd =
    '<div class="my-6 flex justify-center"><div class="w-full max-w-[728px] h-[90px] bg-[#F5ECE0]/50 border border-[#F5ECE0] rounded-lg flex items-center justify-center"><span class="text-xs text-[#1A1108]/20">বিজ্ঞাপন — 728x90</span></div></div>';
  bodyHtml = injectAdAfterParagraph(bodyHtml, 3, inArticleAd);

  return (
    <>
      <ArticleJsonLd article={article} url={articleUrl} />
      <SiteHeader />

      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex flex-col lg:flex-row gap-8">
          {/* Article content — 70% */}
          <article className="flex-1 min-w-0 max-w-3xl">
            {/* Category + breadcrumb */}
            <div className="flex items-center gap-2 text-sm font-ui mb-4">
              <Link href="/" className="text-ink/40 hover:text-brand transition">
                প্রচ্ছদ
              </Link>
              <span className="text-ink/20">/</span>
              <Link
                href={`/${params.category}`}
                className="text-brand font-medium hover:text-brand-dark transition"
              >
                {article.category?.nameBn ?? params.category}
              </Link>
            </div>

            {/* Headline */}
            <h1 className="font-bn-serif text-3xl sm:text-4xl font-bold text-ink leading-snug mb-3 text-balance">
              {article.titleBn}
            </h1>

            {/* Sub-headline */}
            {article.subHeadline && (
              <p className="text-lg text-ink/60 font-bn-sans mb-4 leading-relaxed">
                {article.subHeadline}
              </p>
            )}

            {/* Author + meta row */}
            <div className="flex flex-wrap items-center gap-4 mb-6 pb-6 border-b border-subtle">
              <div className="flex items-center gap-3">
                {article.author?.avatarUrl ? (
                  <Image
                    src={article.author.avatarUrl}
                    alt={article.author.name}
                    width={40}
                    height={40}
                    className="rounded-full"
                    unoptimized
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-brand-pale flex items-center justify-center text-brand-dark font-bold text-sm font-ui">
                    {article.author?.name?.charAt(0) ?? '?'}
                  </div>
                )}
                <div>
                  <p className="text-sm font-medium text-ink font-bn-sans">
                    {article.author?.name}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-ink/40 font-ui">
                    {article.publishedAt && (
                      <time dateTime={article.publishedAt}>
                        {new Date(article.publishedAt).toLocaleDateString(
                          'bn-BD',
                          {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          },
                        )}
                      </time>
                    )}
                    <span>·</span>
                    <span>{readingTime} মিনিট পড়ার সময়</span>
                  </div>
                </div>
              </div>
              <div className="ml-auto">
                <ShareButtons url={articleUrl} title={article.titleBn} />
              </div>
            </div>

            {/* Leaderboard ad below headline */}
            <AdSlot size="728x90" className="mb-6" />

            {/* Featured image */}
            {article.featuredImageUrl && (
              <div className="relative aspect-[16/9] rounded-xl overflow-hidden bg-subtle mb-8">
                <Image
                  src={article.featuredImageUrl}
                  alt={article.titleBn}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 720px"
                  priority
                  unoptimized
                />
              </div>
            )}

            {/* Article body */}
            <div
              className="article-body font-bn-sans text-[17px] leading-[1.9]"
              dangerouslySetInnerHTML={{ __html: bodyHtml }}
            />

            {/* Tags */}
            {article.articleTags && article.articleTags.length > 0 && (
              <div className="mt-8 pt-6 border-t border-subtle">
                <h4 className="text-xs text-ink/40 font-ui mb-3 uppercase tracking-wider">
                  ট্যাগ
                </h4>
                <div className="flex flex-wrap gap-2">
                  {article.articleTags.map(({ tag }) => (
                    <Link
                      key={tag.id}
                      href={`/tag/${tag.slug}`}
                      className="px-3 py-1 bg-subtle text-ink/70 text-sm rounded-full font-bn-sans hover:bg-brand hover:text-white transition-colors"
                    >
                      {tag.nameBn}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Share bottom */}
            <div className="mt-8 pt-6 border-t border-subtle flex items-center justify-between">
              <ShareButtons url={articleUrl} title={article.titleBn} />
              <span className="text-xs text-ink/30 font-ui tabular-nums">
                {article.viewsCount.toLocaleString('bn-BD')} বার পঠিত
              </span>
            </div>
          </article>

          {/* Sidebar — 30% */}
          <aside className="w-full lg:w-80 shrink-0">
            <div className="lg:sticky lg:top-20 space-y-6">
              {/* Sticky ad */}
              <AdSlot size="300x600" />
            </div>
          </aside>
        </div>

        {/* Related articles */}
        {related.length > 0 && (
          <section className="mt-12 pt-8 border-t border-subtle">
            <h2 className="font-bn-serif text-xl font-bold text-ink mb-6 flex items-center gap-2">
              <span className="w-1 h-6 bg-brand rounded-full" />
              সম্পর্কিত খবর
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {related.slice(0, 4).map((r) => (
                <ArticleCard key={r.id} article={r} size="small" />
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </>
  );
}
