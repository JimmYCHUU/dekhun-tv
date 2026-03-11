import type { Metadata } from "next";
import {
  Noto_Serif_Bengali,
  Noto_Sans_Bengali,
  Merriweather,
  Playfair_Display,
  DM_Sans,
} from "next/font/google";
import "./globals.css";
import PushNotificationPrompt from "@/components/PushNotificationPrompt";
import { LanguageProvider } from "@/lib/language-context";

/* ── Bengali fonts ────────────────────────────────────── */
const notoSerifBn = Noto_Serif_Bengali({
  subsets: ["bengali"],
  weight: ["700"],
  variable: "--font-bn-serif",
  display: "swap",
});

const notoSansBn = Noto_Sans_Bengali({
  subsets: ["bengali"],
  weight: ["400", "500", "600"],
  variable: "--font-bn-sans",
  display: "swap",
});

/* ── English fonts ────────────────────────────────────── */
const merriweather = Merriweather({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-en-serif",
  display: "swap",
});

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-en-display",
  display: "swap",
});

/* ── UI font ──────────────────────────────────────────── */
const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ui",
  display: "swap",
});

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="bn">
      <body
        className={`${notoSerifBn.variable} ${notoSansBn.variable} ${merriweather.variable} ${playfairDisplay.variable} ${dmSans.variable} font-bn-sans antialiased bg-paper text-ink`}
      >
        <LanguageProvider>
          {children}
          <PushNotificationPrompt />
        </LanguageProvider>
      </body>
    </html>
  );
}
