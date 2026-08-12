import type { ElementType } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import ArticleCard from '@/components/ArticleCard';
import SectionHead from '@/components/SectionHead';
import BreakingTicker from '@/components/BreakingTicker';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import Band from '@/components/layout/Band';
import Shell from '@/components/layout/Shell';
import Lattice from '@/components/layout/Lattice';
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
 * The front page, built as a rundown.
 *
 * A television newsroom plans an hour as a numbered running order — what airs,
 * in what sequence, at what weight. This page is that document made public:
 * numbered blocks, a lead that genuinely dominates, and deliberate quiet
 * passages between the loud ones.
 *
 * The composition is uneven on purpose. A front page built from identical
 * three-across rows tells the reader every story is worth the same, which is
 * the one thing a front page must never say. So:
 *
 *   · The lead is a full-bleed overlay — the only cinematic moment on the page,
 *     and it only reads as one because nothing else does it.
 *   · Under it, a ruled lattice: two stories with photographs against a rail of
 *     type. No second photograph competes with the lead.
 *   · Then a briefs band of pure type — the contrast that makes the lead loud.
 *   · Then section blocks alternating between a feature-led template and a
 *     four-across row.
 *   · The most-read column sits on a sunken ground, the one place the page
 *     changes material.
 *
 * Data behaviour is unchanged and deliberate: one parallel wave through the
 * cached `news-api` layer, sections read from the CMS rather than a hardcoded
 * list, and every block standing down independently so a partial upstream
 * failure still renders a page.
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
 * after them.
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
  const secondary = latest.slice(1, 3);
  const leadRail = latest.slice(3, 6);
  const briefs = latest.slice(6, 10);

  // Every story already shown above the section blocks. Running the same
  // headline in the lead and again three blocks down reads as a bug — and the
  // latest rails carry the ten newest stories site-wide, so their overlap with
  // an active section is close to certain, not incidental. Dropping is only
  // worth doing while something is left: on a young site a section may hold
  // nothing the rails have not already used.
  const usedIds = new Set(
    [lead, ...secondary, ...leadRail, ...briefs]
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

  const hasBriefs = briefs.length > 0;
  const hasBand = secondary.length > 0 || leadRail.length > 0 || mostRead.length > 0;

  /* Everything upstream failed. This is a degraded 200, never a 404: a
     rate-limited homepage served as "not found" is a homepage removed from the
     index. */
  if (!lead && !hasBand && !hasBriefs && sectionBlocks.length === 0) {
    return (
      <>
        <SiteHeader locale={activeLocale} />
        <main id="main" className="shell py-section-lg">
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
  // belongs to the lead; if that stands down, the h1 falls to the briefs band
  // rather than being handed to a block that may itself be empty.
  const BriefsHeading: ElementType = lead ? 'h2' : 'h1';

  /** The running order. Numbered blocks start after the lead package. */
  let slot = 0;
  const nextSlot = () => (slot += 1);

  return (
    <>
      <SiteHeader locale={activeLocale} />
      <BreakingTicker articles={breaking} />

      <main id="main">
        {/* ═══ 00 · THE LEAD ══════════════════════════════════════════════
            Full bleed, headline set into the photograph. The single
            cinematic moment on the page — a channel's front page should
            look like it belongs to a channel at least once — and it only
            reads as one because nothing below it competes. */}
        {lead && (
          <Band inset={false} className="overflow-x-clip">
            <ArticleCard
              article={lead}
              locale={activeLocale}
              variant="overlay"
              priority
              showDeck
            />
          </Band>
        )}

        {/* ═══ THE LEAD PACKAGE ═══════════════════════════════════════════
            Two stories with photographs against a rail of pure type,
            divided by a vertical column rule. The rail carries no images on
            purpose: a second photograph beside the lead argues with it. */}
        {hasBand && (secondary.length > 0 || leadRail.length > 0) && (
          <Shell className="pt-12 lg:pt-16">
            <Lattice ruled>
              {secondary.length > 0 && (
                <div className="grid gap-x-gutter gap-y-12 sm:grid-cols-2 lg:col-span-8">
                  {secondary.map((article, index) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      locale={activeLocale}
                      variant="stacked"
                      size="lg"
                      showDeck={index === 0}
                      imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 34vw"
                    />
                  ))}
                </div>
              )}

              {leadRail.length > 0 && (
                <div className="rules-y lg:col-span-4">
                  {leadRail.map((article) => (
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
            </Lattice>
          </Shell>
        )}

        {/* ═══ THE BRIEFS BAND ════════════════════════════════════════════
            A quiet passage. Four columns of headlines under one heavy rule,
            separated by vertical hairlines — no images at all.

            This is the row that was visibly broken: `lg:rules-between-x`
            never compiled, so the reset it existed to perform never fired
            and items 2–4 sat 48px below item 1 with a stray rule above
            them. It is now the `Lattice ruled` primitive, whose utilities
            are registered with Tailwind and therefore actually ship. */}
        {hasBriefs && (
          <Shell className="mt-16 lg:mt-24">
            <SectionHead
              as={BriefsHeading}
              title={t('latestNews')}
              index={nextSlot()}
              locale={activeLocale}
            />
            <Lattice ruled className="mt-8 lg:grid-cols-4">
              {briefs.map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  locale={activeLocale}
                  variant="text"
                  size="sm"
                />
              ))}
            </Lattice>
          </Shell>
        )}

        {/* ═══ SECTION BLOCKS ═════════════════════════════════════════════
            Alternating templates. An even block leads with one story at
            feature size beside a rail of headlines; an odd block runs four
            across. Identical blocks down a page is precisely what makes a
            front page feel generated rather than edited. */}
        {sectionBlocks.map((block, index) => {
          const [first, ...rest] = block.articles;
          const leadsWithFeature = index % 2 === 0;
          const name =
            activeLocale === 'en'
              ? (block.category.nameEn ?? block.category.nameBn)
              : block.category.nameBn;
          const nameLang =
            activeLocale === 'en' && block.category.nameEn ? 'en' : 'bn';

          return (
            <Shell
              key={block.category.id}
              as="section"
              className="mt-16 lg:mt-24"
              aria-labelledby={`section-${block.category.slug}`}
            >
              <SectionHead
                id={`section-${block.category.slug}`}
                title={name}
                titleLang={nameLang}
                href={`/${block.category.slug}`}
                linkLabel={tArticle('seeAll')}
                index={nextSlot()}
                locale={activeLocale}
              />

              {leadsWithFeature ? (
                <Lattice ruled className="mt-8">
                  <div className="lg:col-span-7">
                    <ArticleCard
                      article={first}
                      locale={activeLocale}
                      variant="stacked"
                      size="lg"
                      showDeck
                      imageSizes="(max-width: 1024px) 100vw, 55vw"
                    />
                  </div>
                  {rest.length > 0 && (
                    <div className="rules-y lg:col-span-5">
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
                </Lattice>
              ) : (
                <Lattice ruled className="mt-8 lg:grid-cols-4">
                  {block.articles.map((article) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      locale={activeLocale}
                      variant="stacked"
                      size="md"
                      imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 23vw"
                    />
                  ))}
                </Lattice>
              )}
            </Shell>
          );
        })}

        {/* ═══ MOST READ ══════════════════════════════════════════════════
            A sunken band that changes the ground under the reader. The
            ranking numerals are set in mono and do all the ornamenting, so
            the column needs nothing else. */}
        {mostRead.length > 0 && (
          <Band
            ground="sunken"
            className="mt-16 py-16 lg:mt-24 lg:py-24"
            aria-labelledby="most-read"
          >
            <SectionHead
              id="most-read"
              title={tSidebar('mostRead')}
              index={nextSlot()}
              locale={activeLocale}
            />
            <ol className="mt-8 grid gap-x-gutter gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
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
          </Band>
        )}

        <div className="h-20 lg:h-28" />
      </main>

      <SiteFooter locale={activeLocale} />
    </>
  );
}
