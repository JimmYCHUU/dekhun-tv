'use client';

import Link from 'next/link';
import Image from 'next/image';
import type { Article } from '@/lib/types';
import { useLanguage } from '@/lib/language-context';

export default function MostReadSidebar({ articles }: { articles: Article[] }) {
  const { lang, t, articleTitle } = useLanguage();

  if (articles.length === 0) return null;

  return (
    <div className="bg-white rounded-xl border border-subtle overflow-hidden">
      <h3 className="font-bn-serif text-lg font-bold text-ink px-5 pt-5 pb-3 border-b-2 border-brand">
        {t('most_read')}
      </h3>
      <div className="divide-y divide-subtle">
        {articles.map((article, idx) => (
          <Link
            key={article.id}
            href={`/${article.category?.slug ?? 'news'}/${article.slug}`}
            className="group flex gap-3 px-4 py-3 hover:bg-subtle/30 transition"
          >
            {/* Thumbnail */}
            {article.featuredImageUrl ? (
              <div className="shrink-0 relative w-20 h-14 rounded-lg overflow-hidden bg-subtle">
                <Image
                  src={article.featuredImageUrl}
                  alt={articleTitle(article.titleBn, article.titleEn)}
                  fill
                  className="object-cover"
                  sizes="80px"
                  unoptimized
                />
                {/* Rank badge */}
                <span className="absolute top-0.5 left-0.5 w-5 h-5 rounded bg-brand text-white flex items-center justify-center text-[10px] font-bold font-ui">
                  {idx + 1}
                </span>
              </div>
            ) : (
              <span className="shrink-0 w-8 h-8 rounded-full bg-brand-pale text-brand-dark flex items-center justify-center text-sm font-bold font-ui">
                {idx + 1}
              </span>
            )}
            {/* Text */}
            <div className="flex-1 min-w-0">
              {article.category && (
                <span className="text-[10px] font-bold text-brand font-ui block mb-0.5">
                  {lang === 'en' ? (article.category.nameEn ?? article.category.nameBn) : article.category.nameBn}
                </span>
              )}
              <p className="font-bn-sans text-sm font-medium text-ink leading-snug group-hover:text-brand transition line-clamp-2">
                {articleTitle(article.titleBn, article.titleEn)}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
