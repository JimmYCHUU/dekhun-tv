import type { Metadata, Viewport } from 'next';
import '../globals.css';
import ThemeScript from '@/components/ThemeScript';
import { fontVariables } from '@/lib/fonts';

/**
 * Root layout for the CMS.
 *
 * The admin is a second root layout, in its own route group, because it sits
 * outside locale routing: prefixing it would make `/admin` and `/en/admin` two
 * URLs for the same screen. Next.js supports exactly this via route groups —
 * `(public)` owns `<html lang={locale}>`, this one owns the admin shell's.
 *
 * The public branch previously shared a single root layout that resolved the
 * locale with `getLocale()`. That is not the shape next-intl's `as-needed`
 * prefixing expects, and it left every unprefixed (Bengali) URL redirecting to
 * itself.
 */

export const metadata: Metadata = {
  title: {
    default: 'Dekhun TV CMS',
    template: '%s — Dekhun TV CMS',
  },
  // An internal tool has no business in a search index.
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FCFBFA' },
    { media: '(prefers-color-scheme: dark)', color: '#100E0B' },
  ],
};

export default function AdminRootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // The CMS chrome is English today; `lang` reflects that honestly rather
    // than claiming Bengali. Article fields inside it carry their own lang.
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className={`${fontVariables} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
