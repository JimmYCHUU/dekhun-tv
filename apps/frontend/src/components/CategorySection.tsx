import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import ArticleCard from '@/components/ArticleCard';
import type { Article, Category } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * One section block on the front page.
 *
 * A **server component** taking the category object rather than a slug: the old
 * one took a slug and looked the name up in a hardcoded translation table, so a
 * section created in the CMS rendered with a missing-key placeholder for a
 * heading.
 *
 * The block is deliberately asymmetric — one lead and a divided list — because
 * an even row of identical cards states that every story in the section carries
 * the same weight, which is never true and is the fastest way to make a news
 * page look automated.
 */

interface CategorySectionProps {
  category: Category;
  articles: Article[];
  locale: Locale;
}

export default async function CategorySection({
  category,
  articles,
  locale,
}: CategorySectionProps) {
  if (articles.length === 0) return null;

  const t = await getTranslations('article');

  const name =
    locale === 'en' ? (category.nameEn ?? category.nameBn) : category.nameBn;
  const headingId = `section-${category.slug}`;
  const [lead, ...rest] = articles;
  const supporting = rest.slice(0, 3);
  // A section holding one story must not leave five of twelve columns empty.
  const hasSupporting = supporting.length > 0;

  return (
    <section aria-labelledby={headingId}>
      {/* ── Section rule ───────────────────────────────────────────────────
          Heading and "see all" share one link. Two links to the same URL a few
          pixels apart is a needless extra stop for anyone tabbing or swiping
          through the page. */}
      <div className="border-t-2 border-content">
        <Link
          href={`/${category.slug}`}
          className="group flex items-baseline justify-between gap-4 pb-6 pt-3.5"
        >
          <h2
            id={headingId}
            className="flex items-center gap-2.5 font-bn-display text-head-md font-bold text-content"
          >
            <span className="h-[1.1em] w-1 shrink-0 bg-accent" aria-hidden="true" />
            {name}
          </h2>
          <span className="shrink-0 text-label-sm font-semibold uppercase text-content-secondary transition-colors duration-fast ease-out motion-safe:group-hover:text-content-accent">
            {t('seeAll')}
            <span
              aria-hidden="true"
              className="ms-1.5 inline-block transition-transform duration-menu ease-out motion-safe:group-hover:translate-x-0.5"
            >
              →
            </span>
          </span>
        </Link>
      </div>

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
        <ArticleCard
          article={lead}
          locale={locale}
          variant="stacked"
          size="lg"
          showDeck
          imageSizes={
            hasSupporting
              ? '(max-width: 1024px) 100vw, 55vw'
              : '(max-width: 1024px) 100vw, 82rem'
          }
          className={hasSupporting ? 'lg:col-span-7' : 'lg:col-span-12'}
        />

        {hasSupporting && (
          <ul className="divide-y divide-line lg:col-span-5">
            {supporting.map((article) => (
              <li key={article.id} className="py-4 first:pt-0 last:pb-0">
                <ArticleCard
                  article={article}
                  locale={locale}
                  variant="inline"
                  size="sm"
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
