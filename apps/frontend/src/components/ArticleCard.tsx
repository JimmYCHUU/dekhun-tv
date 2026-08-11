import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import { Link } from '@/i18n/routing';
import RelativeTime from '@/components/RelativeTime';
import type { Article } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * The single article card.
 *
 * Card markup was previously duplicated six times across the site — the hero's
 * secondary tiles, four separate treatments inside CategoryPageClient, the tag
 * page and the search results — each with its own hover scale, duration and
 * shadow. Two divergent "most read" designs existed as well. Everything now
 * routes through here.
 *
 * A **server component**. The old card was `'use client'` for one reason: it
 * called `useLanguage()` to pick a title. With the locale resolved on the
 * server, the entire article grid stops shipping as client JavaScript.
 *
 * Motion follows the Emil framework: a card is seen dozens of times per
 * session, so it gets restrained feedback — a short lift and a slow image
 * scale — never a decorative flourish. Hover is gated behind a real pointer,
 * because on touch `:hover` latches after a tap and leaves the image stuck at
 * its zoomed size.
 */

export type CardVariant =
  /** Photo above, headline below. The workhorse for grids. */
  | 'stacked'
  /** Thumbnail beside the headline. For dense lists and rails. */
  | 'inline'
  /** Photo fills the tile, headline sits over a scrim. For features. */
  | 'overlay';

export type CardSize = 'sm' | 'md' | 'lg';

const HEADLINE_SIZE: Record<CardSize, string> = {
  sm: 'text-head-xs',
  md: 'text-head-sm',
  lg: 'text-head-md md:text-head-lg',
};

const THUMB_SIZE: Record<CardSize, string> = {
  sm: 'w-20 h-16',
  md: 'w-28 h-20',
  lg: 'w-36 h-24',
};

interface ArticleCardProps {
  article: Article;
  locale: Locale;
  variant?: CardVariant;
  size?: CardSize;
  /** Marks the LCP image. Set on the first card above the fold, nowhere else. */
  priority?: boolean;
  /** Show the standfirst. Off in dense contexts where it only adds noise. */
  showDeck?: boolean;
  className?: string;
  /** Responsive `sizes` hint; wrong values here silently cost bandwidth. */
  imageSizes?: string;
}

/** Title in the reader's language, falling back rather than rendering blank. */
function headline(article: Article, locale: Locale): string {
  if (locale === 'en' && article.titleEn) return article.titleEn;
  return article.titleBn;
}

function categoryName(article: Article, locale: Locale): string {
  if (!article.category) return '';
  return locale === 'en'
    ? (article.category.nameEn ?? article.category.nameBn)
    : article.category.nameBn;
}

export default async function ArticleCard({
  article,
  locale,
  variant = 'stacked',
  size = 'md',
  priority = false,
  showDeck = false,
  className = '',
  imageSizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
}: ArticleCardProps) {
  const t = await getTranslations('article');
  const title = headline(article, locale);
  const href = `/${article.category?.slug ?? 'news'}/${article.slug}`;
  const hasImage = Boolean(article.featuredImageUrl);
  const isVideo = Boolean(article.videoUrl);

  /* ── Overlay ──────────────────────────────────────────────────────────
     Photo-led. Used where the image is the story. */
  if (variant === 'overlay') {
    return (
      <article className={`group relative ${className}`}>
        <Link
          href={href}
          className="block relative overflow-hidden rounded-lg bg-surface-inverse h-full"
        >
          {hasImage ? (
            <Image
              src={article.featuredImageUrl!}
              alt=""
              fill
              sizes={imageSizes}
              priority={priority}
              className="object-cover transition-transform duration-[600ms] ease-out motion-safe:group-hover:scale-[1.03]"
            />
          ) : (
            // A missing image must not collapse the tile; a flat brand wash
            // reads as intentional where an empty box reads as broken.
            <div className="absolute inset-0 bg-gradient-to-br from-brand-800 to-surface-inverse grain" />
          )}

          <div className="absolute inset-0 scrim-editorial" />

          <div className="relative flex h-full flex-col justify-end gap-2 p-5 sm:p-6">
            <CardKicker
              category={categoryName(article, locale)}
              breaking={article.isBreaking}
              video={isVideo}
              watchLabel={t('watch')}
              inverse
            />
            <h3
              className={`${HEADLINE_SIZE[size]} font-bn-display font-bold text-white text-balance [text-shadow:0_1px_12px_rgb(0_0_0/0.35)]`}
            >
              {title}
            </h3>
            {showDeck && article.subHeadline && (
              <p className="text-body-sm text-white/75 line-clamp-2 max-w-prose">
                {article.subHeadline}
              </p>
            )}
            <RelativeTime
              date={article.publishedAt ?? article.createdAt}
              className="text-label-sm text-white/60"
            />
          </div>
        </Link>
      </article>
    );
  }

  /* ── Inline ───────────────────────────────────────────────────────────
     Thumbnail beside the headline. Text first in the DOM so a screen reader
     reaches the headline before the decorative image. */
  if (variant === 'inline') {
    return (
      <article className={`group ${className}`}>
        <Link href={href} className="flex items-start gap-3.5">
          <div className="min-w-0 flex-1">
            <CardKicker
              category={categoryName(article, locale)}
              breaking={article.isBreaking}
              video={isVideo}
              watchLabel={t('watch')}
            />
            <h3
              className={`mt-1 ${HEADLINE_SIZE[size]} font-bn-display font-semibold text-content leading-snug line-clamp-3 transition-colors duration-fast ease-out motion-safe:group-hover:text-content-accent`}
            >
              {title}
            </h3>
            <RelativeTime
              date={article.publishedAt ?? article.createdAt}
              className="mt-1.5 block text-label-sm text-content-muted"
            />
          </div>

          {hasImage && (
            <div
              className={`relative shrink-0 overflow-hidden rounded-sm bg-surface-sunken ${THUMB_SIZE[size]}`}
            >
              <Image
                src={article.featuredImageUrl!}
                alt=""
                fill
                sizes="144px"
                className="object-cover transition-transform duration-panel ease-out motion-safe:group-hover:scale-[1.04]"
              />
              {isVideo && <VideoBadge compact />}
            </div>
          )}
        </Link>
      </article>
    );
  }

  /* ── Stacked ──────────────────────────────────────────────────────────
     The default. */
  return (
    <article className={`group ${className}`}>
      <Link href={href} className="flex h-full flex-col">
        {hasImage && (
          <div className="relative mb-3 aspect-[16/10] overflow-hidden rounded-md bg-surface-sunken">
            <Image
              src={article.featuredImageUrl!}
              alt=""
              fill
              sizes={imageSizes}
              priority={priority}
              className="object-cover transition-transform duration-[600ms] ease-out motion-safe:group-hover:scale-[1.03]"
            />
            {isVideo && <VideoBadge />}
          </div>
        )}

        <CardKicker
          category={categoryName(article, locale)}
          breaking={article.isBreaking}
          video={isVideo && !hasImage}
          watchLabel={t('watch')}
        />

        <h3
          className={`mt-1.5 ${HEADLINE_SIZE[size]} font-bn-display font-bold text-content text-balance transition-colors duration-fast ease-out motion-safe:group-hover:text-content-accent`}
        >
          {title}
        </h3>

        {showDeck && article.subHeadline && (
          <p className="mt-2 text-body-sm text-content-secondary line-clamp-2">
            {article.subHeadline}
          </p>
        )}

        <div className="mt-auto pt-2.5 flex items-center gap-2 text-label-sm text-content-muted">
          {article.author?.name && (
            <>
              <span className="truncate">{article.author.name}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <RelativeTime date={article.publishedAt ?? article.createdAt} />
        </div>
      </Link>
    </article>
  );
}

/**
 * The line above a headline: section, plus a live marker when the story is
 * breaking.
 *
 * The old breaking indicator was a bare red dot with no text, so it conveyed
 * nothing to a screen reader and nothing to anyone who did not already know
 * the convention.
 */
function CardKicker({
  category,
  breaking,
  video,
  watchLabel,
  inverse = false,
}: {
  category: string;
  breaking?: boolean;
  video?: boolean;
  watchLabel: string;
  inverse?: boolean;
}) {
  if (!category && !breaking && !video) return null;

  return (
    <div className="flex items-center gap-2">
      {breaking && (
        <span className="inline-flex items-center gap-1.5 text-label-xs font-bold uppercase text-live">
          <span
            className="size-1.5 rounded-full bg-live motion-safe:animate-live-pulse"
            aria-hidden="true"
          />
          LIVE
        </span>
      )}
      {video && (
        <span className="text-label-xs font-bold uppercase text-content-accent">
          {watchLabel}
        </span>
      )}
      {category && (
        <span
          className={`text-label-xs font-semibold uppercase truncate ${
            inverse ? 'text-white/70' : 'text-content-secondary'
          }`}
        >
          {category}
        </span>
      )}
    </div>
  );
}

/** Play affordance over a video thumbnail. */
function VideoBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`absolute grid place-items-center rounded-full bg-surface-inverse/70 text-white backdrop-blur-sm ${
        compact ? 'inset-0 m-auto size-7' : 'bottom-3 left-3 size-10'
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" className="size-4 translate-x-px">
        <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
      </svg>
    </span>
  );
}
