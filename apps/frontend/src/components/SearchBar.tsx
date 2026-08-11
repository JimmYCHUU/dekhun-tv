'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { ApiResponse } from '@/lib/types';
import { sanitizeHighlight } from '@/lib/sanitize';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

interface SearchHit {
  id: string;
  slug: string;
  titleBn: string;
  titleEn?: string;
  categorySlug: string;
  categoryNameBn: string;
  featuredImageUrl?: string;
  publishedAt?: string;
  _formatted?: {
    titleBn?: string;
    titleEn?: string;
    subHeadline?: string;
  };
}

/**
 * SearchBar with live autocomplete.
 * Debounces input by 300ms, fetches suggestions from MeiliSearch.
 */
export default function SearchBar() {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SearchHit[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Debounced search
  useEffect(() => {
    if (!query.trim() || query.length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${API_BASE}/search?q=${encodeURIComponent(query)}&limit=6`,
        );
        if (res.ok) {
          const json = (await res.json()) as ApiResponse<SearchHit[]>;
          setSuggestions(json.data ?? []);
          setIsOpen(true);
        }
      } catch {
        // Silently fail
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim()) {
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
      setIsOpen(false);
      inputRef.current?.blur();
    }
  }

  return (
    <div ref={wrapperRef} className="relative">
      <form onSubmit={handleSubmit} className="flex items-center">
        <div className="relative">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => suggestions.length > 0 && setIsOpen(true)}
            placeholder="খবর খুঁজুন..."
            className="w-40 md:w-56 py-1.5 pl-8 pr-3 text-sm bg-subtle/60 border border-subtle rounded-lg text-ink placeholder:text-ink/30 focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand transition font-bn-sans"
          />
          {/* Search icon */}
          <svg
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink/30"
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
          {loading && (
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-brand/30 border-t-brand rounded-full animate-spin" />
          )}
        </div>
      </form>

      {/* Autocomplete dropdown */}
      {isOpen && suggestions.length > 0 && (
        <div className="absolute right-0 top-full mt-1 w-80 bg-white rounded-xl shadow-xl border border-subtle z-50 overflow-hidden">
          <div className="py-1">
            {suggestions.map((hit) => (
              <Link
                key={hit.id}
                href={`/${hit.categorySlug || 'news'}/${hit.slug}`}
                onClick={() => {
                  setIsOpen(false);
                  setQuery('');
                }}
                className="flex items-start gap-3 px-4 py-3 hover:bg-subtle/50 transition"
              >
                <div className="flex-1 min-w-0">
                  <p
                    className="text-sm font-bn-sans font-medium text-ink line-clamp-2 leading-snug"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeHighlight(
                        hit._formatted?.titleBn || hit.titleBn,
                      ),
                    }}
                  />
                  <span className="text-[11px] text-brand font-ui mt-1 block">
                    {hit.categoryNameBn}
                  </span>
                </div>
              </Link>
            ))}
          </div>
          {/* Full search link */}
          <div className="border-t border-subtle px-4 py-2.5">
            <button
              onClick={() => {
                router.push(`/search?q=${encodeURIComponent(query)}`);
                setIsOpen(false);
              }}
              className="text-sm text-brand hover:text-brand-dark font-medium transition font-ui"
            >
              &quot;{query}&quot; এর সকল ফলাফল →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
