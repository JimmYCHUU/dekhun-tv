import { SITE_TIMEZONE, localeTags, type Locale } from '@/i18n/routing';

/**
 * Date and number formatting.
 *
 * Replaces five near-identical copies of `timeAgo` (in ArticleCard,
 * HeroSection, CategorySection, CategoryPageClient and tag/[slug]), two of
 * which were Bengali-only and none of which pinned a timezone.
 *
 * Two rules everything here follows:
 *
 *  1. **Pin the timezone.** Formatting with the server's clock meant a story
 *     filed at 1am Dhaka time displayed as the previous day, because the
 *     container runs in UTC.
 *
 *  2. **Deterministic output only.** Every function here returns the same
 *     string on the server and the client for the same input. Anything that
 *     depends on "now" — relative time — is deliberately NOT here; it lives in
 *     the `<RelativeTime>` component, which renders an absolute date during SSR
 *     and upgrades after mount. Computing `Date.now()` during render was
 *     producing a hydration mismatch on every card on the page.
 */

/** Bengali renders its own numerals (০–৯); English does not. */
export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(localeTags[locale]).format(value);
}

/** Large counts, e.g. "১২.৩ হাজার" / "12.3K". */
export function formatCompactNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(localeTags[locale], {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

type DateInput = string | number | Date | null | undefined;

function toDate(input: DateInput): Date | null {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "১১ আগস্ট ২০২৬" / "11 August 2026" */
export function formatDate(input: DateInput, locale: Locale): string {
  const date = toDate(input);
  if (!date) return '';
  return new Intl.DateTimeFormat(localeTags[locale], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: SITE_TIMEZONE,
  }).format(date);
}

/** "১১ আগস্ট, ৩:০৫ PM" — the byline stamp on an article. */
export function formatDateTime(input: DateInput, locale: Locale): string {
  const date = toDate(input);
  if (!date) return '';
  return new Intl.DateTimeFormat(localeTags[locale], {
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: SITE_TIMEZONE,
  }).format(date);
}

/**
 * "২০:০০" / "20:00" — a slot time in the broadcast schedule.
 *
 * 24-hour in both locales, deliberately. A running order is read as a
 * sequence, and 12-hour times force the reader to decode am/pm on every row to
 * work out what follows what. This is also the one place on the site where the
 * numerals are always tabular, so the column of times aligns.
 */
export function formatTime(input: DateInput, locale: Locale): string {
  const date = toDate(input);
  if (!date) return '';
  return new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: SITE_TIMEZONE,
  }).format(date);
}

/** "১১ আগ" / "11 Aug" — for dense lists where the year is noise. */
export function formatDateShort(input: DateInput, locale: Locale): string {
  const date = toDate(input);
  if (!date) return '';
  return new Intl.DateTimeFormat(localeTags[locale], {
    day: 'numeric',
    month: 'short',
    timeZone: SITE_TIMEZONE,
  }).format(date);
}

/** Machine-readable value for a `<time dateTime>` attribute. */
export function toISO(input: DateInput): string | undefined {
  return toDate(input)?.toISOString();
}

/**
 * Relative time as a locale-correct string.
 *
 * Exported for `<RelativeTime>` and for server components that genuinely want
 * a snapshot. `Intl.RelativeTimeFormat` handles Bengali numerals and English
 * pluralisation, which the hand-written version did not: it produced
 * "5 মিনিট আগে" with ASCII digits inside Bengali text.
 */
export function relativeTime(
  input: DateInput,
  locale: Locale,
  now: Date = new Date(),
): string {
  const date = toDate(input);
  if (!date) return '';

  const rtf = new Intl.RelativeTimeFormat(localeTags[locale], {
    numeric: 'auto',
    style: 'long',
  });

  const diffSeconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  if (absSeconds < 60) return rtf.format(Math.round(diffSeconds), 'second');
  if (absSeconds < 3600) return rtf.format(Math.round(diffSeconds / 60), 'minute');
  if (absSeconds < 86_400) return rtf.format(Math.round(diffSeconds / 3600), 'hour');
  if (absSeconds < 604_800) return rtf.format(Math.round(diffSeconds / 86_400), 'day');

  // Past a week, an absolute date carries more information than "5 weeks ago".
  return formatDate(date, locale);
}

/**
 * Reading time in minutes.
 *
 * 200 wpm is a reasonable English figure but too fast for Bengali, which packs
 * more meaning per word and is read more slowly on screen; 160 is closer for
 * Bengali prose. The estimate is deliberately coarse — it is a hint, not a
 * measurement.
 */
export function readingTimeMinutes(wordCount: number, locale: Locale): number {
  const wordsPerMinute = locale === 'bn' ? 160 : 220;
  return Math.max(1, Math.ceil(wordCount / wordsPerMinute));
}

/**
 * Truncate without breaking a Bengali grapheme cluster.
 *
 * A plain `.slice(n)` can cut between a consonant and its vowel sign or
 * hasant, which renders as a broken conjunct rather than a clipped word.
 * Segmenting by grapheme keeps each cluster intact.
 */
export function truncate(text: string, maxLength: number): string {
  if (!text || text.length <= maxLength) return text;

  if (typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: 'grapheme',
    });
    let out = '';
    // Array.from rather than for-of: the tsconfig target does not enable
    // downlevel iteration over Intl.Segments.
    for (const { segment } of Array.from(segmenter.segment(text))) {
      if (out.length + segment.length > maxLength) break;
      out += segment;
    }
    return `${out.trimEnd()}…`;
  }

  return `${text.slice(0, maxLength).trimEnd()}…`;
}
