'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { Article, Tag } from '@/lib/types';

function timeAgo(dateStr?: string): string {
  if (!dateStr) return '';
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return 'এইমাত্র';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} মিনিট আগে`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ঘণ্টা আগে`;
  const days = Math.floor(hours / 24);
  return `${days} দিন আগে`;
}

interface TagWithCount extends Tag {
  _count?: { articleTags: number };
}

interface CategoryPageClientProps {
  categoryName: string;
  categoryNameEn?: string;
  categorySlug: string;
  tags: TagWithCount[];
  allArticles: Article[];
  totalPages: number;
  currentPage: number;
  mostRead: Article[];
}

export default function CategoryPageClient({
  categoryName,
  categoryNameEn,
  categorySlug,
  tags,
  allArticles,
  totalPages,
  currentPage,
  mostRead,
}: CategoryPageClientProps) {
  const [activeTag, setActiveTag] = useState<string | null>(null);

  // Filter articles by active tag (client-side for instant UX)
  const displayArticles = activeTag
    ? allArticles.filter((a) =>
        a.articleTags?.some((at) => at.tag.slug === activeTag),
      )
    : allArticles;

  const heroArticle = displayArticles[0];
  const sidebarArticles = displayArticles.slice(1, 5);
  const gridArticles = displayArticles.slice(5, 11);
  const listArticles = displayArticles.slice(11);

  // Only show tags with articles (subcategory threshold)
  const activeTags = tags.filter((t) => (t._count?.articleTags ?? 0) > 0);

  return (
    <main className="max-w-7xl mx-auto px-4 py-6">
      {/* ── Breadcrumb + Header ────────────────────────── */}
      <div className="mb-6">
        <div className="flex items-center gap-2 text-sm font-ui mb-2">
          <Link href="/" className="text-ink/40 hover:text-brand transition">
            প্রচ্ছদ
          </Link>
          <span className="text-ink/20">/</span>
          <span className="text-ink font-medium">{categoryName}</span>
        </div>
        <h1 className="font-bn-serif text-3xl font-bold text-ink flex items-center gap-3">
          <span className="w-1.5 h-8 bg-brand rounded-full" />
          {categoryName}
        </h1>
        {categoryNameEn && (
          <p className="text-sm text-ink/40 font-ui mt-1 ml-5">
            {categoryNameEn}
          </p>
        )}
      </div>

      {/* ── Sub-category tag tabs ──────────────────────── */}
      {activeTags.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6 border-b border-subtle pb-4">
          <button
            onClick={() => setActiveTag(null)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              activeTag === null
                ? 'bg-brand text-white shadow-sm'
                : 'bg-subtle/60 text-ink/60 hover:bg-subtle hover:text-ink'
            }`}
          >
            সব খবর
          </button>
          {activeTags.map((tag) => (
            <button
              key={tag.id}
              onClick={() => setActiveTag(tag.slug === activeTag ? null : tag.slug)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
                activeTag === tag.slug
                  ? 'bg-brand text-white shadow-sm'
                  : 'bg-subtle/60 text-ink/60 hover:bg-subtle hover:text-ink'
              }`}
            >
              {tag.nameBn}
              <span className="ml-1 text-xs opacity-70">
                ({tag._count?.articleTags ?? 0})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* ── Hero section (dark banner + sidebar list) ──── */}
      {heroArticle && (
        <section className="mb-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            {/* Main hero — 3/5 width */}
            <Link
              href={`/${categorySlug}/${heroArticle.slug}`}
              className="lg:col-span-3 relative block group rounded-xl overflow-hidden bg-ink"
            >
              <div className="aspect-[16/9] relative">
                {heroArticle.featuredImageUrl ? (
                  <Image
                    src={heroArticle.featuredImageUrl}
                    alt={heroArticle.titleBn}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                    sizes="(max-width: 768px) 100vw, 60vw"
                    priority
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-brand/20 to-ink/40" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5 lg:p-7">
                  {heroArticle.articleTags?.[0] && (
                    <span className="inline-block px-2.5 py-0.5 bg-brand text-white text-xs font-bold rounded mb-2">
                      {heroArticle.articleTags[0].tag.nameBn}
                    </span>
                  )}
                  <h2 className="font-bn-serif text-xl lg:text-2xl xl:text-3xl font-bold text-white leading-tight mb-2">
                    {heroArticle.titleBn}
                  </h2>
                  {heroArticle.subHeadline && (
                    <p className="text-white/70 text-sm lg:text-base line-clamp-2">
                      {heroArticle.subHeadline}
                    </p>
                  )}
                  <span className="text-white/50 text-xs mt-2 block">
                    {timeAgo(heroArticle.publishedAt)}
                  </span>
                </div>
              </div>
            </Link>

            {/* Sidebar articles — 2/5 width */}
            <div className="lg:col-span-2 flex flex-col gap-3">
              {sidebarArticles.map((article) => (
                <Link
                  key={article.id}
                  href={`/${categorySlug}/${article.slug}`}
                  className="flex gap-3 group bg-white rounded-lg border border-subtle/60 p-3 hover:shadow-md transition-shadow"
                >
                  <div className="w-28 h-20 shrink-0 relative rounded-md overflow-hidden">
                    {article.featuredImageUrl ? (
                      <Image
                        src={article.featuredImageUrl}
                        alt={article.titleBn}
                        fill
                        className="object-cover"
                        sizes="112px"
                      />
                    ) : (
                      <div className="w-full h-full bg-subtle" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bn-serif text-sm font-bold text-ink leading-snug line-clamp-2 group-hover:text-brand transition-colors">
                      {article.titleBn}
                    </h3>
                    <span className="text-ink/40 text-xs mt-1 block">
                      {timeAgo(article.publishedAt)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Bento grid section ─────────────────────────── */}
      {gridArticles.length > 0 && (
        <section className="mb-8">
          <div className="border-b-2 border-brand mb-5">
            <h2 className="font-bn-serif text-xl font-bold text-ink pb-2">
              {activeTag
                ? activeTags.find((t) => t.slug === activeTag)?.nameBn ?? 'সংবাদ'
                : `${categoryName} সংবাদ`}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {gridArticles.map((article) => (
              <Link
                key={article.id}
                href={`/${categorySlug}/${article.slug}`}
                className="group rounded-xl border border-subtle/60 bg-white overflow-hidden hover:shadow-lg transition-shadow"
              >
                <div className="aspect-[16/10] relative">
                  {article.featuredImageUrl ? (
                    <Image
                      src={article.featuredImageUrl}
                      alt={article.titleBn}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-300"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  ) : (
                    <div className="w-full h-full bg-subtle" />
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    {article.articleTags?.[0] && (
                      <span className="text-xs font-bold text-brand">
                        {article.articleTags[0].tag.nameBn}
                      </span>
                    )}
                    <span className="text-xs text-ink/40">
                      {timeAgo(article.publishedAt)}
                    </span>
                  </div>
                  <h3 className="font-bn-serif text-base font-bold text-ink leading-snug line-clamp-2 group-hover:text-brand transition-colors">
                    {article.titleBn}
                  </h3>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Full article list + Most Read sidebar ──────── */}
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Article list */}
        <div className="flex-1 min-w-0">
          {listArticles.length > 0 && (
            <div className="border-b-2 border-brand mb-5">
              <h2 className="font-bn-serif text-xl font-bold text-ink pb-2">
                সর্বশেষ সংবাদ
              </h2>
            </div>
          )}

          {displayArticles.length === 0 ? (
            <div className="text-center py-16 text-ink/40 font-bn-sans">
              <p className="text-lg mb-2">
                {activeTag
                  ? 'এই ট্যাগে কোনো খবর নেই।'
                  : 'এই বিভাগে এখনও কোনো খবর নেই।'}
              </p>
              {activeTag ? (
                <button
                  onClick={() => setActiveTag(null)}
                  className="text-brand hover:text-brand-dark text-sm font-medium transition"
                >
                  ← সব খবর দেখুন
                </button>
              ) : (
                <Link
                  href="/"
                  className="text-brand hover:text-brand-dark text-sm font-medium transition"
                >
                  ← হোমপেজে ফিরে যান
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-4">
                {listArticles.map((article) => (
                  <Link
                    key={article.id}
                    href={`/${categorySlug}/${article.slug}`}
                    className="flex gap-4 group hover:bg-subtle/30 rounded-lg p-2 -ml-2 transition-colors"
                  >
                    <div className="w-36 h-24 shrink-0 relative rounded-lg overflow-hidden">
                      {article.featuredImageUrl ? (
                        <Image
                          src={article.featuredImageUrl}
                          alt={article.titleBn}
                          fill
                          className="object-cover"
                          sizes="144px"
                        />
                      ) : (
                        <div className="w-full h-full bg-subtle" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        {article.articleTags?.[0] && (
                          <span className="text-xs font-bold text-brand">
                            {article.articleTags[0].tag.nameBn}
                          </span>
                        )}
                        <span className="text-xs text-ink/40">
                          {timeAgo(article.publishedAt)}
                        </span>
                      </div>
                      <h3 className="font-bn-serif text-base font-bold text-ink leading-snug line-clamp-2 group-hover:text-brand transition-colors">
                        {article.titleBn}
                      </h3>
                      {article.subHeadline && (
                        <p className="text-ink/50 text-sm line-clamp-1 mt-1">
                          {article.subHeadline}
                        </p>
                      )}
                    </div>
                  </Link>
                ))}
              </div>

              {/* Pagination */}
              {!activeTag && totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-10">
                  {currentPage > 1 && (
                    <Link
                      href={`/${categorySlug}?page=${currentPage - 1}`}
                      className="px-5 py-2 text-sm font-medium border border-subtle rounded-lg hover:border-brand transition font-ui"
                    >
                      ← আগের পাতা
                    </Link>
                  )}
                  <span className="px-4 py-2 text-sm text-ink/40 font-ui">
                    পাতা {currentPage} / {totalPages}
                  </span>
                  {currentPage < totalPages && (
                    <Link
                      href={`/${categorySlug}?page=${currentPage + 1}`}
                      className="px-5 py-2 text-sm font-medium border border-subtle rounded-lg hover:border-brand transition font-ui"
                    >
                      পরের পাতা →
                    </Link>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Most Read sidebar */}
        <aside className="w-full lg:w-80 shrink-0">
          <div className="lg:sticky lg:top-20 space-y-6">
            {mostRead.length > 0 && (
              <div>
                <div className="border-b-2 border-brand mb-4">
                  <h2 className="font-bn-serif text-lg font-bold text-ink pb-2">
                    সর্বাধিক পঠিত
                  </h2>
                </div>
                <div className="space-y-3">
                  {mostRead.slice(0, 5).map((article, i) => (
                    <Link
                      key={article.id}
                      href={`/${article.category?.slug ?? categorySlug}/${article.slug}`}
                      className="flex gap-3 group"
                    >
                      <div className="relative w-8 h-8 shrink-0 flex items-center justify-center">
                        <span className="text-2xl font-bold text-brand/30 font-ui">
                          {i + 1}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0 border-b border-subtle/40 pb-3">
                        <h4 className="font-bn-serif text-sm font-bold text-ink leading-snug line-clamp-2 group-hover:text-brand transition-colors">
                          {article.titleBn}
                        </h4>
                        <span className="text-xs text-ink/40 mt-0.5 block">
                          {article.category?.nameBn} · {timeAgo(article.publishedAt)}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
