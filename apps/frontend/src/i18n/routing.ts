import { defineRouting } from 'next-intl/routing';
import { createNavigation } from 'next-intl/navigation';

/**
 * Locale routing.
 *
 * Previously "language" was client-only React state initialised to Bengali and
 * corrected from a cookie in an effect. Three things followed from that, and
 * all three are fixed by moving the locale into the URL:
 *
 *   1. Every server render was Bengali, so an English-preferring reader saw a
 *      flash of Bengali on every navigation.
 *   2. `<html lang>` was hardcoded to "bn" and only patched imperatively after
 *      hydration, so Googlebot saw a Bengali-only site — the English half of a
 *      bilingual outlet was effectively invisible to search.
 *   3. `t()` was a client hook, so server components could not translate at
 *      all, which is why Bengali strings ended up hardcoded into server markup.
 *
 * `localePrefix: 'as-needed'` keeps Bengali — the primary audience — on
 * unprefixed URLs (`/politics/…`) and puts English behind `/en` (`/en/politics/…`).
 * Bengali readers therefore never pay a redirect, and both languages still get
 * their own indexable URLs.
 */
export const routing = defineRouting({
  locales: ['bn', 'en'],
  defaultLocale: 'bn',
  localePrefix: 'as-needed',

  // Detection is OFF, deliberately.
  //
  // Two reasons. Product: this is a Bangladeshi outlet whose primary audience
  // reads Bengali, and the root URL should serve Bengali to everyone rather
  // than bouncing a reader to /en because their browser happens to be set to
  // English — the language switcher is right there in the masthead.
  //
  // Technical: with detection on, `as-needed` prefixing issued a 307 from `/`
  // to `/` — an infinite redirect loop on every unprefixed (i.e. every
  // Bengali) URL. `/bn` correctly canonicalised to `/`, but `/` never
  // resolved. Turning detection off makes the default locale resolve without
  // a redirect at all, which is also one fewer round trip on the hottest path
  // on the site.
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];

/**
 * Locale-aware navigation primitives.
 *
 * Import `Link` from here rather than from `next/link` anywhere inside the
 * public site — these carry the active locale automatically, so an English
 * reader clicking a category stays in English.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);

/** Human-readable names, each written in its own language. */
export const localeNames: Record<Locale, string> = {
  bn: 'বাংলা',
  en: 'English',
};

/** BCP-47 tags for <html lang>, hreflang and Intl formatting. */
export const localeTags: Record<Locale, string> = {
  bn: 'bn-BD',
  en: 'en',
};

/**
 * Every date and number on this site is Bangladesh-local.
 *
 * Timestamps were previously formatted with the server's timezone (UTC in a
 * container), so a story published at 1am Dhaka time displayed as the previous
 * day.
 */
export const SITE_TIMEZONE = 'Asia/Dhaka';
