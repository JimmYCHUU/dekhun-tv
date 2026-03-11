'use client';

import Link from 'next/link';
import type { Article } from '@/lib/types';
import { useLanguage } from '@/lib/language-context';

export default function LatestNewsSidebar({ articles }: { articles: Article[] }) {
  const { lang, t, articleTitle } = useLanguage();

  if (articles.length === 0) return null;

  return (
    <div className="bg-white rounded-xl border border-subtle p-5">
      <h3 className="font-bn-serif text-lg font-bold text-ink mb-4 border-b border-subtle pb-2">
        {t('latest_news')}
      </h3>
      <div className="space-y-4">
        {articles.map((article) => (
          <div key={article.id} className="group">
            <Link
              href={`/${article.category?.slug ?? 'news'}/${article.slug}`}
              className="block"
            >
              {article.category && (
                <span className="text-[10px] font-semibold text-brand uppercase tracking-wider font-ui">
                  {lang === 'en'
                    ? (article.category.nameEn ?? article.category.nameBn)
                    : article.category.nameBn}
                </span>
              )}
              <p className="font-bn-sans text-sm font-medium text-ink leading-snug group-hover:text-brand transition line-clamp-2 mt-0.5">
                {articleTitle(article.titleBn, article.titleEn)}
              </p>
              {article.publishedAt && (
                <time className="text-[11px] text-ink/40 font-ui mt-1 block">
                  {new Date(article.publishedAt).toLocaleDateString(
                    lang === 'en' ? 'en-US' : 'bn-BD',
                    {
                      day: 'numeric',
                      month: 'long',
                      hour: 'numeric',
                      minute: '2-digit',
                    },
                  )}
                </time>
              )}
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
