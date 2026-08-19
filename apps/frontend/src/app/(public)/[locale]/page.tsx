import type { ElementType } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/routing';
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
 *   · The lead runs eight columns against a four-column rail of pure type. Its
 *     headline sits on the paper, never inside the photograph: type over an
 *     image costs contrast, costs stories two through four their place above
 *     the fold, and lands Bengali's matra and o-kar on photographic detail.
 *     The lead is loud because of what it is given, not because it shouts.
 *   · The rail carries no photographs. A second picture beside the lead argues
 *     with it.
 *   · Then a row of three at descending widths — 5/4/3 columns. Equal thirds
 *     is the most recognisably generated layout there is, and narrowing
 *     columns is how a page says "and then, less so".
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
const ARTICLES_PER_SECTION = 6;
/**
 * Overfetch per section. Everything already used by the lead package and the
 * latest rails is dropped from a block, and that is up to ten stories — asking
 * for only one spare left a block short the moment a section was active enough
 * to appear in the rails, which is exactly the case that matters.
 */
const SECTION_FETCH = ARTICLES_PER_SECTION + 8;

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
    tNav,
    latestResult,
    mostReadResult,
    breakingResult,
    sections,
  ] = await Promise.all([
    getTranslations('home'),
    getTranslations('error'),
    getTranslations('article'),
    getTranslations('sidebar'),
    getTranslations('nav'),
    getLatestArticles(12),
    getMostReadArticles(6),
    getBreakingArticles(),
    loadSections(),
  ]);

  const breaking = orEmpty(breakingResult);
  const latest = orEmpty(latestResult);
  const mostRead = orEmpty(mostReadResult);

  const lead = latest[0] ?? null;
  /** The three panels that ride over the foot of the hero. */
  const panels = latest.slice(1, 4);
  /** The centre column under it. */
  const secondary = latest.slice(4, 7);
  const briefs = latest.slice(7, 12);

  // Every story already shown above the section blocks. Running the same
  // headline in the lead and again three blocks down reads as a bug — and the
  // latest rails carry the ten newest stories site-wide, so their overlap with
  // an active section is close to certain, not incidental. Dropping is only
  // worth doing while something is left: on a young site a section may hold
  // nothing the rails have not already used.
  const usedIds = new Set(
    [lead, ...secondary, ...panels, ...briefs]
      .filter((article): article is Article => article !== null)
      .map((article) => article.id),
  );
  /**
   * Blocks are topped up, not just deduped.
   *
   * Dropping every story the rails already used is right — running the same
   * headline twice on one page reads as a bug. But an all-or-nothing fallback
   * left a section that had two stories left rendering as two stories, and the
   * feature template puts those two either side of a half-empty row with a
   * column rule running down the middle of nothing. On a young site, or any
   * site where the desk's twelve newest stories overlap one active section,
   * that is the normal case rather than the edge case.
   *
   * So: prefer unused stories, then top the block back up to a workable length
   * from what was dropped. A story repeated at the foot of the page is a much
   * smaller failure than a block with a hole in it.
   */
  const MIN_BLOCK = 4;
  const sectionBlocks = sections
    .map(({ category, articles }) => {
      const fresh = articles.filter((article) => !usedIds.has(article.id));
      const filler = articles.filter((article) => usedIds.has(article.id));
      const chosen =
        fresh.length >= MIN_BLOCK
          ? fresh
          : [...fresh, ...filler].slice(0, Math.max(MIN_BLOCK, fresh.length));

      return { category, articles: chosen.slice(0, ARTICLES_PER_SECTION) };
    })
    /* A block that cannot fill even one row is furniture, not editing. */
    .filter((block) => block.articles.length >= 2);

  const hasBriefs = briefs.length > 0;
  /**
   * The desk is three columns only when it has three columns of content.
   *
   * Most-read is the one block here that depends on accumulated behaviour
   * rather than on publishing, so it is empty on a site that launched this
   * morning and empty again any time the counter resets. Holding a quarter of
   * the page open for it would leave a visible dead margin in exactly the
   * situation where the page can least afford to look unfinished, so the centre
   * column takes the space back instead.
   */
  const hasRightRail = mostRead.length > 0;
  const centreSpan = hasRightRail ? 'lg:col-span-6' : 'lg:col-span-9';
  const hasBand =
    secondary.length > 0 || panels.length > 0 || mostRead.length > 0;

  /* Everything upstream failed. This is a degraded 200, never a 404: a
     rate-limited homepage served as "not found" is a homepage removed from the
     index. */
  if (!lead && !hasBand && !hasBriefs && sectionBlocks.length === 0) {
    return (
      <>
        <SiteHeader locale={activeLocale} />
        <main id="main" className="shell py-section-lg">
          {/* Composed, not bare. This state is reached when the newsroom is
              down and the reader is not — so it says what happened, and then
              offers the one surface that does not depend on the article API.
              The live channel has its own data path and is frequently still
              up when this renders. */}
          <p className="dateline text-live">
            <span className="tally-dot mr-2" aria-hidden="true" />
            {tError('title')}
          </p>

          <h1 className="mt-5 max-w-measure text-balance font-bn-display text-head-lg font-bold text-content">
            {tError('offline')}
          </h1>

          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link
              href="/live"
              className="pressable dateline !text-content underline decoration-accent decoration-2 underline-offset-[0.4em]"
            >
              {tNav('live')}
            </Link>
            <Link href="/" className="pressable dateline hover:!text-content">
              {tError('retry')}
            </Link>
          </div>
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
        {/* ═══ 00 · THE HERO ══════════════════════════════════════════════
            Full bleed, headline in the photograph, one per page. It works
            only because nothing below it does the same thing — the moment a
            second surface goes cinematic, neither is. */}
        {lead && (
          <Band inset={false} className="overflow-x-clip">
            <ArticleCard
              article={lead}
              locale={activeLocale}
              variant="lead"
              as="h1"
              priority
              showDeck
            />
          </Band>
        )}

        {/* ═══ THE PANEL ROW ══════════════════════════════════════════════
            Three cards riding up over the foot of the hero. The overlap is
            the join between the two: without it the hero ends and a grid
            begins, and the page reads as two pages. Pulled up only from
            `sm` — at phone width there is no hero left to overlap. */}
        {panels.length > 0 && (
          <Shell className="relative z-10 sm:-mt-14 lg:-mt-20">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {panels.map((article) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  locale={activeLocale}
                  variant="panel"
                  /* The third card is the one that falls off a two-up grid
                     and sits alone on a half-width row. Letting it span both
                     columns there is better than leaving a hole. */
                  className="max-sm:last:col-span-full sm:last:max-lg:col-span-2"
                />
              ))}
            </div>
          </Shell>
        )}

        {/* ═══ THE DESK ═══════════════════════════════════════════════════
            The dense middle of the page, and the part the brief is really
            about. Three columns at `lg`: latest down the left, the editorial
            run in the centre, most-read on the right.

            Rails on both flanks is what the Post and Yahoo both do, and it is
            what makes a front page feel like it holds a day's news rather
            than nine stories. Everything here is type and hairlines — no
            second photograph competes with the hero. */}
        {hasBand && (
          <Shell className="mt-band lg:mt-band-lg">
            <Lattice ruled>
              {/* Left rail — the wire. */}
              {briefs.length > 0 && (
                <div className="lg:col-span-3">
                  <SectionHead
                    as={BriefsHeading}
                    title={t('latestNews')}
                    index={nextSlot()}
                    locale={activeLocale}
                    compact
                  />
                  <div className="rules-y mt-3.5">
                    {briefs.map((article) => (
                      <ArticleCard
                        key={article.id}
                        article={article}
                        locale={activeLocale}
                        variant="text"
                        size="sm"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Centre — stories with pictures, at reading weight. */}
              {secondary.length > 0 && (
                <div className={centreSpan}>
                  {/* The feature opens the column. */}
                  <ArticleCard
                    article={secondary[0]}
                    locale={activeLocale}
                    variant="stacked"
                    size="lg"
                    showDeck
                    imageSizes={
                      hasRightRail
                        ? '(max-width: 1024px) 100vw, 42vw'
                        : '(max-width: 1024px) 100vw, 62vw'
                    }
                    /* 2:1, not the stacked default of 3:2. Across half the
                       page a 3:2 photograph is taller than everything under
                       it and turns the centre column back into the picture
                       grid this redesign is getting away from. */
                    mediaClassName="aspect-[2/1]"
                  />

                  {/* The rest run as thumbnail rows beneath it, and go two-up
                      when the column is wide — which it is whenever most-read
                      has stood down and handed its three columns back. A single
                      row across nine columns strands the picture half a screen
                      from its own headline. */}
                  {secondary.length > 1 && (
                    <div
                      className={`mt-5 grid gap-x-gutter ${
                        hasRightRail ? '' : 'sm:grid-cols-2'
                      }`}
                    >
                      {secondary.slice(1).map((article) => (
                        <ArticleCard
                          key={article.id}
                          article={article}
                          locale={activeLocale}
                          variant="inline"
                          size="md"
                          className={
                            hasRightRail
                              ? 'rule-item pt-4 first:border-0 first:pt-0'
                              : 'rule-item pt-4 first:border-0 first:pt-0 sm:[&:nth-child(2)]:border-0 sm:[&:nth-child(2)]:pt-0'
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Right rail — most read, ranked. */}
              {hasRightRail && (
                <div className="lg:col-span-3">
                  <SectionHead
                    title={tSidebar('mostRead')}
                    index={nextSlot()}
                    locale={activeLocale}
                    compact
                  />
                  <ol className="rules-y mt-3.5">
                    {mostRead.slice(0, 5).map((article, index) => (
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
              className="mt-band lg:mt-band-lg"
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
                <Lattice ruled className="mt-5">
                  <div className="lg:col-span-5">
                    <ArticleCard
                      article={first}
                      locale={activeLocale}
                      variant="stacked"
                      size="md"
                      showDeck
                      imageSizes="(max-width: 1024px) 100vw, 40vw"
                      /* 2:1, not the stacked default of 3:2. Half the page
                         wide, a 3:2 photograph stands 740px tall and turns a
                         section block into a poster. */
                      mediaClassName="aspect-[2/1]"
                    />
                  </div>
                  {rest.length > 0 && (
                    /* Two up. A single column of headline-plus-thumbnail
                       across seven columns of a 1920 shell puts the picture a
                       third of a metre from the words it belongs to, with
                       nothing in between. Splitting the rail closes that gap
                       and doubles what the block holds. */
                    <div className="lg:col-span-7">
                      <div className="grid gap-x-gutter sm:grid-cols-2">
                        {rest.map((article) => (
                          <ArticleCard
                            key={article.id}
                            article={article}
                            locale={activeLocale}
                            variant="inline"
                            size="sm"
                            className="rule-item pt-4 first:border-0 first:pt-0 sm:[&:nth-child(2)]:border-0 sm:[&:nth-child(2)]:pt-0"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </Lattice>
              ) : (
                <Lattice ruled className="mt-5 lg:grid-cols-4">
                  {block.articles.map((article) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      locale={activeLocale}
                      variant="stacked"
                      size="sm"
                      imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 23vw"
                      mediaClassName="aspect-[3/2] lg:aspect-[16/10]"
                    />
                  ))}
                </Lattice>
              )}
            </Shell>
          );
        })}

        <div className="h-12 lg:h-16" />
      </main>

      <SiteFooter locale={activeLocale} />
    </>
  );
}
