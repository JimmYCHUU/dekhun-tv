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

export default function HeroSection({
  hero,
  secondaryArticles,
}: {
  hero: Article | null;
  secondaryArticles: Article[];
}) {
  const { lang, articleTitle } = useLanguage();

  if (!hero && secondaryArticles.length === 0) return null;

  const categoryName = (a: Article) =>
    a.category
      ? lang === 'en'
        ? (a.category.nameEn ?? a.category.nameBn)
        : a.category.nameBn
      : '';

  return (
    <section className="mb-8">
      {/* ── Dark Hero Banner with overlay text ─────────── */}
      {hero && (
        <Link
          href={`/${hero.category?.slug ?? 'news'}/${hero.slug}`}
          className="group relative block w-full aspect-[21/9] md:aspect-[21/8] rounded-2xl overflow-hidden mb-5 bg-ink"
        >
          {hero.featuredImageUrl && (
            <Image
              src={hero.featuredImageUrl}
              alt={articleTitle(hero.titleBn, hero.titleEn)}
              fill
              className="object-cover transition-transform duration-700 group-hover:scale-[1.02]"
              sizes="100vw"
              priority
              unoptimized
            />
          )}
          {/* Gradient overlay */}
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

          {/* Content */}
          <div className="absolute bottom-0 left-0 right-0 md:right-1/3 p-6 md:p-10">
            {hero.category && (
              <span className="inline-block px-3 py-1 bg-brand text-white text-[11px] font-bold rounded font-ui mb-3 uppercase tracking-wider">
                {categoryName(hero)}
              </span>
            )}
            <h1 className="font-bn-serif text-2xl sm:text-3xl md:text-4xl font-bold text-white leading-snug group-hover:text-brand-pale transition line-clamp-3 mb-3">
              {articleTitle(hero.titleBn, hero.titleEn)}
            </h1>
            {hero.subHeadline && (
              <p className="text-white/70 text-sm md:text-base line-clamp-2 font-bn-sans max-w-2xl">
                {hero.subHeadline}
              </p>
            )}
          </div>
        </Link>
      )}

      {/* ── Bento Grid — 3 equal cards ────────────────── */}
      {secondaryArticles.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {secondaryArticles.map((article) => (
            <Link
              key={article.id}
              href={`/${article.category?.slug ?? 'news'}/${article.slug}`}
              className="group relative flex flex-col bg-white rounded-xl border border-subtle overflow-hidden hover:shadow-lg transition-shadow"
            >
              {/* Thumbnail */}
              {article.featuredImageUrl && (
                <div className="relative aspect-[16/9] overflow-hidden bg-subtle">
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
              {/* Text */}
              <div className="flex flex-col flex-1 p-4">
                <div className="flex items-center justify-between mb-2">
                  {article.category && (
                    <span className="text-[11px] font-bold text-brand uppercase tracking-wider font-ui">
                      {categoryName(article)}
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
                  <p className="text-sm text-ink/60 font-bn-sans line-clamp-2">
                    {article.subHeadline}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
