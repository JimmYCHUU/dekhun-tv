'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
import Cookies from 'js-cookie';

export type Language = 'bn' | 'en';

/** Cookie name for persisting language preference */
const LANG_COOKIE = 'dekhun_lang';

/** Cookie expiry in days (1 year) */
const COOKIE_EXPIRY = 365;

/**
 * UI Chrome translations.
 * Keys are used in components; values are Bengali/English pairs.
 */
export const translations: Record<string, Record<Language, string>> = {
  // Header
  home: { bn: 'প্রচ্ছদ', en: 'Home' },
  politics: { bn: 'রাজনীতি', en: 'Politics' },
  entertainment: { bn: 'বিনোদন', en: 'Entertainment' },
  sports: { bn: 'খেলাধুলা', en: 'Sports' },
  business: { bn: 'অর্থনীতি', en: 'Business' },
  international: { bn: 'আন্তর্জাতিক', en: 'International' },
  search_placeholder: { bn: 'খবর খুঁজুন...', en: 'Search news...' },

  // Breaking ticker
  breaking: { bn: 'ব্রেকিং', en: 'BREAKING' },

  // Article
  reading_time: { bn: 'মিনিট পড়ার সময়', en: 'min read' },
  tags_label: { bn: 'ট্যাগ', en: 'Tags' },
  times_read: { bn: 'বার পঠিত', en: 'views' },
  related_news: { bn: 'সম্পর্কিত খবর', en: 'Related News' },
  see_all: { bn: 'সব দেখুন', en: 'See All' },

  // Sidebar
  most_read: { bn: 'সর্বাধিক পঠিত', en: 'Most Read' },
  latest_news: { bn: 'সর্বশেষ', en: 'Latest' },

  // Footer
  categories: { bn: 'বিভাগসমূহ', en: 'Categories' },
  about_us: { bn: 'আমাদের সম্পর্কে', en: 'About Us' },
  contact: { bn: 'যোগাযোগ', en: 'Contact' },
  privacy_policy: { bn: 'গোপনীয়তা নীতি', en: 'Privacy Policy' },
  terms: { bn: 'ব্যবহারের শর্তাবলী', en: 'Terms of Use' },
  stay_connected: { bn: 'আমাদের সাথে থাকুন', en: 'Stay Connected' },
  subscribe_desc: {
    bn: 'ব্রেকিং নিউজ পুশ নোটিফিকেশন পেতে সাবস্ক্রাইব করুন।',
    en: 'Subscribe for breaking news push notifications.',
  },

  // Search
  search_title: { bn: 'সংবাদ অনুসন্ধান', en: 'Search News' },
  search_input_placeholder: {
    bn: 'কী খুঁজছেন? বাংলা বা English এ লিখুন...',
    en: 'What are you looking for?',
  },
  search_button: { bn: 'অনুসন্ধান', en: 'Search' },
  all_categories: { bn: 'সব বিভাগ', en: 'All Categories' },
  category_filter: { bn: 'বিভাগ ফিল্টার', en: 'Category Filter' },
  date_filter: { bn: 'তারিখ ফিল্টার', en: 'Date Filter' },
  date_from: { bn: 'থেকে', en: 'From' },
  date_to: { bn: 'পর্যন্ত', en: 'To' },
  apply_date: { bn: 'তারিখ প্রয়োগ করুন', en: 'Apply Date' },
  results_found: { bn: 'টি ফলাফল পাওয়া গেছে', en: 'results found' },
  no_results: { bn: 'কোনো ফলাফল পাওয়া যায়নি', en: 'No results found' },
  try_again: {
    bn: 'অন্য কীওয়ার্ড দিয়ে আবার চেষ্টা করুন',
    en: 'Try again with different keywords',
  },
  prev_page: { bn: '← আগে', en: '← Previous' },
  next_page: { bn: 'পরে →', en: 'Next →' },

  // Push prompt
  push_title: {
    bn: 'ব্রেকিং নিউজ আপডেট পান',
    en: 'Get Breaking News Updates',
  },
  push_desc: {
    bn: 'গুরুত্বপূর্ণ খবর সবার আগে পেতে পুশ নোটিফিকেশন চালু করুন।',
    en: 'Enable push notifications to get important news first.',
  },
  push_accept: { bn: 'হ্যাঁ, চালু করুন', en: 'Yes, Enable' },
  push_later: { bn: 'পরে', en: 'Later' },
  push_loading: { bn: 'অপেক্ষা করুন...', en: 'Please wait...' },

  // Copyright
  all_rights: { bn: 'সর্বস্বত্ব সংরক্ষিত।', en: 'All rights reserved.' },
};

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
  /** Get article title in current language (falls back to Bengali) */
  articleTitle: (titleBn: string, titleEn?: string | null) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>('bn');

  // Read cookie on mount
  useEffect(() => {
    const saved = Cookies.get(LANG_COOKIE) as Language | undefined;
    if (saved === 'en' || saved === 'bn') {
      setLangState(saved);
    }
  }, []);

  const setLang = useCallback((newLang: Language) => {
    setLangState(newLang);
    Cookies.set(LANG_COOKIE, newLang, { expires: COOKIE_EXPIRY, path: '/' });
    // Update html lang attribute
    document.documentElement.lang = newLang;
  }, []);

  const t = useCallback(
    (key: string): string => {
      return translations[key]?.[lang] ?? key;
    },
    [lang],
  );

  const articleTitle = useCallback(
    (titleBn: string, titleEn?: string | null): string => {
      if (lang === 'en' && titleEn) return titleEn;
      return titleBn;
    },
    [lang],
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, articleTitle }}>
      {children}
    </LanguageContext.Provider>
  );
}

/**
 * Hook to access language context.
 * Returns { lang, setLang, t, articleTitle }.
 */
export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
