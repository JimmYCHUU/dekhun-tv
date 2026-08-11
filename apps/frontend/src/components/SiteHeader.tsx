import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { getCategories, orEmpty } from '@/lib/news-api';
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
 * A **server component** — the previous one was `'use client'` solely to read
 * the language, which pulled the whole nav into the client bundle. Only the
 * pieces that genuinely need interactivity (scroll behaviour, the drawer, the
 * toggles, search) are client components now.
 *
 * Sections come from the API rather than a hardcoded array. The old nav list
 * was one of four separate hardcoded copies of the category list, so adding a
 * section in the CMS changed nothing on the site.
 */
export default async function SiteHeader({ locale }: { locale: Locale }) {
  const [t, tNav, categoriesResult] = await Promise.all([
    getTranslations('nav'),
    getTranslations('site'),
    getCategories(),
  ]);

  const categories = orEmpty(categoriesResult)
    // Only top-level sections belong in the masthead; children surface on the
    // section page itself.
    .filter((c) => !c.parentId)
    .slice(0, 7);

  const today = formatDate(new Date(), locale);

  return (
    <HeaderChrome>
      {/* ── Nameplate ──────────────────────────────────────────────────
          A newspaper's nameplate is the loudest thing on page one, and it
          sits between two rules with the dateline set small beneath it. The
          version this replaces was a 28px logo floating in a toolbar, which
          is app chrome, not a masthead — it gave the page no front. */}
      <div className="border-b border-border-strong">
        <div className="mx-auto max-w-shell px-5 lg:px-8">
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

      {/* ── Sections ───────────────────────────────────────────────────── */}
      <nav
        aria-label={t('mainNavigation')}
        className="hidden border-b border-line md:block"
      >
        <div className="mx-auto flex max-w-shell items-center justify-center gap-0 overflow-x-auto px-5 lg:px-8">
          <NavLink href="/" label={t('home')} />
          {categories.map((category) => (
            <NavLink
              key={category.id}
              href={`/${category.slug}`}
              label={
                locale === 'en'
                  ? (category.nameEn ?? category.nameBn)
                  : category.nameBn
              }
            />
          ))}
        </div>
      </nav>
    </HeaderChrome>
  );
}

/**
 * A section link.
 *
 * The underline is drawn with a pseudo-element scaled on the X axis rather
 * than an animated border, so it composites on the GPU instead of forcing
 * layout — and it grows from the left, which reads as the link being
 * "activated" rather than merely appearing.
 */
function NavLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="
        relative shrink-0 whitespace-nowrap px-4 py-3
        font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.09em]
        text-content-secondary
        transition-colors duration-fast ease-out
        after:absolute after:inset-x-4 after:bottom-0 after:h-[2px]
        after:origin-left after:scale-x-0 after:bg-accent
        after:transition-transform after:duration-menu after:ease-out
        hover:text-content
        motion-safe:hover:after:scale-x-100
        aria-[current=page]:text-content
        aria-[current=page]:after:scale-x-100
      "
    >
      {label}
    </Link>
  );
}
