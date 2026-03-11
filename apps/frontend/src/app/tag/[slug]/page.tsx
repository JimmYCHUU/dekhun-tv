import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import type { Article, Tag, ApiResponse } from '@/lib/types';

const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/* ── Data fetching ──────────────────────────────────────── */
async function getTag(slug: string): Promise<Tag | null> {
  try {
    const res = await fetch(`${API}/tags/${slug}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ApiResponse<Tag>;
    return json.data ?? null;
  } catch {
    return null;
  }
}

async function getTagArticles(
  tagSlug: string,
  page: number,
): Promise<{ articles: Article[]; total: number; totalPages: number }> {
  try {
    const res = await fetch(
      `${API}/articles?tag=${tagSlug}&limit=12&page=${page}`,
      { cache: 'no-store' },
    );
    if (!res.ok) return { articles: [], total: 0, totalPages: 0 };
    const json = (await res.json()) as ApiResponse<Article[]>;
    return {
      articles: json.data ?? [],
      total: json.meta?.total ?? 0,
      totalPages: json.meta?.totalPages ?? 0,
    };
  } catch {
    return { articles: [], total: 0, totalPages: 0 };
  }
}

function timeAgo(dateStr?: string): string {
  if (!dateStr) return '';
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return 'এইমাত্র';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} মিনিট আগে`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ঘণ্টা আগে`;
  const days = Math.floor(hours / 24);
  return `${days} দিন আগে`;
}

/* ── Metadata ───────────────────────────────────────────── */
interface PageProps {
  params: { slug: string };
  searchParams: { page?: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const tag = await getTag(params.slug);
  const name = tag?.nameBn ?? params.slug;

  return {
    title: `${name} — ট্যাগ — দেখুন টিভি`,
    description: `${name} ট্যাগের সর্বশেষ খবর — দেখুন টিভি`,
    alternates: { canonical: `${SITE_URL}/tag/${params.slug}` },
  };
}

/* ── Page ────────────────────────────────────────────────── */
export default async function TagPage({ params, searchParams }: PageProps) {
  const page = Number(searchParams.page) || 1;
  const [tag, { articles, totalPages }] = await Promise.all([
    getTag(params.slug),
    getTagArticles(params.slug, page),
  ]);

  const tagName = tag?.nameBn ?? params.slug;

  return (
    <>
      <SiteHeader />

      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 text-sm font-ui mb-2">
            <Link href="/" className="text-ink/40 hover:text-brand transition">
              প্রচ্ছদ
            </Link>
            <span className="text-ink/20">/</span>
            <span className="text-ink/40">ট্যাগ</span>
            <span className="text-ink/20">/</span>
            <span className="text-ink font-medium">{tagName}</span>
          </div>
          <h1 className="font-bn-serif text-3xl font-bold text-ink flex items-center gap-3">
            <span className="px-3 py-1 bg-brand text-white text-sm rounded-full font-medium">
              ট্যাগ
            </span>
            {tagName}
          </h1>
          {tag?.nameEn && (
            <p className="text-sm text-ink/40 font-ui mt-1 ml-[70px]">
              {tag.nameEn}
            </p>
          )}
        </div>

        {/* Articles */}
        {articles.length === 0 ? (
          <div className="text-center py-16 text-ink/40 font-bn-sans">
            <p className="text-lg mb-2">এই ট্যাগে কোনো খবর নেই।</p>
            <Link
              href="/"
              className="text-brand hover:text-brand-dark text-sm font-medium transition"
            >
              ← হোমপেজে ফিরে যান
            </Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {articles.map((article) => (
                <Link
                  key={article.id}
                  href={`/${article.category?.slug ?? 'news'}/${article.slug}`}
                  className="group rounded-xl border border-subtle/60 bg-white overflow-hidden hover:shadow-lg transition-shadow"
                >
                  <div className="aspect-[16/10] relative">
                    {article.featuredImageUrl ? (
                      <Image
                        src={article.featuredImageUrl}
                        alt={article.titleBn}
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        unoptimized
                      />
                    ) : (
                      <div className="w-full h-full bg-subtle" />
                    )}
                  </div>
                  <div className="p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-bold text-brand">
                        {article.category?.nameBn}
                      </span>
                      <span className="text-xs text-ink/40">
                        {timeAgo(article.publishedAt)}
                      </span>
                    </div>
                    <h3 className="font-bn-serif text-base font-bold text-ink leading-snug line-clamp-2 group-hover:text-brand transition-colors">
                      {article.titleBn}
                    </h3>
                    {article.subHeadline && (
                      <p className="text-ink/50 text-sm line-clamp-1 mt-1">
                        {article.subHeadline}
                      </p>
                    )}
                  </div>
                </Link>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-10">
                {page > 1 && (
                  <Link
                    href={`/tag/${params.slug}?page=${page - 1}`}
                    className="px-5 py-2 text-sm font-medium border border-subtle rounded-lg hover:border-brand transition font-ui"
                  >
                    ← আগের পাতা
                  </Link>
                )}
                <span className="px-4 py-2 text-sm text-ink/40 font-ui">
                  পাতা {page} / {totalPages}
                </span>
                {page < totalPages && (
                  <Link
                    href={`/tag/${params.slug}?page=${page + 1}`}
                    className="px-5 py-2 text-sm font-medium border border-subtle rounded-lg hover:border-brand transition font-ui"
                  >
                    পরের পাতা →
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </main>

      <SiteFooter />
    </>
  );
}
