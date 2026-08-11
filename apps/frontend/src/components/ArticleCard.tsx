import Image from 'next/image';
import { Link } from '@/i18n/routing';
import RelativeTime from '@/components/RelativeTime';
import type { Article } from '@/lib/types';
import type { Locale } from '@/i18n/routing';

/**
 * A story on a front page.
 *
 * Deliberately NOT a card. Cards wrap every story in identical chrome, which
 * flattens a front page into a grid of equal-weight tiles regardless of what
 * the stories are actually worth — the single thing that makes a news site
 * read as assembled rather than edited. There is no border, no background, no
 * shadow and no radius on the container here. Separation comes from the rule
 * system and from whitespace; hierarchy comes from type size and image scale.
 *
 * The section label lives in the dateline WITH the timestamp, never stacked
 * above the headline. A label above every headline is an eyebrow — decorative
 * metadata competing with the thing it labels — and on a page of twelve
 * stories it produces twelve small orange words shouting in unison. In print
 * the section is established by the page, not repeated per item.
 */

export type CardVariant =
  /** The lead. Image over a full-width headline. */
  | 'splash'
  /** Photo above headline. The workhorse. */
  | 'stacked'
  /** Headline first, small thumbnail beside it. For rails and dense lists. */
  | 'inline'
  /** Type only. Used where a rule and a headline carry the whole item. */
  | 'text';

export type CardSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * Scale dissonance is the point. A front page whose headlines step evenly
 * from 24px to 20px to 18px reads as a list; one that jumps from 60px to 17px
 * reads as an edited page with a lead story. The gaps here are deliberate.
 */
const HEADLINE: Record<CardSize, string> = {
  sm: 'text-[0.9375rem] leading-[1.35]',
  md: 'text-[1.1875rem] leading-[1.3] sm:text-[1.3125rem]',
  lg: 'text-[1.625rem] leading-[1.2] sm:text-[2rem]',
  xl: 'text-[2.25rem] leading-[1.06] sm:text-[3.25rem] lg:text-[3.75rem]',
};

/** Tighter tracking as type grows — optical compensation, not decoration. */
const TRACKING: Record<CardSize, string> = {
  sm: 'tracking-[-0.005em]',
  md: 'tracking-[-0.012em]',
  lg: 'tracking-[-0.022em]',
  xl: 'tracking-[-0.032em]',
};

interface Props {
  article: Article;
  locale: Locale;
  variant?: CardVariant;
  size?: CardSize;
  priority?: boolean;
  showDeck?: boolean;
  className?: string;
  imageSizes?: string;
  /** Rank numeral for most-read. Set as a graphic element, not a list marker. */
  rank?: number;
}

function headline(article: Article, locale: Locale): string {
  return locale === 'en' && article.titleEn ? article.titleEn : article.titleBn;
}

function deck(article: Article, locale: Locale): string | undefined {
  return locale === 'en' && article.subHeadlineEn
    ? article.subHeadlineEn
    : article.subHeadline;
}

function sectionName(article: Article, locale: Locale): string {
  if (!article.category) return '';
  return locale === 'en'
    ? (article.category.nameEn ?? article.category.nameBn)
    : article.category.nameBn;
}

function altText(article: Article, locale: Locale): string {
  const alt =
    locale === 'en' ? article.featuredImageAltEn : article.featuredImageAltBn;
  // Empty alt, not the headline: the headline is already the link's
  // accessible name, so repeating it makes a screen reader say it twice.
  return alt ?? '';
}

export default function ArticleCard({
  article,
  locale,
  variant = 'stacked',
  size = 'md',
  priority = false,
  showDeck = false,
  className = '',
  imageSizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
  rank,
}: Props) {
  const title = headline(article, locale);
  const href = `/${article.category?.slug ?? 'news'}/${article.slug}`;
  const image = article.featuredImageUrl;
  const isVideo = Boolean(article.videoUrl);

  const Meta = (
    <span className="dateline flex items-center gap-2">
      {article.isBreaking && (
        <span className="inline-flex items-center gap-1 text-live">
          <span
            className="size-[5px] rounded-full bg-live motion-safe:animate-live-pulse"
            aria-hidden="true"
          />
          LIVE
        </span>
      )}
      {isVideo && <span className="text-content-accent">VIDEO</span>}
      {sectionName(article, locale) && (
        <span className="truncate">{sectionName(article, locale)}</span>
      )}
      <span aria-hidden="true" className="text-border-strong">
        /
      </span>
      <RelativeTime date={article.publishedAt ?? article.createdAt} />
    </span>
  );

  /* ── Splash ────────────────────────────────────────────────────────
     The lead. Image sits above a headline that runs the full measure, the
     way a front page sets its top story — not text overlaid on a photo,
     which buries the headline in whatever the photograph happens to be. */
  if (variant === 'splash') {
    return (
      <article className={`group ${className}`}>
        <Link href={href} className="block">
          {image && (
            <div className="relative mb-5 aspect-[16/9] overflow-hidden bg-surface-sunken sm:aspect-[2/1]">
              <Image
                src={image}
                alt={altText(article, locale)}
                fill
                sizes="100vw"
                priority={priority}
                className="object-cover transition-transform duration-[900ms] ease-out motion-safe:group-hover:scale-[1.02]"
              />
              {isVideo && <PlayMark large />}
            </div>
          )}

          <h2
            className={`font-bn-display font-bold text-content text-balance ${HEADLINE.xl} ${TRACKING.xl}`}
          >
            <span className="headline-link">{title}</span>
          </h2>

          {showDeck && deck(article, locale) && (
            <p className="mt-4 max-w-[46ch] text-[1.0625rem] leading-relaxed text-content-secondary">
              {deck(article, locale)}
            </p>
          )}

          <div className="mt-4">{Meta}</div>
        </Link>
      </article>
    );
  }

  /* ── Inline ────────────────────────────────────────────────────────
     Headline first in the DOM and on the page; the thumbnail is support.
     A rank numeral, when present, is set large and in the accent as a
     graphic element — the numeral IS the ornament, so nothing else needs to
     be added to a most-read list. */
  if (variant === 'inline') {
    return (
      <article className={`group ${className}`}>
        <Link href={href} className="flex items-start gap-4">
          {typeof rank === 'number' && (
            <span
              aria-hidden="true"
              className="mt-0.5 w-7 shrink-0 font-sans text-[1.75rem] font-extrabold leading-none tracking-[-0.04em] text-accent/35 tabular-nums"
            >
              {rank}
            </span>
          )}

          <span className="min-w-0 flex-1">
            <h3 className={`font-bn-display font-semibold text-content ${HEADLINE[size]} ${TRACKING[size]}`}>
              <span className="headline-link">{title}</span>
            </h3>
            <span className="mt-2 block">{Meta}</span>
          </span>

          {image && !rank && (
            <span className="relative block size-[68px] shrink-0 overflow-hidden bg-surface-sunken sm:size-[84px]">
              <Image
                src={image}
                alt={altText(article, locale)}
                fill
                sizes="84px"
                className="object-cover transition-transform duration-panel ease-out motion-safe:group-hover:scale-[1.05]"
              />
            </span>
          )}
        </Link>
      </article>
    );
  }

  /* ── Text ──────────────────────────────────────────────────────────
     No image at all. A run of these under a section rule is what gives a
     front page its quiet passages — the contrast that makes the splash read
     as loud. */
  if (variant === 'text') {
    return (
      <article className={`group ${className}`}>
        <Link href={href} className="block">
          <h3 className={`font-bn-display font-semibold text-content ${HEADLINE[size]} ${TRACKING[size]}`}>
            <span className="headline-link">{title}</span>
          </h3>
          {showDeck && deck(article, locale) && (
            <p className="mt-2 text-body-sm leading-relaxed text-content-secondary">
              {deck(article, locale)}
            </p>
          )}
          <span className="mt-2 block">{Meta}</span>
        </Link>
      </article>
    );
  }

  /* ── Stacked ───────────────────────────────────────────────────────── */
  return (
    <article className={`group ${className}`}>
      <Link href={href} className="block">
        {image && (
          <div className="relative mb-3.5 aspect-[3/2] overflow-hidden bg-surface-sunken">
            <Image
              src={image}
              alt={altText(article, locale)}
              fill
              sizes={imageSizes}
              priority={priority}
              className="object-cover transition-transform duration-[900ms] ease-out motion-safe:group-hover:scale-[1.03]"
            />
            {isVideo && <PlayMark />}
          </div>
        )}

        <h3 className={`font-bn-display font-bold text-content text-balance ${HEADLINE[size]} ${TRACKING[size]}`}>
          <span className="headline-link">{title}</span>
        </h3>

        {showDeck && deck(article, locale) && (
          <p className="mt-2.5 text-body-sm leading-relaxed text-content-secondary">
            {deck(article, locale)}
          </p>
        )}

        <div className="mt-3">{Meta}</div>
      </Link>
    </article>
  );
}

/**
 * Play affordance. A drawn triangle in a square, not a rounded pill — the
 * geometry matches the mark, and a circle here would read as a borrowed
 * YouTube button.
 */
function PlayMark({ large = false }: { large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute bottom-0 left-0 grid place-items-center bg-accent text-accent-contrast ${
        large ? 'size-14' : 'size-10'
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className={large ? 'size-6 translate-x-px' : 'size-4 translate-x-px'}
      >
        <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
      </svg>
    </span>
  );
}
