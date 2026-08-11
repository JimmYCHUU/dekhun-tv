import { getTranslations } from 'next-intl/server';
import ArticleCard from '@/components/ArticleCard';
import { formatNumber } from '@/lib/format';
import type { Article } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * The most-read ranking.
 *
 * Two divergent most-read designs existed — one in the sidebar, one inside the
 * category page — with different markup, different hover behaviour and, in one
 * of them, ASCII rank digits sitting inside Bengali text. This is now the only
 * one, and the row itself is an `<ArticleCard variant="inline">` so it cannot
 * drift from the rest of the site again.
 *
 * The ranking lives in an `<ol>`, so assistive tech announces the position from
 * the list itself; the printed numeral is therefore `aria-hidden` rather than
 * announced twice.
 */

interface MostReadSidebarProps {
  articles: Article[];
  locale: Locale;
}

export default async function MostReadSidebar({
  articles,
  locale,
}: MostReadSidebarProps) {
  if (articles.length === 0) return null;

  const t = await getTranslations('sidebar');

  return (
    <section aria-labelledby="most-read-heading">
      <h2
        id="most-read-heading"
        className="border-t-2 border-content pt-3 font-bn-display text-head-xs font-bold uppercase tracking-wide text-content"
      >
        {t('mostRead')}
      </h2>

      <ol className="mt-4 divide-y divide-line">
        {articles.map((article, index) => (
          <li key={article.id} className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
            <span
              data-numeric
              aria-hidden="true"
              className={`w-7 shrink-0 text-right font-sans text-head-sm font-bold leading-tight ${
                // The top three carry the accent; the tail recedes. A ranking
                // where every numeral shouts is not a ranking.
                index < 3 ? 'text-content-accent' : 'text-content-muted/60'
              }`}
            >
              {formatNumber(index + 1, locale)}
            </span>
            <ArticleCard
              article={article}
              locale={locale}
              variant="inline"
              size="sm"
              className="min-w-0 flex-1"
            />
          </li>
        ))}
      </ol>
    </section>
  );
}
