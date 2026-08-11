import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing, SITE_TIMEZONE } from './routing';

/**
 * Per-request i18n configuration, consumed by the next-intl plugin.
 *
 * Setting `timeZone` here is what makes `<time>` and every formatted date
 * render in Asia/Dhaka regardless of where the server runs. Leaving it unset
 * means the container's UTC clock leaks into the page, and a story filed at
 * 1am Dhaka shows the previous day's date.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    timeZone: SITE_TIMEZONE,
    messages: (await import(`../../messages/${locale}.json`)).default,

    // Shared formats so components do not each invent their own date style.
    formats: {
      dateTime: {
        // "১১ আগস্ট ২০২৬" / "11 August 2026"
        long: { day: 'numeric', month: 'long', year: 'numeric' },
        // "১১ আগস্ট, ৩:০৫ PM"
        byline: {
          day: 'numeric',
          month: 'long',
          hour: 'numeric',
          minute: '2-digit',
        },
        short: { day: 'numeric', month: 'short' },
      },
      number: {
        views: { notation: 'compact', maximumFractionDigits: 1 },
      },
    },

    // A missing key should be loud in development and invisible to readers in
    // production — never a raw key rendered into the page, which is what the
    // previous `t()` did on every miss.
    onError(error) {
      if (process.env.NODE_ENV !== 'production') {
        console.error(error);
      }
    },
    getMessageFallback({ key }) {
      return process.env.NODE_ENV === 'production' ? '' : `⟨${key}⟩`;
    },
  };
});
