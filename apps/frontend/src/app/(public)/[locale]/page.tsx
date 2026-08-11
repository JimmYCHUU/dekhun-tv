import type { ElementType } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import ArticleCard from '@/components/ArticleCard';
import BreakingTicker from '@/components/BreakingTicker';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import CategorySection from '@/components/CategorySection';
import HeroSection from '@/components/HeroSection';
import MostReadSidebar from '@/components/MostReadSidebar';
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

  const [t, tError, latestResult, mostReadResult, breakingResult, sections] =
    await Promise.all([
      getTranslations('home'),
      getTranslations('error'),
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
      {/* The live strip sits directly beneath the masthead and above the
          splash — the running-order position a broadcast bulletin uses. */}
      <BreakingTicker articles={breaking} />
      <main id="main">
      {/* Only reached when neither the splash nor the latest column exists, so
          it heads whatever did load rather than sitting above nothing. */}
      {h1Owner === 'sections' && (
        <div className="mx-auto max-w-shell px-4 pt-8 lg:px-6 lg:pt-10">
          <h1 className="border-t-2 border-content pt-3.5 font-bn-display text-head-lg font-bold text-content">
            {t('topStories')}
          </h1>
        </div>
      )}

      {/* ── Lead package ─────────────────────────────────────────────────── */}
      {lead && (
        <div className="mx-auto max-w-shell px-4 pt-8 lg:px-6 lg:pt-10">
          <HeroSection lead={lead} secondary={secondary} locale={activeLocale} />
        </div>
      )}

      {/* ── Latest + most read ───────────────────────────────────────────── */}
      {hasBand && (
        <div className="mt-12 border-y border-line bg-surface-sunken lg:mt-16">
          <div className="mx-auto max-w-shell px-4 py-12 lg:px-6 lg:py-16">
            <div className="grid gap-x-10 gap-y-12 lg:grid-cols-12">
              {hasLatest && (
                <section
                  aria-labelledby="latest-heading"
                  className="lg:col-span-8"
                >
                  <div className="border-t-2 border-content pt-3.5">
                    <LatestHeading
                      id="latest-heading"
                      className="flex items-center gap-2.5 font-bn-display text-head-md font-bold text-content"
                    >
                      <span
                        className="h-[1.1em] w-1 shrink-0 bg-accent"
                        aria-hidden="true"
                      />
                      {t('latestNews')}
                    </LatestHeading>
                  </div>

                  {latestFeature.length > 0 && (
                    <div className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2">
                      {latestFeature.map((article) => (
                        <ArticleCard
                          key={article.id}
                          article={article}
                          locale={activeLocale}
                          variant="stacked"
                          size="md"
                          showDeck
                          imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        />
                      ))}
                    </div>
                  )}

                  {latestRail.length > 0 && (
                    <ul className="mt-8 divide-y divide-line border-t border-line">
                      {latestRail.map((article) => (
                        <li key={article.id} className="py-4">
                          <ArticleCard
                            article={article}
                            locale={activeLocale}
                            variant="inline"
                            size="sm"
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* Alone in the band the ranking takes more of the grid; a
                  narrow column beside eight empty ones reads as a broken
                  layout rather than a deliberate one. */}
              <aside className={hasLatest ? 'lg:col-span-4' : 'lg:col-span-6'}>
                {/* Sticky clears the condensed masthead; the ranking is short
                    enough that it never outruns the column beside it. */}
                <div className="lg:sticky lg:top-28">
                  <MostReadSidebar articles={mostRead} locale={activeLocale} />
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}

      {/* ── Section blocks ───────────────────────────────────────────────── */}
      {sectionBlocks.map(({ category, articles }, index) => (
        <div
          key={category.id}
          // Alternating ground gives the lower half of the page a beat. Without
          // it, six section blocks read as one undifferentiated scroll.
          className={index % 2 === 1 ? 'bg-surface-sunken' : undefined}
        >
          <div className="mx-auto max-w-shell px-4 py-12 lg:px-6 lg:py-16">
            <CategorySection
              category={category}
              articles={articles}
              locale={activeLocale}
            />
          </div>
        </div>
      ))}
      </main>
      <SiteFooter locale={activeLocale} />
    </>
  );
}
