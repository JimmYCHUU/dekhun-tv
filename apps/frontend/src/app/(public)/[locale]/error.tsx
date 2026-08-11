'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';

/**
 * Route-level error boundary.
 *
 * There was none. An exception anywhere in a page — a malformed TipTap body, a
 * null category, an upstream shape change — took the entire route down to
 * Next's default error screen, in English, with no way back into the site.
 *
 * Deliberately without the site chrome: the header is a server component that
 * fetches the section list, and if the failure is upstream that fetch is
 * exactly what will fail again here.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('error');
  const tSite = useTranslations('site');

  useEffect(() => {
    // The digest is the only handle on the server-side stack, which is
    // deliberately not sent to the browser.
    console.error('[route error]', error.digest ?? error.message);
  }, [error]);

  return (
    <main
      id="main"
      className="mx-auto flex min-h-[70vh] max-w-shell flex-col items-center justify-center px-4 py-section text-center lg:px-6"
    >
      <p className="text-label-sm font-bold uppercase tracking-wide text-content-accent">
        {tSite('nameLatin')}
      </p>

      <h1 className="mt-3 text-balance font-bn-display text-head-lg font-bold text-content sm:text-head-xl">
        {t('title')}
      </h1>

      <p className="mx-auto mt-3 max-w-prose text-body text-content-secondary">
        {t('description')}
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="pressable inline-flex h-11 items-center rounded-sm bg-accent px-5 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover"
        >
          {t('retry')}
        </button>
        <Link
          href="/"
          className="pressable inline-flex h-11 items-center rounded-sm border border-line px-5 text-body-sm font-semibold text-content-secondary transition-colors duration-fast ease-out hover:border-line-strong hover:text-content"
        >
          {t('goHome')}
        </Link>
      </div>
    </main>
  );
}
