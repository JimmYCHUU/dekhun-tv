'use client';

import { Suspense, useState, useEffect, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import AdSlot from '@/components/AdSlot';
import type { ApiResponse, PaginationMeta } from '@/lib/types';

const API_BASE = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

/**
 * Sanitise MeiliSearch highlight HTML.
 * Only allow <em>…</em> tags (used by MeiliSearch for highlighting).
 * Everything else is escaped to prevent XSS via injected search terms.
 */
function sanitizeHighlight(html: string): string {
  const EM_OPEN_PH = '\x00EM_O\x00';
  const EM_CLOSE_PH = '\x00EM_C\x00';
  let safe = html
    .replace(/<em>/g, EM_OPEN_PH)
    .replace(/<\/em>/g, EM_CLOSE_PH);
  safe = safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
  safe = safe
    .replaceAll(EM_OPEN_PH, '<em>')
    .replaceAll(EM_CLOSE_PH, '</em>');
  return safe;
}

interface SearchHit {
  id: string;
  slug: string;
  titleBn: string;
  titleEn?: string;
  subHeadline?: string;
  categorySlug: string;
  categoryNameBn: string;
  authorName: string;
  featuredImageUrl?: string;
  isBreaking: boolean;
  publishedAt?: string;
  _formatted?: {
    titleBn?: string;
    titleEn?: string;
    subHeadline?: string;
  };
}

interface SearchMeta extends PaginationMeta {
  processingTimeMs: number;
  query: string;
}

const CATEGORY_FILTERS = [
  { slug: '', label: 'সব বিভাগ' },
  { slug: 'politics', label: 'রাজনীতি' },
  { slug: 'entertainment', label: 'বিনোদন' },
  { slug: 'sports', label: 'খেলাধুলা' },
  { slug: 'business', label: 'অর্থনীতি' },
  { slug: 'international', label: 'আন্তর্জাতিক' },
];

function SearchContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQuery = searchParams.get('q') || '';
  const initialCategory = searchParams.get('category') || '';
  const initialPage = parseInt(searchParams.get('page') || '1', 10);

  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(initialPage);
  const [results, setResults] = useState<SearchHit[]>([]);
  const [meta, setMeta] = useState<SearchMeta | null>(null);
  const [loading, setLoading] = useState(false);

  const performSearch = useCallback(
    async (searchQuery: string, searchCategory: string, searchPage: number) => {
      if (!searchQuery.trim()) return;

      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set('q', searchQuery);
        if (searchCategory) params.set('category', searchCategory);
        if (dateFrom) params.set('from', dateFrom);
        if (dateTo) params.set('to', dateTo);
        params.set('page', searchPage.toString());
        params.set('limit', '12');

        const res = await fetch(`${API_BASE}/search?${params.toString()}`);
        if (res.ok) {
          const json = (await res.json()) as ApiResponse<SearchHit[]> & {
            meta: SearchMeta;
          };
          setResults(json.data ?? []);
          setMeta(json.meta);
        }
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    },
    [dateFrom, dateTo],
  );

  // Search on mount and when params change
  useEffect(() => {
    if (initialQuery) {
      performSearch(initialQuery, initialCategory, initialPage);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, initialCategory, initialPage]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    const params = new URLSearchParams();
    params.set('q', query);
    if (category) params.set('category', category);
    router.push(`/search?${params.toString()}`);
    performSearch(query, category, 1);
  }

  function handleCategoryChange(slug: string) {
    setCategory(slug);
    setPage(1);
    const params = new URLSearchParams();
    params.set('q', query);
    if (slug) params.set('category', slug);
    router.push(`/search?${params.toString()}`);
    performSearch(query, slug, 1);
  }

  function handlePageChange(newPage: number) {
    setPage(newPage);
    const params = new URLSearchParams();
    params.set('q', query);
    if (category) params.set('category', category);
    params.set('page', newPage.toString());
    router.push(`/search?${params.toString()}`);
    performSearch(query, category, newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <>
      <SiteHeader />

      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* Search header */}
        <div className="mb-8">
          <h1 className="font-bn-serif text-2xl font-bold text-ink mb-4">
            সংবাদ অনুসন্ধান
          </h1>

          {/* Search form */}
          <form onSubmit={handleSearch} className="flex gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="কী খুঁজছেন? বাংলা বা English এ লিখুন..."
                className="w-full py-3 pl-11 pr-4 text-base bg-white border border-subtle rounded-xl text-ink placeholder:text-ink/30 focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand transition font-bn-sans"
              />
              <svg
                className="absolute left-4 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-ink/30"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </div>
            <button
              type="submit"
              className="px-6 py-3 bg-brand hover:bg-brand-dark text-white font-semibold rounded-xl transition font-ui"
            >
              অনুসন্ধান
            </button>
          </form>
        </div>

        <div className="flex flex-col lg:flex-row gap-8">
          {/* Sidebar filters */}
          <aside className="w-full lg:w-64 shrink-0 space-y-6">
            {/* Category filter */}
            <div className="bg-white rounded-xl border border-subtle p-5">
              <h3 className="text-sm font-bold text-ink mb-3 font-bn-sans">
                বিভাগ ফিল্টার
              </h3>
              <div className="space-y-1">
                {CATEGORY_FILTERS.map((cat) => (
                  <button
                    key={cat.slug}
                    onClick={() => handleCategoryChange(cat.slug)}
                    className={`w-full text-left px-3 py-2 text-sm rounded-lg transition font-bn-sans ${
                      category === cat.slug
                        ? 'bg-brand text-white font-medium'
                        : 'text-ink/70 hover:bg-subtle/50'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Date filter */}
            <div className="bg-white rounded-xl border border-subtle p-5">
              <h3 className="text-sm font-bold text-ink mb-3 font-bn-sans">
                তারিখ ফিল্টার
              </h3>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-ink/50 font-ui block mb-1">
                    থেকে
                  </label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-subtle rounded-lg text-ink font-ui focus:outline-none focus:ring-2 focus:ring-brand/30"
                  />
                </div>
                <div>
                  <label className="text-xs text-ink/50 font-ui block mb-1">
                    পর্যন্ত
                  </label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-subtle rounded-lg text-ink font-ui focus:outline-none focus:ring-2 focus:ring-brand/30"
                  />
                </div>
                <button
                  onClick={() => performSearch(query, category, 1)}
                  className="w-full py-2 text-sm bg-subtle hover:bg-subtle/80 text-ink/70 rounded-lg transition font-ui"
                >
                  তারিখ প্রয়োগ করুন
                </button>
              </div>
            </div>

            <AdSlot size="300x250" />
          </aside>

          {/* Search results */}
          <div className="flex-1 min-w-0">
            {/* Results meta */}
            {meta && (
              <div className="flex items-center justify-between mb-5">
                <p className="text-sm text-ink/50 font-ui">
                  <span className="font-medium text-ink">
                    &quot;{meta.query}&quot;
                  </span>{' '}
                  এর জন্য{' '}
                  <span className="font-medium text-ink">
                    {meta.total.toLocaleString('bn-BD')}
                  </span>{' '}
                  টি ফলাফল পাওয়া গেছে
                  <span className="text-ink/30 ml-1">
                    ({meta.processingTimeMs}ms)
                  </span>
                </p>
              </div>
            )}

            {/* Loading */}
            {loading && (
              <div className="flex justify-center py-16">
                <div className="w-8 h-8 border-3 border-subtle border-t-brand rounded-full animate-spin" />
              </div>
            )}

            {/* Empty state */}
            {!loading && meta && results.length === 0 && (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">🔍</div>
                <h2 className="font-bn-serif text-xl font-bold text-ink mb-2">
                  কোনো ফলাফল পাওয়া যায়নি
                </h2>
                <p className="text-sm text-ink/50 font-bn-sans">
                  অন্য কীওয়ার্ড দিয়ে আবার চেষ্টা করুন
                </p>
              </div>
            )}

            {/* Results list */}
            {!loading && results.length > 0 && (
              <div className="space-y-5">
                {results.map((hit) => (
                  <Link
                    key={hit.id}
                    href={`/${hit.categorySlug || 'news'}/${hit.slug}`}
                    className="flex gap-4 p-4 bg-white rounded-xl border border-subtle hover:border-brand/20 hover:shadow-sm transition group"
                  >
                    {/* Image */}
                    {hit.featuredImageUrl && (
                      <div className="shrink-0 w-32 sm:w-40 aspect-[16/10] rounded-lg overflow-hidden bg-subtle relative">
                        <Image
                          src={hit.featuredImageUrl}
                          alt={hit.titleBn}
                          fill
                          className="object-cover group-hover:scale-105 transition-transform duration-500"
                          sizes="160px"
                          unoptimized
                        />
                      </div>
                    )}

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-[11px] font-semibold text-brand uppercase tracking-wider font-ui">
                          {hit.categoryNameBn}
                        </span>
                        {hit.isBreaking && (
                          <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                        )}
                      </div>
                      <h3
                        className="font-bn-serif text-lg font-bold text-ink leading-snug group-hover:text-brand transition line-clamp-2 mb-1"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeHighlight(hit._formatted?.titleBn || hit.titleBn),
                        }}
                      />
                      {(hit._formatted?.subHeadline || hit.subHeadline) && (
                        <p
                          className="text-sm text-ink/50 font-bn-sans line-clamp-2"
                          dangerouslySetInnerHTML={{
                            __html: sanitizeHighlight(
                              hit._formatted?.subHeadline ||
                              hit.subHeadline ||
                              '',
                            ),
                          }}
                        />
                      )}
                      <div className="flex items-center gap-3 mt-2 text-xs text-ink/40 font-ui">
                        <span>{hit.authorName}</span>
                        {hit.publishedAt && (
                          <>
                            <span>·</span>
                            <time dateTime={hit.publishedAt}>
                              {new Date(hit.publishedAt).toLocaleDateString(
                                'bn-BD',
                                {
                                  day: 'numeric',
                                  month: 'long',
                                  year: 'numeric',
                                },
                              )}
                            </time>
                          </>
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {/* Pagination */}
            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-8">
                <button
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1}
                  className="px-4 py-2 text-sm border border-subtle rounded-lg hover:bg-subtle/50 transition font-ui disabled:opacity-30"
                >
                  ← আগে
                </button>
                {Array.from({ length: Math.min(meta.totalPages, 5) }, (_, i) => {
                  const p =
                    page <= 3
                      ? i + 1
                      : page >= meta.totalPages - 2
                        ? meta.totalPages - 4 + i
                        : page - 2 + i;
                  if (p < 1 || p > meta.totalPages) return null;
                  return (
                    <button
                      key={p}
                      onClick={() => handlePageChange(p)}
                      className={`w-10 h-10 text-sm rounded-lg transition font-ui ${
                        p === page
                          ? 'bg-brand text-white font-medium'
                          : 'border border-subtle hover:bg-subtle/50'
                      }`}
                    >
                      {p.toLocaleString('bn-BD')}
                    </button>
                  );
                })}
                <button
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page >= (meta?.totalPages ?? 1)}
                  className="px-4 py-2 text-sm border border-subtle rounded-lg hover:bg-subtle/50 transition font-ui disabled:opacity-30"
                >
                  পরে →
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <>
          <SiteHeader />
          <main className="max-w-7xl mx-auto px-4 py-6">
            <div className="flex justify-center py-16">
              <div className="w-8 h-8 border-3 border-subtle border-t-brand rounded-full animate-spin" />
            </div>
          </main>
          <SiteFooter />
        </>
      }
    >
      <SearchContent />
    </Suspense>
  );
}
