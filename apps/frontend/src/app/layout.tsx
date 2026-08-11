import type { Metadata, Viewport } from "next";
import "./globals.css";
import PushNotificationPrompt from "@/components/PushNotificationPrompt";
import ThemeScript from "@/components/ThemeScript";
import { LanguageProvider } from "@/lib/language-context";
import { fontVariables } from "@/lib/fonts";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "দেখুন টিভি — Dekhun TV | বাংলাদেশের দ্বিভাষিক সংবাদ",
    template: "%s — দেখুন টিভি",
  },
  description:
    "বাংলাদেশের সবচেয়ে নির্ভরযোগ্য দ্বিভাষিক সংবাদ পোর্টাল। Latest bilingual news from Bangladesh covering politics, sports, entertainment, business & more.",
  keywords: [
    "বাংলাদেশ",
    "সংবাদ",
    "খবর",
    "Bangladesh",
    "news",
    "Dekhun TV",
    "দেখুন টিভি",
    "bangla news",
    "bilingual",
  ],
  authors: [{ name: "Dekhun TV", url: siteUrl }],
  creator: "Dekhun TV",
  publisher: "Dekhun TV",
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    locale: "bn_BD",
    alternateLocale: "en_US",
    siteName: "দেখুন টিভি — Dekhun TV",
    title: "দেখুন টিভি — Dekhun TV",
    description:
      "বাংলাদেশের সবচেয়ে নির্ভরযোগ্য দ্বিভাষিক সংবাদ পোর্টাল।",
    url: siteUrl,
    images: [
      {
        url: "/og-default.png",
        width: 1200,
        height: 630,
        alt: "দেখুন টিভি — Dekhun TV",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "দেখুন টিভি — Dekhun TV",
    description:
      "বাংলাদেশের সবচেয়ে নির্ভরযোগ্য দ্বিভাষিক সংবাদ পোর্টাল।",
    images: ["/og-default.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: siteUrl,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  verification: {
    // Add Google Search Console & Bing when available
    // google: "verification-code",
    // other: { "msvalidate.01": "bing-code" },
  },
};

/**
 * Declared separately from `metadata` per the App Router API.
 * `themeColor` responds to the theme so mobile browser chrome matches the page
 * instead of staying stubbornly light behind a dark interface.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FCFBFA" },
    { media: "(prefers-color-scheme: dark)", color: "#100E0B" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // `suppressHydrationWarning` because ThemeScript stamps data-theme on this
    // element before React hydrates; the mismatch is intentional and is the
    // whole point of running that script early.
    <html lang="bn" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className={`${fontVariables} font-bn-sans antialiased`}>
        <a href="#main" className="skip-link">
          মূল বিষয়বস্তুতে যান
        </a>
        <LanguageProvider>
          {children}
          <PushNotificationPrompt />
        </LanguageProvider>
      </body>
    </html>
  );
}
