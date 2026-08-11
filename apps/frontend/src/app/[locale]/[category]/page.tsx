import type { Metadata } from 'next';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import CategoryPageClient from '@/components/CategoryPageClient';
import type { Article, Category, Tag, ApiResponse } from '@/lib/types';

const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/* ── Data fetching ───────────────────────────────────────── */
async function getCategory(slug: string): Promise<Category | null> {
  try {
    const res = await fetch(`${API}/categories/${slug}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      // Fallback: try the list endpoint
      const listRes = await fetch(`${API}/categories`, { cache: 'no-store' });
      if (!listRes.ok) return null;
      const json = (await listRes.json()) as ApiResponse<Category[]>;
      return json.data?.find((c) => c.slug === slug) ?? null;
    }
    const json = (await res.json()) as ApiResponse<Category>;
    return json.data ?? null;
  } catch {
    return null;
  }
}

async function getCategoryArticles(
  slug: string,
  page: number,
): Promise<{ articles: Article[]; total: number; totalPages: number }> {
  try {
    const res = await fetch(
      `${API}/articles?status=PUBLISHED&category=${slug}&page=${page}&limit=20&sort=publishedAt&order=desc`,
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

interface TagWithCount extends Tag {
  _count?: { articleTags: number };
}

async function getCategoryTags(slug: string): Promise<TagWithCount[]> {
  try {
    const res = await fetch(`${API}/tags?category=${slug}`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = (await res.json()) as ApiResponse<TagWithCount[]>;
    return json.data ?? [];
  } catch {
    return [];
  }
}

async function getMostRead(): Promise<Article[]> {
  try {
    const res = await fetch(`${API}/articles/most-read?limit=5`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = (await res.json()) as ApiResponse<Article[]>;
    return json.data ?? [];
  } catch {
    return [];
  }
}

/* ── Metadata ───────────────────────────────────────────── */
interface PageProps {
  params: { category: string };
  searchParams: { page?: string };
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const category = await getCategory(params.category);
  const name = category?.nameBn ?? params.category;

  return {
    title: `${name} — দেখুন টিভি`,
    description: `${name} বিভাগের সর্বশেষ খবর — দেখুন টিভি`,
    alternates: {
      canonical: `${SITE_URL}/${params.category}`,
    },
    openGraph: {
      title: `${name} — দেখুন টিভি`,
      description: `${name} বিভাগের সর্বশেষ খবর`,
      url: `${SITE_URL}/${params.category}`,
      type: 'website',
    },
  };
}

/* ── Page ────────────────────────────────────────────────── */
export default async function CategoryPage({ params, searchParams }: PageProps) {
  const page = Number(searchParams.page) || 1;

  const [category, { articles, totalPages }, tags, mostRead] = await Promise.all([
    getCategory(params.category),
    getCategoryArticles(params.category, page),
    getCategoryTags(params.category),
    getMostRead(),
  ]);

  const categoryName = category?.nameBn ?? params.category;

  return (
    <>
      <SiteHeader />

      <CategoryPageClient
        categoryName={categoryName}
        categoryNameEn={category?.nameEn}
        categorySlug={params.category}
        tags={tags}
        allArticles={articles}
        totalPages={totalPages}
        currentPage={page}
        mostRead={mostRead}
      />

      <SiteFooter />
    </>
  );
}
