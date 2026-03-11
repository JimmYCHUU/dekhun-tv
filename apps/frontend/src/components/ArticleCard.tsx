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

/** Standard article card for homepage & category pages */
export default function ArticleCard({
  article,
  size = 'default',
  variant = 'default',
}: {
  article: Article;
  size?: 'default' | 'small';
  variant?: 'default' | 'bento';
}) {
  const { lang, articleTitle } = useLanguage();
  const href = `/${article.category?.slug ?? 'news'}/${article.slug}`;
  const isSmall = size === 'small';
  const isBento = variant === 'bento';

  const categoryName = article.category
    ? lang === 'en'
      ? (article.category.nameEn ?? article.category.nameBn)
      : article.category.nameBn
    : '';

  if (isBento) {
    return (
      <article className="group">
        <Link
          href={href}
          className="flex flex-col bg-white rounded-xl border border-subtle overflow-hidden hover:shadow-lg transition-shadow h-full"
        >
          {/* Image */}
          {article.featuredImageUrl && (
            <div className="relative aspect-[16/10] overflow-hidden bg-subtle">
              <Image
                src={article.featuredImageUrl}
                alt={articleTitle(article.titleBn, article.titleEn)}
                fill
                className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                sizes="(max-width: 768px) 100vw, 33vw"
                unoptimized
              />
            </div>
          )}
          {/* Content */}
          <div className="flex flex-col flex-1 p-4">
            <div className="flex items-center justify-between mb-2">
              {article.category && (
                <span className="text-[11px] font-bold text-brand uppercase tracking-wider font-ui">
                  {categoryName}
                </span>
              )}
              <span className="text-[11px] text-ink/40 font-ui whitespace-nowrap">
                {timeAgo(article.publishedAt ?? article.createdAt, lang)}
              </span>
            </div>
            <h3 className="font-bn-serif text-base font-bold text-ink leading-snug group-hover:text-brand transition line-clamp-2 mb-2">
              {article.isBreaking && (
                <span className="inline-block w-2 h-2 bg-red-500 rounded-full mr-1.5 animate-pulse align-middle" />
              )}
              {articleTitle(article.titleBn, article.titleEn)}
            </h3>
            {article.subHeadline && (
              <p className="text-xs text-ink/50 font-bn-sans line-clamp-2">
                {article.subHeadline}
              </p>
            )}
          </div>
        </Link>
      </article>
    );
  }

  return (
    <article className="group">
      <Link href={href} className="block">
        {/* Image */}
        {article.featuredImageUrl && (
          <div
            className={`relative overflow-hidden rounded-lg bg-subtle ${
              isSmall ? 'aspect-[16/10]' : 'aspect-video'
            } mb-3`}
          >
            <Image
              src={article.featuredImageUrl}
              alt={articleTitle(article.titleBn, article.titleEn)}
              fill
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              sizes={isSmall ? '(max-width: 768px) 50vw, 25vw' : '(max-width: 768px) 100vw, 50vw'}
              unoptimized
            />
          </div>
        )}

        {/* Category badge */}
        {article.category && (
          <span className="inline-block text-[11px] font-semibold text-brand uppercase tracking-wider mb-1.5 font-ui">
            {categoryName}
          </span>
        )}

        {/* Headline */}
        <h3
          className={`font-bn-serif font-bold text-ink leading-snug transition-colors group-hover:text-brand ${
            isSmall ? 'text-base line-clamp-2' : 'text-lg sm:text-xl line-clamp-3'
          }`}
        >
          {article.isBreaking && (
            <span className="inline-block w-2 h-2 bg-red-500 rounded-full mr-1.5 animate-pulse align-middle" />
          )}
          {articleTitle(article.titleBn, article.titleEn)}
        </h3>

        {/* Meta */}
        <div className="flex items-center gap-2 mt-2 text-xs text-ink/50 font-ui">
          {article.author && <span>{article.author.name}</span>}
          {article.publishedAt && (
            <>
              <span>·</span>
              <time dateTime={article.publishedAt}>
                {timeAgo(article.publishedAt, lang)}
              </time>
            </>
          )}
        </div>
      </Link>
    </article>
  );
}
