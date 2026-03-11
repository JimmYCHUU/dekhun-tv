'use client';

import Link from 'next/link';
import useSWR from 'swr';
import type { Article, ApiResponse } from '@/lib/types';
import { useLanguage } from '@/lib/language-context';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

async function fetcher(url: string) {
  const res = await fetch(url);
  if (!res.ok) return { data: [] };
  return res.json();
}

/** Horizontal auto-scrolling breaking news ticker */
export default function BreakingTicker() {
  const { data } = useSWR<ApiResponse<Article[]>>(
    `${API_BASE}/articles/breaking`,
    fetcher,
    { refreshInterval: 60_000 },
  );

  const articles = data?.data ?? [];
  const { t, articleTitle } = useLanguage();

  if (articles.length === 0) return null;

  // Duplicate items for seamless looping
  const doubled = [...articles, ...articles];

  return (
    <div className="bg-brand text-white overflow-hidden">
      <div className="max-w-7xl mx-auto flex items-center">
        {/* Label */}
        <div className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-brand-dark font-ui text-sm font-bold tracking-wide">
          <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
          {t('breaking')}
        </div>

        {/* Scrolling content */}
        <div className="flex-1 overflow-hidden relative">
          <div className="ticker-animate flex whitespace-nowrap py-2.5">
            {doubled.map((article, i) => (
              <Link
                key={`${article.id}-${i}`}
                href={`/${article.category?.slug ?? 'news'}/${article.slug}`}
                className="inline-block mx-8 text-sm font-medium hover:underline underline-offset-2 transition"
              >
                {articleTitle(article.titleBn, article.titleEn)}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
