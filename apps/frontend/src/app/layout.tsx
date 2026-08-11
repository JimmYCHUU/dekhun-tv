import type { Viewport } from 'next';
import { getLocale } from 'next-intl/server';
import './globals.css';
import ThemeScript from '@/components/ThemeScript';
import { fontVariables } from '@/lib/fonts';
import { localeTags, type Locale } from '@/i18n/routing';

/**
 * Root layout.
 *
 * Deliberately thin: it owns <html>/<body>, the font variables and the theme
 * bootstrap, and nothing else. Locale-specific chrome, metadata and providers
 * live in `[locale]/layout.tsx`, and the admin CMS supplies its own shell — so
 * this file is the one thing both branches share.
 *
 * `getLocale()` reads the locale the middleware resolved for this request,
 * which is what allows a correct `lang` attribute in the initial HTML without
 * splitting the app into multiple root layouts. Previously this was hardcoded
 * to "bn" and patched imperatively after hydration, so search engines only
 * ever saw a Bengali site.
 */

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Matches the token surfaces, so mobile browser chrome does not sit as a
  // bright band above a dark interface.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FCFBFA' },
    { media: '(prefers-color-scheme: dark)', color: '#100E0B' },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const locale = (await getLocale()) as Locale;

  return (
    // suppressHydrationWarning: ThemeScript stamps data-theme on this element
    // before React hydrates. The mismatch is deliberate and is the entire
    // reason the script runs early.
    <html lang={localeTags[locale] ?? 'bn-BD'} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className={`${fontVariables} font-bn-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
