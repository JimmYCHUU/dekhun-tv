import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { getCategories, getLiveState, orEmpty } from '@/lib/news-api';
import OnAirBar from '@/components/live/OnAirBar';
import { formatDate } from '@/lib/format';
import HeaderChrome from '@/components/HeaderChrome';
import Wordmark from '@/components/Wordmark';
import SearchBar from '@/components/SearchBar';
import LanguageToggle from '@/components/LanguageToggle';
import ThemeToggle from '@/components/ThemeToggle';
import MobileNav from '@/components/MobileNav';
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
  const [t, tNav, tLive, categoriesResult, liveResult] = await Promise.all([
    getTranslations('nav'),
    getTranslations('site'),
    getTranslations('live'),
    getCategories(),
    getLiveState(),
  ]);

  // The nav entry is gated on the channel being *configured*, not on it being
  // on air. The schedule is worth reaching between broadcasts — hiding the
  // whole feature whenever the channel is off means a reader can never find
  // out when it comes back.
  const liveConfigured = liveResult.ok && liveResult.data.stream !== null;
  const liveOnAir = liveResult.ok && liveResult.data.isOnAir;

  const categories = orEmpty(categoriesResult)
    // Only top-level sections belong in the masthead; children surface on the
    // section page itself.
    .filter((c) => !c.parentId)
    .slice(0, 7);

  const today = formatDate(new Date(), locale);

  return (
    <HeaderChrome>
      {/* ── Nameplate ────────────────────────────────────────────────────
          A newspaper's nameplate is the loudest thing on page one, and it
          sits between two rules with the dateline set small beside it. */}
      <div className="border-b border-border-strong">
        <div className="shell">
          <div className="flex items-center gap-4 py-3.5">
            {/* Dateline left, controls right, nameplate centred between them:
                the classic three-part masthead balance. Both flanks are
                flex-1 so the nameplate stays optically centred regardless of
                how wide either side runs. */}
            <p className="dateline hidden flex-1 lg:block">{today}</p>

            <Link
              href="/"
              className="mx-auto shrink-0 rounded-sm"
              aria-label={tNav('name')}
            >
              <Wordmark className="h-8 w-auto sm:h-10" />
            </Link>

            <div className="flex flex-1 items-center justify-end gap-1">
              <div className="hidden sm:block">
                <SearchBar />
              </div>
              <LanguageToggle />
              <ThemeToggle />
              <MobileNav categories={categories} locale={locale} />
            </div>
          </div>
        </div>
      </div>

      {/* ── Sections ─────────────────────────────────────────────────────
          Centred once the strip fits, left-aligned and scrollable when it
          does not. `justify-start lg:justify-center` rather than always
          centring: a centred overflowing strip hides its first item off the
          left edge, which is the one a reader is most likely to want. */}
      <nav aria-label={t('mainNavigation')} className="border-b border-line">
        <div
          className="
            shell flex items-center justify-start gap-0
            overflow-x-auto [scrollbar-width:none] lg:justify-center
            [&::-webkit-scrollbar]:hidden
          "
        >
          <NavLink href="/" label={t('home')} locale={locale} />

          {/* First after Home, and marked with the tally. On a broadcaster's
              site the live feed is not one section among seven — it is the
              thing the other seven are about. */}
          {liveConfigured && (
            <NavLink
              href="/live"
              label={tLive('navLabel')}
              locale={locale}
              lang={locale === 'en' ? 'en' : 'bn'}
              tally={liveOnAir ? 'on' : 'off'}
            />
          )}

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

/**
 * A section link.
 *
 * The underline is drawn with a pseudo-element scaled on the X axis rather than
 * an animated border, so it composites on the GPU instead of forcing layout —
 * and it grows from the left, which reads as the link being activated rather
 * than merely appearing.
 *
 * Latin labels are set as tracked-out small caps; Bengali labels are not.
 * Bengali has no case, so `uppercase` is a no-op that only risks confusing a
 * screen reader, and +0.09em tracking breaks the joining that holds a Bengali
 * word together — the section names were visibly coming apart.
 */
function NavLink({
  href,
  label,
  locale,
  lang = 'en',
  tally,
}: {
  href: string;
  label: string;
  locale: Locale;
  lang?: 'bn' | 'en';
  /**
   * Prefix a tally lamp — reserved for the live feed.
   *
   * `'on'` is the live lamp: tally red, pulsing. `'off'` is a dark, static
   * bulb. The distinction is the whole point of a tally: a lamp that glows red
   * and breathes whether or not the camera is live tells the presenter nothing,
   * and telling a reader the channel is broadcasting when it is not is the one
   * lie this component could tell.
   */
  tally?: 'on' | 'off';
}) {
  const bengali = lang === 'bn' || locale === 'bn';

  return (
    <Link
      href={href}
      lang={lang}
      className={`
        relative flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-3
        ${tally === 'on' ? 'text-content' : 'text-content-secondary'}
        transition-colors duration-fast ease-out
        after:absolute after:inset-x-4 after:bottom-0 after:h-[2px]
        after:origin-left after:scale-x-0 after:bg-accent
        after:transition-transform after:duration-menu after:ease-out
        hover:text-content
        motion-safe:hover:after:scale-x-100
        aria-[current=page]:text-content
        aria-[current=page]:after:scale-x-100
        ${
          bengali
            ? 'font-bn-display text-[0.9375rem] font-semibold'
            : 'font-mono text-[0.75rem] font-medium uppercase tracking-[0.12em]'
        }
      `}
    >
      {tally === 'on' && <span className="tally-dot shrink-0" aria-hidden="true" />}
      {tally === 'off' && (
        <span
          aria-hidden="true"
          className="size-[0.4375rem] shrink-0 rounded-full bg-border-strong"
        />
      )}
      {label}
    </Link>
  );
}
