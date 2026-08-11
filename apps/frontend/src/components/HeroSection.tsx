import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import { Link } from '@/i18n/routing';
import ArticleCard from '@/components/ArticleCard';
import RelativeTime from '@/components/RelativeTime';
import type { Article } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * The front-page lead package: one splash plus the stories ranked beneath it.
 *
 * A **server component**. The previous hero was `'use client'` only to read the
 * language, and carried its own copy of `timeAgo` — one of five.
 *
 * The lead is deliberately *not* an `<ArticleCard variant="overlay">`. Two
 * things separate it from every other tile on the site and both are structural
 * rather than cosmetic: it carries the page's single `<h1>`, and it is the one
 * image on the page marked `priority`. Everything below it routes through
 * ArticleCard.
 */

interface HeroSectionProps {
  lead: Article | null;
  secondary: Article[];
  locale: Locale;
}

export default async function HeroSection({
  lead,
  secondary,
  locale,
}: HeroSectionProps) {
  // No lead means no package. The caller decides what to show instead; a hero
  // that renders an empty frame is worse than one that stands down.
  if (!lead) return null;

  const [t, tBreaking] = await Promise.all([
    getTranslations('home'),
    getTranslations('breaking'),
  ]);

  const title = locale === 'en' && lead.titleEn ? lead.titleEn : lead.titleBn;
  const deck =
    locale === 'en' && lead.subHeadlineEn ? lead.subHeadlineEn : lead.subHeadline;
  const categoryName = lead.category
    ? locale === 'en'
      ? (lead.category.nameEn ?? lead.category.nameBn)
      : lead.category.nameBn
    : '';
  const href = `/${lead.category?.slug ?? 'news'}/${lead.slug}`;

  // With nothing beside it the splash takes the full grid. A lead pinned to
  // two-thirds with a third of the row empty reads as a failed layout, and the
  // API returning a single article is exactly when that happens.
  const hasSecondary = secondary.length > 0;

  return (
    <section aria-labelledby="lead-headline" className="grid gap-x-10 gap-y-10 lg:grid-cols-12">
      {/* ── Splash ─────────────────────────────────────────────────────────
          Photo-led at every breakpoint, but taller than wide on phones: a
          16/9 crop leaves a three-line Bengali headline nowhere to sit. */}
      <article className={`group ${hasSecondary ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
        <Link
          href={href}
          className="relative block aspect-[3/4] overflow-hidden rounded-lg bg-surface-inverse sm:aspect-[16/10]"
        >
          {lead.featuredImageUrl ? (
            <Image
              src={lead.featuredImageUrl}
              alt=""
              fill
              sizes={
                hasSecondary
                  ? '(max-width: 1024px) 100vw, 66vw'
                  : '(max-width: 1024px) 100vw, 82rem'
              }
              // The single LCP image on the page. Nothing else gets this.
              priority
              className="object-cover transition-transform duration-[600ms] ease-out motion-safe:group-hover:scale-[1.02]"
            />
          ) : (
            // A lead without art still has to fill the frame — an empty box at
            // this size reads as a broken page, not as a design.
            <div className="absolute inset-0 bg-gradient-to-br from-brand-800 to-surface-inverse grain" />
          )}

          <div className="absolute inset-0 scrim-editorial" />

          <div className="relative flex h-full flex-col justify-end gap-3 p-5 sm:p-8 lg:p-10">
            <div className="flex items-center gap-2.5">
              {lead.isBreaking && (
                <span className="inline-flex items-center gap-1.5 bg-live px-2 py-1 text-label-xs font-bold uppercase text-live-contrast">
                  <span
                    className="size-1.5 rounded-full bg-current motion-safe:animate-live-pulse"
                    aria-hidden="true"
                  />
                  {tBreaking('label')}
                </span>
              )}
              {categoryName && (
                <span className="text-label-sm font-semibold uppercase text-white/75">
                  {categoryName}
                </span>
              )}
            </div>

            <h1
              id="lead-headline"
              className="max-w-[22ch] font-bn-display text-head-lg font-bold text-balance text-white [text-shadow:0_1px_16px_rgb(0_0_0/0.4)] sm:text-head-xl lg:text-display-sm"
            >
              {title}
            </h1>

            {deck && (
              <p className="hidden max-w-[52ch] text-lede text-pretty text-white/75 line-clamp-2 sm:block">
                {deck}
              </p>
            )}

            <div className="flex items-center gap-2 text-label-sm text-white/60">
              {lead.author?.name && (
                <>
                  <span className="truncate">{lead.author.name}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <RelativeTime date={lead.publishedAt ?? lead.createdAt} />
            </div>
          </div>
        </Link>
      </article>

      {/* ── Ranked beside it ───────────────────────────────────────────────
          A divided list rather than a row of tiles: three equal cards next to
          the splash would compete with it, and the whole point of a lead is
          that nothing on the page competes with it. */}
      {hasSecondary && (
        <div className="lg:col-span-4">
          <h2 className="border-t-2 border-content pt-3 font-bn-display text-head-xs font-bold uppercase tracking-wide text-content">
            {t('topStories')}
          </h2>
          <ul className="mt-4 divide-y divide-line">
            {secondary.map((article) => (
              <li key={article.id} className="py-4 first:pt-0 last:pb-0">
                <ArticleCard
                  article={article}
                  locale={locale}
                  variant="inline"
                  size="sm"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
