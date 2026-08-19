import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { getCategories, orEmpty } from '@/lib/news-api';
import { Mark } from '@/components/Wordmark';
import { PushSubscribeButton } from '@/components/PushNotificationPrompt';
import type { Locale } from '@/i18n/routing';

/**
 * Site footer.
 *
 * A **server component**. The old one was `'use client'` for a single reason —
 * `useLanguage()` — which pulled the entire footer, its link tables and its
 * category list into the client bundle of every page.
 *
 * What was wrong beyond that:
 *
 *  - The sections were a hardcoded array of five slugs, one of four such copies
 *    in the codebase, so a section added in the CMS never appeared here.
 *  - The social buttons were the literal characters `f`, `▶` and `𝕏`, all three
 *    pointing at `#`.
 *  - The subscribe button had no handler at all.
 *  - Half the strings came from `t()` and half from inline ternaries.
 *
 * The shape is a masthead rather than four equal columns: identity and the
 * one action we want (alerts) on top, navigation beneath it, imprint last. A
 * footer is the last thing a reader sees, and four identical stacks of links is
 * what a footer looks like when nobody decided anything.
 */

/**
 * Social accounts come from the environment so that an account the outlet has
 * not set up yet renders as nothing at all. A live-looking link to `#` is worse
 * than an absent one.
 */
interface SocialNetwork {
  name: string;
  href?: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const SOCIAL_NETWORKS: SocialNetwork[] = [
  {
    name: 'Facebook',
    href: process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK,
    Icon: FacebookIcon,
  },
  {
    name: 'YouTube',
    href: process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE,
    Icon: YouTubeIcon,
  },
  { name: 'X', href: process.env.NEXT_PUBLIC_SOCIAL_X, Icon: XIcon },
];

const COMPANY_LINKS = [
  { href: '/about', key: 'about' },
  { href: '/contact', key: 'contact' },
  { href: '/privacy', key: 'privacy' },
  { href: '/terms', key: 'terms' },
] as const;

export default async function SiteFooter({ locale }: { locale: Locale }) {
  const [t, tSite, categoriesResult] = await Promise.all([
    getTranslations('footer'),
    getTranslations('site'),
    getCategories(),
  ]);

  // Top-level sections only, matching the masthead. If the API is unavailable
  // the block simply does not render — a footer is not worth an error state.
  const sections = orEmpty(categoriesResult)
    .filter((category) => !category.parentId)
    .slice(0, 9);

  const socials = SOCIAL_NETWORKS.filter(
    (network): network is SocialNetwork & { href: string } =>
      Boolean(network.href),
  );

  const year = new Date().getFullYear();

  return (
    // STUDIO, not `surface-inverse`. `inverse` means "the opposite of the page
    // ground", so in dark theme it resolved to a *light* slab and the footer
    // flipped to near-white under a near-black page. The footer is the
    // station's own furniture; like the on-air surfaces it stays dark in both
    // themes. The 2px accent rule above it is the lower-third that separates it
    // from the story.
    <footer className="studio mt-section border-t-2 border-line-accent">
      <div className="shell">
        {/* ── Masthead ─────────────────────────────────────────────────── */}
        <div className="grid gap-10 border-b border-content/10 py-12 lg:grid-cols-[1.5fr_1fr] lg:gap-16 lg:py-14">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-3 rounded-sm"
              aria-label={tSite('name')}
            >
              <Mark className="h-9 w-auto shrink-0" />
              <span className="flex flex-col leading-none">
                <span
                  className={`text-head-md font-extrabold tracking-[-0.02em] ${
                    locale === 'bn' ? 'font-bn-display' : 'font-sans'
                  }`}
                >
                  {tSite('name')}
                </span>
                <span className="mt-2 text-label-sm font-semibold uppercase text-content/55">
                  {tSite('tagline')}
                </span>
              </span>
            </Link>

            <p className="mt-6 max-w-measure text-body text-pretty text-content/65">
              {tSite('description')}
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 lg:items-end lg:text-right">
            <h2 className="text-label-xs font-bold uppercase text-content/60">
              {t('stayConnected')}
            </h2>
            <p className="max-w-[36ch] text-body-sm text-content/65">
              {t('subscribeDesc')}
            </p>
            <PushSubscribeButton className="mt-1" />
          </div>
        </div>

        {/* ── Navigation ───────────────────────────────────────────────── */}
        <div className="grid gap-10 py-12 md:grid-cols-[2fr_1fr] md:gap-16">
          {sections.length > 0 && (
            <nav aria-label={t('categories')}>
              <h2 className="text-label-xs font-bold uppercase text-content/60">
                {t('categories')}
              </h2>
              <ul className="mt-5 grid grid-cols-2 gap-x-8 gap-y-3.5 sm:grid-cols-3">
                {sections.map((category) => (
                  <li key={category.id}>
                    <FooterLink href={`/${category.slug}`}>
                      {locale === 'en'
                        ? (category.nameEn ?? category.nameBn)
                        : category.nameBn}
                    </FooterLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <nav aria-label={t('company')}>
            <h2 className="text-label-xs font-bold uppercase text-content/60">
              {t('company')}
            </h2>
            <ul className="mt-5 space-y-3.5">
              {COMPANY_LINKS.map((link) => (
                <li key={link.href}>
                  <FooterLink href={link.href}>{t(link.key)}</FooterLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* ── Imprint ──────────────────────────────────────────────────── */}
        <div className="flex flex-col-reverse items-start gap-5 border-t border-content/10 py-7 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-label-sm text-content/55">
            {/* The year is passed as a string on purpose: ICU would format a
                number, and 2026 comes back as "২,০২৬". */}
            {t('copyright', { year: String(year) })} {t('allRights')}
          </p>

          {socials.length > 0 && (
            <nav aria-label={t('social')}>
              <ul className="flex items-center gap-2">
                {socials.map(({ name, href, Icon }) => (
                  <li key={name}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('followOn', { network: name })}
                      className="
                        pressable grid size-9 place-items-center rounded-sm
                        border border-content/15 text-content/70
                        transition-colors duration-fast ease-out
                        hover:border-content/40 hover:text-content
                      "
                    >
                      <Icon className="size-4" />
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </div>
    </footer>
  );
}

function FooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="text-body-sm text-content/70 transition-colors duration-fast ease-out hover:text-content"
    >
      {children}
    </Link>
  );
}

/* ── Social marks ───────────────────────────────────────────────────────
   Real vector glyphs. `currentColor` so they inherit the link's colour and its
   hover transition, and `aria-hidden` because the accessible name belongs to
   the link, not to the icon. */

function FacebookIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.96h-1.51c-1.49 0-1.95.93-1.95 1.89v2.26h3.32l-.53 3.49h-2.79V24C19.61 23.1 24 18.1 24 12.07Z" />
    </svg>
  );
}

function YouTubeIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M23.5 6.9a3 3 0 0 0-2.12-2.12C19.5 4.27 12 4.27 12 4.27s-7.5 0-9.38.51A3 3 0 0 0 .5 6.9C0 8.79 0 12 0 12s0 3.21.5 5.1a3 3 0 0 0 2.12 2.12c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3 3 0 0 0 2.12-2.12C24 15.21 24 12 24 12s0-3.21-.5-5.1ZM9.6 15.6V8.4l6.24 3.6L9.6 15.6Z" />
    </svg>
  );
}

function XIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M18.24 2.25h3.31l-7.23 8.26L22.83 21.75h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z" />
    </svg>
  );
}
