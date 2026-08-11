import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import '../../globals.css';
import PushNotificationPrompt from '@/components/PushNotificationPrompt';
import ThemeScript from '@/components/ThemeScript';
import { fontVariables } from '@/lib/fonts';
import { routing, localeTags, type Locale } from '@/i18n/routing';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/**
 * Pre-render both locales at build time rather than resolving them per
 * request. Combined with `setRequestLocale` below, this is what lets the
 * public pages stay static where their data allows.
 */
/**
 * Browser chrome follows the theme, so the status bar does not sit as a bright
 * band above a dark interface.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FCFBFA' },
    { media: '(prefers-color-scheme: dark)', color: '#100E0B' },
  ],
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/**
 * Locale-aware metadata.
 *
 * The important part is `alternates.languages`: without hreflang, two
 * translations of the same story look like duplicate content to a search
 * engine rather than as alternates, and one of them gets dropped. There was
 * previously no hreflang anywhere on the site.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'site' });

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: `${t('name')} — ${t('tagline')}`,
      template: `%s — ${t('name')}`,
    },
    description: t('description'),
    applicationName: t('name'),
    authors: [{ name: t('name'), url: siteUrl }],
    creator: t('name'),
    publisher: t('name'),
    formatDetection: { telephone: false },

    alternates: {
      canonical: locale === routing.defaultLocale ? '/' : `/${locale}`,
      languages: {
        // Bengali is the default locale and therefore unprefixed.
        bn: '/',
        en: '/en',
        // x-default tells a crawler which version to serve a user whose
        // language we have no match for.
        'x-default': '/',
      },
    },

    openGraph: {
      type: 'website',
      locale: localeTags[locale as Locale],
      alternateLocale: routing.locales
        .filter((l) => l !== locale)
        .map((l) => localeTags[l]),
      siteName: t('name'),
      title: t('name'),
      description: t('description'),
      url: locale === routing.defaultLocale ? siteUrl : `${siteUrl}/${locale}`,
      images: [
        {
          url: '/og-default.png',
          width: 1200,
          height: 630,
          alt: t('name'),
        },
      ],
    },

    twitter: {
      card: 'summary_large_image',
      title: t('name'),
      description: t('description'),
      images: ['/og-default.png'],
    },

    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },

    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
        { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  // An unknown locale segment must 404 rather than falling back, otherwise
  // /xyz/politics renders the Bengali site at a junk URL and becomes an
  // indexable duplicate.
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Required for static rendering — without it every page in this segment
  // opts into dynamic rendering the moment it reads a translation.
  setRequestLocale(locale);

  const t = await getTranslations('nav');

  return (
    // suppressHydrationWarning: ThemeScript stamps data-theme on this element
    // before React hydrates. The mismatch is deliberate and is the whole point
    // of running that script before first paint.
    <html lang={localeTags[locale]} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className={`${fontVariables} font-bn-sans antialiased`}>
        <a href="#main" className="skip-link">
          {t('skipToContent')}
        </a>
        <NextIntlClientProvider>
          {children}
          <PushNotificationPrompt />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
