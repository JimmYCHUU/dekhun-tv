'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  Link,
  localeNames,
  routing,
  usePathname,
  type Locale,
} from '@/i18n/routing';

/**
 * Bengali ↔ English.
 *
 * Now that the locale lives in the URL, switching language is **navigation**,
 * not state — so this renders one real link per locale. Three things follow
 * from that, and all three were broken before:
 *
 *  - It works with JavaScript disabled and before hydration.
 *  - A crawler can follow it, so the English half of a bilingual outlet is
 *    reachable rather than hidden behind a click handler.
 *  - It is operable by keyboard. The previous version nested clickable
 *    `<span>`s inside a `<button>`, so the individual options had no role, no
 *    tab stop and no keyboard activation at all — the toggle could be focused
 *    but not actually used to pick a language.
 *
 * `usePathname` here is the locale-aware one, which returns the path *without*
 * the locale segment. Passing that back to `Link` with an explicit `locale`
 * gives the same page in the other language, so the reader stays where they
 * were instead of being dropped on the front page.
 */
export default function LanguageToggle() {
  const t = useTranslations('language');
  const active = useLocale() as Locale;
  const pathname = usePathname();

  return (
    <div
      role="group"
      aria-label={t('label')}
      className="flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-surface-sunken p-0.5"
    >
      {routing.locales.map((locale) => {
        const isActive = locale === active;

        return (
          <Link
            key={locale}
            href={pathname}
            locale={locale}
            // This link points at the page the reader is already on, in a
            // different language — "page" is literally accurate.
            aria-current={isActive ? 'page' : undefined}
            // The visible text is a two-or-three character code, which is not
            // a usable accessible name on its own.
            aria-label={
              isActive
                ? localeNames[locale]
                : t('switchTo', { language: localeNames[locale] })
            }
            className={`
              pressable rounded-full px-2 py-1 text-label-xs font-bold
              transition-colors duration-fast ease-out
              ${
                isActive
                  ? 'bg-accent text-accent-contrast'
                  : 'text-content-muted hover:text-content'
              }
            `}
          >
            {t(`short.${locale}`)}
          </Link>
        );
      })}
    </div>
  );
}
