import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import BreakingTicker from '@/components/BreakingTicker';
import HeroSection from '@/components/HeroSection';
import MostReadSidebar from '@/components/MostReadSidebar';
import ArticleCard from '@/components/ArticleCard';
import CategorySection from '@/components/CategorySection';
import AdSlot from '@/components/AdSlot';
import type { Article, ApiResponse } from '@/lib/types';

const API = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

/* ── Server-side data fetching ──────────────────────────── */
async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as ApiResponse<T>;
    return json.data;
  } catch {
    return null;
  }
}

/* ── Page ────────────────────────────────────────────────── */
export default async function HomePage() {
  // Fetch all data in parallel
  const [
    mostRead,
    latestNews,
    featuredArticles,
  ] = await Promise.all([
    fetchJson<Article[]>(`${API}/articles/most-read?limit=8`),
    fetchJson<Article[]>(`${API}/articles?status=PUBLISHED&limit=8&sort=publishedAt&order=desc`),
    fetchJson<Article[]>(`${API}/articles?status=PUBLISHED&limit=4&sort=publishedAt&order=desc`),
  ]);

  const hero = featuredArticles?.[0];
  const secondaryHero = featuredArticles?.slice(1, 4) ?? [];
  const allMostRead = mostRead ?? [];
  const allLatest = latestNews ?? [];

  // Fetch articles per category
  const CATEGORY_SLUGS = ['politics', 'entertainment', 'sports', 'business', 'international'];

  const categoryArticles = await Promise.all(
    CATEGORY_SLUGS.map(async (slug) => {
      const articles = await fetchJson<Article[]>(
        `${API}/articles?status=PUBLISHED&category=${slug}&limit=4`,
      );
      return { slug, articles: articles ?? [] };
    }),
  );

  return (
    <>
      <SiteHeader />
      <BreakingTicker />

      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* ── Hero section ────────────────────────────── */}
        <HeroSection hero={hero ?? null} secondaryArticles={secondaryHero} />

        {/* ── Latest News + Most Read Bento Section ──── */}
        <section className="mb-10">
          <div className="flex flex-col lg:flex-row gap-8">
            {/* Latest news grid — 70% */}
            <div className="flex-1 min-w-0">
              <div className="border-b-2 border-brand mb-5">
                <h2 className="font-bn-serif text-xl font-bold text-ink pb-2">
                  সর্বশেষ সংবাদ
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {allLatest.slice(0, 6).map((article) => (
                  <ArticleCard key={article.id} article={article} size="small" variant="bento" />
                ))}
              </div>
            </div>

            {/* Most Read sidebar — 30% */}
            <aside className="w-full lg:w-80 shrink-0">
              <div className="lg:sticky lg:top-20">
                <MostReadSidebar articles={allMostRead.slice(0, 8)} />
              </div>
            </aside>
          </div>
        </section>

        {/* ── Category sections ──────────────────────── */}
        {categoryArticles.map((cat) => (
          <CategorySection
            key={cat.slug}
            slug={cat.slug}
            articles={cat.articles}
          />
        ))}

        <AdSlot size="728x90" />
      </main>

      <SiteFooter />
    </>
  );
}
