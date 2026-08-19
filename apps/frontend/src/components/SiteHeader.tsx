import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { getCategories, getLiveState, getTags, orEmpty } from '@/lib/news-api';
import OnAirBar from '@/components/live/OnAirBar';
import { formatDate } from '@/lib/format';
import HeaderChrome from '@/components/HeaderChrome';
import Wordmark from '@/components/Wordmark';
import SearchBar from '@/components/SearchBar';
import LanguageToggle from '@/components/LanguageToggle';
import ThemeToggle from '@/components/ThemeToggle';
import MobileNav from '@/components/MobileNav';
import NavLink from '@/components/NavLink';
import type { Locale } from '@/i18n/routing';

/**
 * Site header.
 *
 * A **server component**. Only the pieces that genuinely need interactivity —
 * scroll behaviour, the drawer, the toggles, search — are client components.
 *
 * Sections come from the API rather than a hardcoded array, so a section
 * created in the CMS appears here.
 *
 * ── The section nav is no longer desktop-only ──────────────────────────────
 *
 * It used to be `hidden md:block`, so below 768px — which is the majority of a
 * Bangladeshi news audience — the entire section list existed only behind a
 * hamburger. Sections are the primary navigation of a news site; burying them
 * on the devices most readers use is not a responsive decision, it is a
 * missing feature. The strip is now present at every width and scrolls
 * horizontally on small screens, with the drawer kept for search, language and
 * theme.
 */
export default async function SiteHeader({
  locale,
  /**
   * Set on `/live`. The on-air bar exists to send readers to a page they would
   * already be on, and a strip that links to the current page is furniture
   * pretending to be navigation.
   */
  suppressOnAir = false,
}: {
  locale: Locale;
  suppressOnAir?: boolean;
}) {
  const [t, tNav, tLive, categoriesResult, tagsResult, liveResult] =
    await Promise.all([
      getTranslations('nav'),
      getTranslations('site'),
      getTranslations('live'),
      getCategories(),
      getTags(),
      getLiveState(),
    ]);

  // The nav entry is gated on the channel being *configured*, not on it being
  // on air. The schedule is worth reaching between broadcasts — hiding the
  // whole feature whenever the channel is off means a reader can never find
  // out when it comes back.
  // `suppressOnAir` is set on /live, and it suppresses the pill for the same
  // reason it suppresses the bar: a control that sends the reader to the page
  // they are already on is furniture pretending to be navigation.
  const liveConfigured =
    !suppressOnAir && liveResult.ok && liveResult.data.stream !== null;
  const liveOnAir = liveResult.ok && liveResult.data.isOnAir;

  const categories = orEmpty(categoriesResult)
    // Only top-level sections belong in the masthead; children surface on the
    // section page itself.
    .filter((c) => !c.parentId)
    .slice(0, 7);

  /**
   * The topic rail: the tags actually carrying stories, busiest first.
   *
   * Tags with no articles are dropped — a chip that leads to an empty page is
   * worse than one fewer chip. The rail also stands down entirely below three
   * topics, because two lonely pills and a stretch of empty rule reads as a
   * component that failed to load rather than as a deliberate strip.
   */
  const topics = orEmpty(tagsResult)
    .filter((tag) => (tag._count?.articleTags ?? 0) > 0)
    .sort((a, b) => (b._count?.articleTags ?? 0) - (a._count?.articleTags ?? 0))
    .slice(0, 7);
  const showTopics = topics.length >= 3;

  const today = formatDate(new Date(), locale);

  return (
    <HeaderChrome>
      {/* ── Utility row ──────────────────────────────────────────────────
          Mark, then the search field, then the date. Not a centred
          nameplate: a broadsheet centres its masthead because page one is
          the product, but a channel's home page is a console, and a console
          puts the search where the hand already is. The date earns its place
          on a news site the way a slug line does — it tells you how fresh
          what you are looking at is before you read a word of it. */}
      <div className="border-b border-line">
        <div className="shell flex items-center gap-3 py-2.5 sm:gap-5">
          <Link
            href="/"
            className="shrink-0 rounded-sm"
            aria-label={tNav('name')}
          >
            <Wordmark className="h-7 w-auto sm:h-8" showKicker={false} />
          </Link>

          <div className="hidden min-w-0 flex-1 md:block">
            <SearchBar />
          </div>

          <p className="dateline ml-auto hidden shrink-0 lg:block">{today}</p>

          <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
            <LanguageToggle />
            <ThemeToggle />
            <MobileNav categories={categories} locale={locale} />
          </div>
        </div>
      </div>

      {/* ── Topic rail ───────────────────────────────────────────────────
          Standing topics as pills, with the live channel held apart on the
          right in tally red. These are the running stories a newsroom wants
          on every page regardless of what the section grid is doing — the
          strip Somoy runs, and the one Yahoo runs above its feed.

          Sourced from the CMS, not hardcoded: these are the sections flagged
          as features, so an editor can change what the channel is chasing
          without a deploy. Renders nothing when there are none. */}
      {(showTopics || liveConfigured) && (
        <div className="border-b border-line">
          <div className="shell flex items-center gap-2 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {showTopics &&
              topics.map((topic) => (
                <Link
                  key={topic.id}
                  href={`/tag/${topic.slug}`}
                  lang={locale === 'en' && topic.nameEn ? 'en' : 'bn'}
                  className="
                    pressable shrink-0 whitespace-nowrap rounded-full border
                    border-line px-3.5 py-1.5 text-label-sm font-medium
                    text-content-secondary transition-colors duration-fast ease-out
                    hover:border-line-strong hover:text-content
                  "
                >
                  {locale === 'en'
                    ? (topic.nameEn ?? topic.nameBn)
                    : topic.nameBn}
                </Link>
              ))}

            {liveConfigured && (
              <Link
                href="/live"
                className="
                  pressable ml-auto flex shrink-0 items-center gap-2
                  whitespace-nowrap rounded-full bg-live px-3.5 py-1.5
                  text-label-sm font-semibold text-live-contrast
                  transition-opacity duration-fast ease-out hover:opacity-90
                "
              >
                {liveOnAir ? (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-live-contrast motion-safe:animate-tally-pulse"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-live-contrast/50"
                    aria-hidden="true"
                  />
                )}
                {tLive('navLabel')}
              </Link>
            )}
          </div>
        </div>
      )}

      {/* ── Sections ─────────────────────────────────────────────────────
          Left-aligned and scrollable rather than centred: a centred strip
          that overflows hides its first item off the left edge, which is the
          one a reader is most likely to want. */}
      <nav aria-label={t('mainNavigation')} className="border-b border-border-strong">
        <div
          className="
            shell flex items-center justify-start gap-0
            overflow-x-auto [scrollbar-width:none]
            [&::-webkit-scrollbar]:hidden
          "
        >
          <NavLink href="/" label={t('home')} locale={locale} />

          {categories.map((category) => {
            const label =
              locale === 'en'
                ? (category.nameEn ?? category.nameBn)
                : category.nameBn;
            const isBengali = !(locale === 'en' && category.nameEn);
            return (
              <NavLink
                key={category.id}
                href={`/${category.slug}`}
                label={label}
                locale={locale}
                lang={isBengali ? 'bn' : 'en'}
              />
            );
          })}
        </div>
      </nav>

      {/* Renders nothing at all when the channel is off. */}
      {!suppressOnAir && <OnAirBar locale={locale} />}
    </HeaderChrome>
  );
}
