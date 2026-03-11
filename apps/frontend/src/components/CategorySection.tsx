'use client';

import Link from 'next/link';
import Image from 'next/image';
import type { Article } from '@/lib/types';
import { useLanguage } from '@/lib/language-context';

function timeAgo(dateStr: string | undefined, lang: string): string {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return lang === 'en' ? 'Just now' : 'এইমাত্র';
  if (mins < 60) return lang === 'en' ? `${mins} min ago` : `${mins} মিনিট আগে`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'en' ? `${hrs} hour${hrs > 1 ? 's' : ''} ago` : `${hrs} ঘণ্টা আগে`;
  const days = Math.floor(hrs / 24);
  return lang === 'en' ? `${days} day${days > 1 ? 's' : ''} ago` : `${days} দিন আগে`;
}

export default function CategorySection({
  slug,
  articles,
}: {
  slug: string;
  articles: Article[];
}) {
  const { lang, t, articleTitle } = useLanguage();

  if (articles.length === 0) return null;

  const categoryName = (a: Article) =>
    a.category
      ? lang === 'en'
        ? (a.category.nameEn ?? a.category.nameBn)
        : a.category.nameBn
      : '';

  const featured = articles[0];
  const rest = articles.slice(1, 4);

  return (
    <section className="mb-10">
      {/* Section header with red accent line */}
      <div className="border-b-2 border-brand mb-5">
        <div className="flex items-center justify-between pb-2">
          <h2 className="font-bn-serif text-xl font-bold text-ink">
            {t(slug)}
          </h2>
          <Link
            href={`/${slug}`}
            className="text-sm font-medium text-brand hover:text-brand-dark transition font-ui"
          >
            {t('see_all')} →
          </Link>
        </div>
      </div>

      {/* Bento: Large featured left + list of small items right */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Featured article — large card */}
        <div className="lg:col-span-3">
          <Link
            href={`/${featured.category?.slug ?? 'news'}/${featured.slug}`}
            className="group block"
          >
            {featured.featuredImageUrl && (
              <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-subtle mb-3">
                <Image
                  src={featured.featuredImageUrl}
                  alt={articleTitle(featured.titleBn, featured.titleEn)}
                  fill
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                  sizes="(max-width: 1024px) 100vw, 60vw"
                  unoptimized
                />
                {/* Category + subcategory overlay */}
                <div className="absolute top-3 left-3 flex gap-1.5">
                  {featured.category && (
                    <span className="px-2.5 py-0.5 bg-brand text-white text-[11px] font-bold rounded font-ui">
                      {categoryName(featured)}
                    </span>
                  )}
                </div>
              </div>
            )}
            <h3 className="font-bn-serif text-xl md:text-2xl font-bold text-ink leading-snug group-hover:text-brand transition line-clamp-2 mb-2">
              {articleTitle(featured.titleBn, featured.titleEn)}
            </h3>
            {featured.subHeadline && (
              <p className="text-sm text-ink/60 font-bn-sans line-clamp-2 mb-2">
                {featured.subHeadline}
              </p>
            )}
            <span className="text-xs text-ink/40 font-ui">
              {timeAgo(featured.publishedAt ?? featured.createdAt, lang)}
            </span>
          </Link>
        </div>

        {/* Right column — stacked list items with thumbnails */}
        <div className="lg:col-span-2 flex flex-col divide-y divide-subtle">
          {rest.map((article) => (
            <Link
              key={article.id}
              href={`/${article.category?.slug ?? 'news'}/${article.slug}`}
              className="group flex gap-4 py-4 first:pt-0 last:pb-0"
            >
              {/* Text */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1.5">
                  {article.category && (
                    <span className="text-[11px] font-bold text-brand font-ui">
                      {categoryName(article)}
                    </span>
                  )}
                </div>
                <h4 className="font-bn-serif text-base font-bold text-ink leading-snug group-hover:text-brand transition line-clamp-2 mb-1.5">
                  {articleTitle(article.titleBn, article.titleEn)}
                </h4>
                {article.subHeadline && (
                  <p className="text-xs text-ink/50 font-bn-sans line-clamp-2 mb-1">
                    {article.subHeadline}
                  </p>
                )}
                <span className="text-[11px] text-ink/40 font-ui">
                  {timeAgo(article.publishedAt ?? article.createdAt, lang)}
                </span>
              </div>
              {/* Thumbnail */}
              {article.featuredImageUrl && (
                <div className="shrink-0 relative w-28 h-20 rounded-lg overflow-hidden bg-subtle">
                  <Image
                    src={article.featuredImageUrl}
                    alt={articleTitle(article.titleBn, article.titleEn)}
                    fill
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                    sizes="112px"
                    unoptimized
                  />
                </div>
              )}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
