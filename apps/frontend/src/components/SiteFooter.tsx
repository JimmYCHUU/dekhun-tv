'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useLanguage } from '@/lib/language-context';

const FOOTER_LINKS = [
  {
    title: 'বিভাগসমূহ',
    titleEn: 'Categories',
    links: [
      { href: '/politics', label: 'রাজনীতি', labelEn: 'Politics' },
      { href: '/entertainment', label: 'বিনোদন', labelEn: 'Entertainment' },
      { href: '/sports', label: 'খেলাধুলা', labelEn: 'Sports' },
      { href: '/business', label: 'অর্থনীতি', labelEn: 'Business' },
      { href: '/international', label: 'আন্তর্জাতিক', labelEn: 'International' },
    ],
  },
  {
    title: 'দেখুন টিভি',
    titleEn: 'Dekhun TV',
    links: [
      { href: '/about', label: 'আমাদের সম্পর্কে', labelEn: 'About Us' },
      { href: '/contact', label: 'যোগাযোগ', labelEn: 'Contact' },
      { href: '/privacy', label: 'গোপনীয়তা নীতি', labelEn: 'Privacy Policy' },
      { href: '/terms', label: 'ব্যবহারের শর্তাবলী', labelEn: 'Terms of Use' },
    ],
  },
];

const SOCIAL_LINKS = [
  { label: 'Facebook', href: '#', icon: 'fb' },
  { label: 'YouTube', href: '#', icon: 'yt' },
  { label: 'X (Twitter)', href: '#', icon: 'tw' },
];

export default function SiteFooter() {
  const { lang, t } = useLanguage();

  return (
    <footer className="bg-ink text-white/80">
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-10">
          {/* Brand */}
          <div>
            <div className="flex items-center gap-3 mb-4">
              <Image
                src="/logo.png"
                alt="দেখুন টিভি — Dekhun TV"
                width={96}
                height={96}
                className="h-20 w-20 rounded-xl"
              />
              <div>
                <span className="block font-bn-serif text-2xl font-bold text-white leading-tight">
                  দেখুন টিভি
                </span>
                <span className="block text-xs font-ui text-white/40 tracking-[0.2em] uppercase">
                  Dekhun TV
                </span>
              </div>
            </div>
            <p className="text-sm text-white/50 leading-relaxed font-bn-sans">
              {lang === 'en'
                ? "Bangladesh's most trusted bilingual news portal."
                : 'বাংলাদেশের সবচেয়ে নির্ভরযোগ্য দ্বিভাষিক সংবাদ পোর্টাল।'}
            </p>

            {/* Social */}
            <div className="flex gap-3 mt-5">
              {SOCIAL_LINKS.map((social) => (
                <a
                  key={social.icon}
                  href={social.href}
                  aria-label={social.label}
                  className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-sm hover:bg-brand transition"
                >
                  {social.icon === 'fb' && 'f'}
                  {social.icon === 'yt' && '▶'}
                  {social.icon === 'tw' && '𝕏'}
                </a>
              ))}
            </div>
          </div>

          {/* Link columns */}
          {FOOTER_LINKS.map((col) => (
            <div key={col.title}>
              <h4 className="text-sm font-bold text-white mb-4 font-bn-sans">
                {lang === 'en' ? col.titleEn : col.title}
              </h4>
              <ul className="space-y-2.5">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-white/50 hover:text-brand transition font-bn-sans"
                    >
                      {lang === 'en' ? link.labelEn : link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* App / Newsletter */}
          <div>
            <h4 className="text-sm font-bold text-white mb-4 font-bn-sans">
              {t('stay_connected')}
            </h4>
            <p className="text-sm text-white/50 mb-4 font-bn-sans">
              {t('subscribe_desc')}
            </p>
            <button className="px-5 py-2.5 bg-brand hover:bg-brand-dark text-white text-sm font-semibold rounded-lg transition font-ui">
              🔔 Subscribe
            </button>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-white/10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-white/30 font-ui">
            © {new Date().getFullYear()} Dekhun TV. {t('all_rights')}
          </p>
        </div>
      </div>
    </footer>
  );
}
