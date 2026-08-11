import type { ElementType } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import ArticleCard from '@/components/ArticleCard';
import { Link } from '@/i18n/routing';
import BreakingTicker from '@/components/BreakingTicker';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import {
  getArticlesByCategory,
  getBreakingArticles,
  getCategories,
  getLatestArticles,
  getMostReadArticles,
  orEmpty,
} from '@/lib/news-api';
import type { Article, Category } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * The front page.
 *
 * Three things changed structurally from the version this replaces:
 *
 *  - **Data.** It issued eight uncached (`cache: 'no-store'`) requests in two
 *    sequential waves, so every reader hit Postgres. Everything now goes
 *    through the cached `news-api` layer in a single parallel wave.
 *  - **Sections.** They came from a hardcoded array of five English slugs, so a
 *    section created in the CMS never appeared. They come from `getCategories`.
 *  - **Failure.** A failed fetch produced a blank page. Each block now stands
 *    down independently, and the page still renders whatever did load.
 *
 * Layout is deliberately uneven: a splash that dominates, a sunken band pairing
 * the latest rail with the ranking, then section blocks that alternate ground.
 * A front page built from identical three-across rows tells the reader that
 * every story is worth the same, which is the one thing a front page must never
 * say.
 */

// ISR window for the homepage. Must be a literal — Next only statically
// analyses this export, so `REVALIDATE.homepage` would not be read.
export const revalidate = 45;

/** Top-level sections shown as blocks; more than this and the page never ends. */
const MAX_SECTIONS = 6;
const ARTICLES_PER_SECTION = 4;
/**
 * Overfetch per section. Everything already used by the lead package and the
 * latest rails is dropped from a block, and that is up to ten stories — asking
 * for only one spare left a block short the moment a section was active enough
 * to appear in the rails, which is exactly the case that matters.
 */
const SECTION_FETCH = ARTICLES_PER_SECTION + 6;

interface SectionBlock {
  category: Category;
  articles: Article[];
}

/**
 * Categories, then the stories in each.
 *
 * These two waves are unavoidable — the second depends on the first — but they
 * are wrapped so the whole chain runs *beside* the article fetches rather than
 * after them, which is what the sequential version got wrong.
 */
async function loadSections(): Promise<SectionBlock[]> {
  const result = await getCategories();
  if (!result.ok) return [];

  const categories = result.data
    // Children belong on their parent's section page, not in the front-page
    // rhythm.
    .filter((category) => !category.parentId)
    .slice(0, MAX_SECTIONS);

  return Promise.all(
    categories.map(async (category) => ({
      category,
      articles: orEmpty(
        await getArticlesByCategory(category.slug, SECTION_FETCH),
      ),
    })),
  );
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // Before any translation or data read, or the page opts into dynamic
  // rendering and loses static generation for both locales.
  setRequestLocale(locale);

  // The layout has already rejected anything outside `routing.locales`.
  const activeLocale = locale as Locale;

  const [
    t,
    tError,
    tArticle,
    tSidebar,
    latestResult,
    mostReadResult,
    breakingResult,
    sections,
  ] = await Promise.all([
      getTranslations('home'),
      getTranslations('error'),
      getTranslations('article'),
      getTranslations('sidebar'),
      getLatestArticles(12),
      getMostReadArticles(6),
      getBreakingArticles(),
      loadSections(),
    ]);

  const breaking = orEmpty(breakingResult);

  const latest = orEmpty(latestResult);
  const mostRead = orEmpty(mostReadResult);

  const lead = latest[0] ?? null;
  const secondary = latest.slice(1, 4);
  const latestFeature = latest.slice(4, 6);
  const latestRail = latest.slice(6, 10);

  // Every story already shown above the section blocks. Running the same
  // headline in the splash and again three blocks down reads as a bug — and
  // the latest rails carry the ten newest stories site-wide, so their overlap
  // with an active section is close to certain, not incidental. Dropping is
  // only worth doing while something is left: on a young site a section may
  // hold nothing the rails have not already used.
  const usedIds = new Set(
    [lead, ...secondary, ...latestFeature, ...latestRail]
      .filter((article): article is Article => article !== null)
      .map((article) => article.id),
  );
  const sectionBlocks = sections
    .map(({ category, articles }) => {
      const deduped = articles.filter((article) => !usedIds.has(article.id));
      return {
        category,
        articles: (deduped.length > 0 ? deduped : articles).slice(
          0,
          ARTICLES_PER_SECTION,
        ),
      };
    })
    .filter((block) => block.articles.length > 0);

  // Tracked separately: the ranking can survive on its own, but the "latest"
  // column must not render a heading over nothing. With twelve stories fetched
  // and four spent on the lead package, a backend returning only four leaves
  // both latest rails empty while most-read still has rows.
  const hasLatest = latestFeature.length > 0 || latestRail.length > 0;
  const hasBand = hasLatest || mostRead.length > 0;

  /* Everything upstream failed. This is a degraded 200, never a 404: a
     rate-limited homepage served as "not found" is a homepage removed from the
     index. */
  if (!lead && !hasBand && sectionBlocks.length === 0) {
    return (
      <>
        <SiteHeader locale={activeLocale} />
        <main id="main" className="mx-auto max-w-shell px-4 py-section-lg lg:px-6">
          <h1 className="font-bn-display text-head-lg font-bold text-content">
            {tError('title')}
          </h1>
          <p className="mt-3 max-w-measure text-body-lg text-content-secondary">
            {tError('offline')}
          </p>
        </main>
        <SiteFooter locale={activeLocale} />
      </>
    );
  }

  // The page carries exactly one <h1>, wherever the content starts. It normally
  // belongs to the splash; if the lead package or the latest column stands
  // down, the h1 falls back to a page heading rather than being handed to a
  // block that may itself be empty.
  const h1Owner = lead ? 'hero' : hasLatest ? 'latest' : 'sections';
  // Typed as ElementType rather than `'h1' | 'h2'`: a union of intrinsic tags
  // in a JSX position is fragile across TS versions, and this is not worth a
  // build failure.
  const LatestHeading: ElementType = h1Owner === 'latest' ? 'h1' : 'h2';


  return (
    <>
      <SiteHeader locale={activeLocale} />
      <BreakingTicker articles={breaking} />

      <main id="main">
        {/* ═══ THE LEAD PACKAGE ═══════════════════════════════════════
            A splash that genuinely dominates, with the next three stories
            set as type only in a rail beside it, divided by a vertical
            column rule. The rail carries no images on purpose: a second
            photograph next to the lead competes with it, and the whole
            point of a lead is that nothing else on the screen argues. */}
        <section className="mx-auto max-w-shell px-5 pt-10 lg:px-8 lg:pt-14">
          <div className="grid gap-y-10 lg:grid-cols-12 lg:gap-x-0">
            <div className="lg:col-span-8 lg:pr-12">
              {lead ? (
                <ArticleCard
                  article={lead}
                  locale={activeLocale}
                  variant="splash"
                  size="xl"
                  priority
                  showDeck
                />
              ) : (
                <h1 className="font-bn-display text-head-lg font-bold text-content">
                  {t('topStories')}
                </h1>
              )}
            </div>

            {secondary.length > 0 && (
              <div className="rules-between lg:col-span-4 lg:border-l lg:border-line lg:pl-12">
                {secondary.map((article) => (
                  <ArticleCard
                    key={article.id}
                    article={article}
                    locale={activeLocale}
                    variant="text"
                    size="md"
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ═══ THE BRIEFS BAND ════════════════════════════════════════
            A quiet passage. Four columns of headlines under one heavy rule,
            separated by vertical hairlines — no images at all. This is the
            contrast that makes the splash above read as loud; a page of
            uniformly rich blocks has no loud and no quiet. */}
        {latestRail.length > 0 && (
          <section className="mx-auto mt-16 max-w-shell px-5 lg:mt-24 lg:px-8">
            <div className="rule-section flex items-baseline justify-between pt-4">
              <LatestHeading className="font-bn-display text-[1.375rem] font-bold tracking-[-0.015em] text-content">
                {t('latestNews')}
              </LatestHeading>
              <Link
                href="/politics"
                className="dateline transition-colors duration-fast ease-out hover:text-content-accent"
              >
                {tArticle('seeAll')}
              </Link>
            </div>

            <div className="rules-between mt-7 lg:grid lg:grid-cols-4 lg:gap-x-0 lg:rules-between-x">
              {latestRail.map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  locale={activeLocale}
                  variant="text"
                  size="sm"
                />
              ))}
            </div>
          </section>
        )}

        {/* ═══ FEATURE + RANKING ══════════════════════════════════════
            A sunken band that changes the ground under the reader — the one
            place the page stops being paper. Two feature stories with
            photographs, against a most-read column whose numerals do the
            ornamenting. */}
        {(latestFeature.length > 0 || mostRead.length > 0) && (
          <section className="mt-16 bg-surface-sunken py-14 lg:mt-24 lg:py-20">
            <div className="mx-auto max-w-shell px-5 lg:px-8">
              <div className="grid gap-y-14 lg:grid-cols-12 lg:gap-x-0">
                {latestFeature.length > 0 && (
                  <div className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:col-span-8 lg:pr-14">
                    {latestFeature.map((article, index) => (
                      <ArticleCard
                        key={article.id}
                        article={article}
                        locale={activeLocale}
                        variant="stacked"
                        size="lg"
                        showDeck={index === 0}
                        imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      />
                    ))}
                  </div>
                )}

                {mostRead.length > 0 && (
                  <div className="lg:col-span-4 lg:border-l lg:border-border-strong lg:pl-14">
                    <h2 className="rule-section pt-4 font-bn-display text-[1.375rem] font-bold tracking-[-0.015em] text-content">
                      {tSidebar('mostRead')}
                    </h2>
                    <ol className="rules-between mt-7">
                      {mostRead.map((article, index) => (
                        <li key={article.id}>
                          <ArticleCard
                            article={article}
                            locale={activeLocale}
                            variant="inline"
                            size="sm"
                            rank={index + 1}
                          />
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ═══ SECTION BLOCKS ═════════════════════════════════════════
            Alternating templates. An odd block leads with one story at
            feature size beside a rail of headlines; an even block runs four
            across. Identical blocks down a page is precisely what makes a
            front page feel generated rather than edited. */}
        {sectionBlocks.map((block, index) => {
          const [first, ...rest] = block.articles;
          const leadsWithFeature = index % 2 === 0;

          return (
            <section
              key={block.category.id}
              className="mx-auto mt-16 max-w-shell px-5 lg:mt-24 lg:px-8"
              aria-labelledby={`section-${block.category.slug}`}
            >
              <div className="rule-section flex items-baseline justify-between pt-4">
                <h2
                  id={`section-${block.category.slug}`}
                  className="font-bn-display text-[1.375rem] font-bold tracking-[-0.015em] text-content"
                >
                  <Link
                    href={`/${block.category.slug}`}
                    className="transition-colors duration-fast ease-out hover:text-content-accent"
                  >
                    {activeLocale === 'en'
                      ? (block.category.nameEn ?? block.category.nameBn)
                      : block.category.nameBn}
                  </Link>
                </h2>
                <Link
                  href={`/${block.category.slug}`}
                  className="dateline transition-colors duration-fast ease-out hover:text-content-accent"
                >
                  {tArticle('seeAll')}
                </Link>
              </div>

              {leadsWithFeature ? (
                <div className="mt-7 grid gap-y-10 lg:grid-cols-12 lg:gap-x-0">
                  <div className="lg:col-span-7 lg:pr-12">
                    <ArticleCard
                      article={first}
                      locale={activeLocale}
                      variant="stacked"
                      size="lg"
                      showDeck
                      imageSizes="(max-width: 1024px) 100vw, 58vw"
                    />
                  </div>
                  {rest.length > 0 && (
                    <div className="rules-between lg:col-span-5 lg:border-l lg:border-line lg:pl-12">
                      {rest.map((article) => (
                        <ArticleCard
                          key={article.id}
                          article={article}
                          locale={activeLocale}
                          variant="inline"
                          size="sm"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rules-between mt-7 lg:grid lg:grid-cols-4 lg:gap-x-10 lg:rules-between-x">
                  {block.articles.map((article) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      locale={activeLocale}
                      variant="stacked"
                      size="md"
                      imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 24vw"
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}

        <div className="h-20 lg:h-28" />
      </main>

      <SiteFooter locale={activeLocale} />
    </>
  );
}
