'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import SearchBar from './SearchBar';
import LanguageToggle from './LanguageToggle';
import { useLanguage } from '@/lib/language-context';

const NAV_LINKS = [
  { href: '/', label: 'প্রচ্ছদ', labelEn: 'Home' },
  { href: '/politics', label: 'রাজনীতি', labelEn: 'Politics' },
  { href: '/entertainment', label: 'বিনোদন', labelEn: 'Entertainment' },
  { href: '/sports', label: 'খেলাধুলা', labelEn: 'Sports' },
  { href: '/business', label: 'অর্থনীতি', labelEn: 'Business' },
  { href: '/international', label: 'আন্তর্জাতিক', labelEn: 'International' },
];

export default function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { lang } = useLanguage();

  return (
    <header className="sticky top-0 z-40 bg-paper/95 backdrop-blur-sm border-b border-subtle">
      <div className="max-w-7xl mx-auto">
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 py-3">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="দেখুন টিভি — Dekhun TV"
              width={96}
              height={96}
              className="h-20 w-20 rounded-xl"
              priority
            />
            <div className="hidden sm:block">
              <span className="block font-bn-serif text-2xl font-bold text-ink leading-tight">
                দেখুন টিভি
              </span>
              <span className="block text-xs font-ui text-ink/40 tracking-[0.2em] uppercase">
                Dekhun TV
              </span>
            </div>
          </Link>

          {/* Date + Search + Language toggle */}
          <div className="flex items-center gap-3">
            <time className="hidden md:block text-xs text-ink/50 font-ui">
              {new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'bn-BD', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </time>

            {/* Search */}
            <div className="hidden sm:block">
              <SearchBar />
            </div>

            {/* Language toggle */}
            <LanguageToggle />

            {/* Mobile menu toggle */}
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden p-2 text-ink"
              aria-label="Menu"
            >
              {mobileOpen ? (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-1 px-4 pb-2">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="px-3 py-1.5 text-sm font-bn-sans font-medium text-ink/70 hover:text-brand rounded-md transition"
            >
              {lang === 'en' ? link.labelEn : link.label}
            </Link>
          ))}
        </nav>
      </div>

      {/* Mobile nav */}
      {mobileOpen && (
        <nav className="md:hidden border-t border-subtle bg-paper px-4 py-3 space-y-1">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2.5 text-sm font-bn-sans font-medium text-ink/80 hover:text-brand hover:bg-subtle/50 rounded-lg transition"
            >
              {lang === 'en' ? link.labelEn : link.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
