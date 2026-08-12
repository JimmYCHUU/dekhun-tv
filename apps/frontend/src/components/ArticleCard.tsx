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
 * the stories are actually worth — the single thing that makes a news site read
 * as assembled rather than edited. There is no border, no background, no shadow
 * and no radius on the container here. Separation comes from the rule system
 * and from whitespace; hierarchy comes from type size and image scale.
 *
 * The section label lives in the dateline WITH the timestamp, never stacked
 * above the headline. A label above every headline is an eyebrow — decorative
 * metadata competing with the thing it labels — and on a page of twelve stories
 * it produces twelve small orange words shouting in unison. In print the
 * section is established by the page, not repeated per item.
 *
 * ── The language attribute is load-bearing ─────────────────────────────────
 *
 * `lang` is set on the heading from whichever field actually rendered, not from
 * the page locale. On `/en` the headlines are still Bengali — `titleEn` is
 * nullable and is null on essentially every story — so the page's `lang="en"`
 * describes the furniture, not the type.
 *
 * That attribute is what drives the Bengali metrics in the type scale, where
 * each size carries a `:lang(bn)` correction for line-height and tracking. It
 * is also what stops a screen reader reading Bengali aloud with an English
 * voice, which it did on every English page.
 */

export type CardVariant =
  /** The lead. Image over a full-width headline. */
  | 'splash'
  /** Headline set into the photograph. The one moment the page goes cinematic. */
  | 'overlay'
  /** Photo above headline. The workhorse. */
  | 'stacked'
  /** Headline first, small thumbnail beside it. For rails and dense lists. */
  | 'inline'
  /** Type only. Used where a rule and a headline carry the whole item. */
  | 'text';

export type CardSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * Scale dissonance is the point. A front page whose headlines step evenly from
 * 24px to 20px to 18px reads as a list; one that jumps from 76px to 17px reads
 * as an edited page with a lead story. The gaps here are deliberate.
 *
 * These are the shared editorial tokens rather than arbitrary values, which is
 * what gives every headline its Bengali line-height and neutral tracking for
 * free. The previous map hard-coded `leading-[1.06] tracking-[-0.032em]` at the
 * lead size — Latin metrics on Bengali type — and that is precisely why the
 * lead headline's lines collided.
 */
const HEADLINE: Record<CardSize, string> = {
  sm: 'text-head-xs',
  md: 'text-head-sm sm:text-head-md',
  lg: 'text-head-lg',
  xl: 'text-head-xl sm:text-display-sm lg:text-display-md',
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

/** Which language actually rendered, so `lang` can be set on the element. */
function pick(
  bn: string | null | undefined,
  en: string | null | undefined,
  locale: Locale,
): { text: string; lang: 'bn' | 'en' } | null {
  if (locale === 'en' && en) return { text: en, lang: 'en' };
  if (bn) return { text: bn, lang: 'bn' };
  return null;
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
  // Empty alt, not the headline: the headline is already the link's accessible
  // name, so repeating it makes a screen reader say it twice.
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
  const title = pick(article.titleBn, article.titleEn, locale);
  const deck = pick(article.subHeadline, article.subHeadlineEn, locale);
  const href = `/${article.category?.slug ?? 'news'}/${article.slug}`;
  const image = article.featuredImageUrl;
  const isVideo = Boolean(article.videoUrl);

  if (!title) return null;

  const Meta = (
    <span className="dateline flex items-center gap-2">
      {article.isBreaking && (
        <span className="inline-flex items-center gap-1.5 text-live">
          <span className="tally-dot" aria-hidden="true" />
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

  /**
   * `lang` goes on the *heading*, not on this span.
   *
   * `letter-spacing` inherits. The type class that carries the tracking sits on
   * the h2/h3, so if the language attribute is only on an inner span the
   * heading never matches `:lang(bn)`, keeps its Latin tracking, and the
   * Bengali text inherits it anyway — which is exactly what was happening on
   * `/en`, where the headline is Bengali but the page is not.
   */
  const Headline = <span className="headline-link">{title.text}</span>;

  /* ── Overlay ──────────────────────────────────────────────────────────
     Headline set into the photograph, protected by a two-stop scrim. Used
     exactly once per page, on the lead. This is the moment the front page
     stops being a newspaper and remembers it belongs to a television
     channel — and it only works because nothing else on the page does it. */
  if (variant === 'overlay') {
    return (
      <article className={`group relative isolate overflow-hidden bg-studio-950 ${className}`}>
        {image && (
          <Image
            src={image}
            alt={altText(article, locale)}
            fill
            sizes="100vw"
            priority={priority}
            className="-z-10 object-cover transition-transform duration-[1200ms] ease-out motion-safe:group-hover:scale-[1.03]"
          />
        )}
        {/* Two scrims, not one. A single flat overlay either washes out the
            photograph or fails to protect the type; the vertical stop carries
            the bottom third where the headline sits, and the horizontal one
            covers the left edge where it starts. */}
        <div className="scrim-editorial absolute inset-0 -z-10" aria-hidden="true" />

        {/* The type is in normal flow inside a min-height box rather than
            absolutely positioned. Absolute positioning meant a four-line
            Bengali headline grew upward out of its container and had its first
            lines clipped by the frame — the taller the headline, the more of it
            disappeared. */}
        <Link
          href={href}
          className="shell flex min-h-[26rem] flex-col justify-end py-12 sm:min-h-[32rem] lg:min-h-[38rem] lg:py-16"
        >
          {/* Widths are absolute, not `ch`. The `ch` unit measures the "0"
              glyph of the current font, which in a Bengali face is narrow while
              the words are long — `max-w-[20ch]` produced a headline two words
              wide and eight lines deep. */}
          <div className="max-w-[22rem] sm:max-w-[34rem] lg:max-w-[46rem]">
            {/* The one place an eyebrow is right: over a photograph there is no
                surrounding page furniture to establish the section. */}
            {sectionName(article, locale) && (
              <p className="mb-5 flex items-center gap-3">
                <span aria-hidden="true" className="h-px w-8 bg-tally-500" />
                <span className="dateline !text-label-sm !text-tally-400">
                  {sectionName(article, locale)}
                </span>
              </p>
            )}

            <h2
              lang={title.lang}
              className="text-head-xl font-bold text-balance text-studio-50 lg:text-display-sm"
            >
              {Headline}
            </h2>
          </div>

          {showDeck && deck && (
            <p
              lang={deck.lang}
              className="mt-5 hidden max-w-[56ch] font-bn-text text-lede text-studio-100 sm:block"
            >
              {deck.text}
            </p>
          )}

          <div className="studio mt-6 bg-transparent">{Meta}</div>
        </Link>

        {isVideo && <PlayMark large />}
      </article>
    );
  }

  /* ── Splash ───────────────────────────────────────────────────────────
     Image sits above a headline that runs the full measure, the way a
     broadsheet sets its top story. */
  if (variant === 'splash') {
    return (
      <article className={`group ${className}`}>
        <Link href={href} className="block">
          {image && (
            <div className="relative mb-6 aspect-[16/9] overflow-hidden bg-surface-sunken sm:aspect-[2/1]">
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
            lang={title.lang}
            className={`font-bn-display font-bold text-content text-balance ${HEADLINE.xl}`}
          >
            {Headline}
          </h2>

          {showDeck && deck && (
            <p
              lang={deck.lang}
              className="mt-4 max-w-[54ch] font-bn-text text-lede text-content-secondary"
            >
              {deck.text}
            </p>
          )}

          <div className="mt-5">{Meta}</div>
        </Link>
      </article>
    );
  }

  /* ── Inline ───────────────────────────────────────────────────────────
     Headline first in the DOM and on the page; the thumbnail is support. A
     rank numeral, when present, is set in mono as a graphic element — the
     numeral IS the ornament, so a most-read list needs nothing else. */
  if (variant === 'inline') {
    return (
      <article className={`group ${className}`}>
        <Link href={href} className="flex items-start gap-4">
          {typeof rank === 'number' && (
            <span
              aria-hidden="true"
              className="mt-1 w-8 shrink-0 font-mono text-[1.375rem] font-medium leading-none tabular-nums text-accent/40"
            >
              {String(rank).padStart(2, '0')}
            </span>
          )}

          <span className="min-w-0 flex-1">
            <h3
              lang={title.lang}
              className={`font-bn-display font-semibold text-content ${HEADLINE[size]}`}
            >
              {Headline}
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

  /* ── Text ─────────────────────────────────────────────────────────────
     No image at all. A run of these under a section rule is what gives a
     front page its quiet passages — the contrast that makes the lead read
     as loud. */
  if (variant === 'text') {
    return (
      <article className={`group ${className}`}>
        <Link href={href} className="block">
          <h3
              lang={title.lang}
              className={`font-bn-display font-semibold text-content ${HEADLINE[size]}`}
            >
            {Headline}
          </h3>
          {showDeck && deck && (
            <p
              lang={deck.lang}
              className="mt-2 font-bn-text text-body-sm text-content-secondary"
            >
              {deck.text}
            </p>
          )}
          <span className="mt-2.5 block">{Meta}</span>
        </Link>
      </article>
    );
  }

  /* ── Stacked ──────────────────────────────────────────────────────────── */
  return (
    <article className={`group ${className}`}>
      <Link href={href} className="block">
        {image && (
          <div className="relative mb-4 aspect-[3/2] overflow-hidden bg-surface-sunken">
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

        <h3
          lang={title.lang}
          className={`font-bn-display font-bold text-content text-balance ${HEADLINE[size]}`}
        >
          {Headline}
        </h3>

        {showDeck && deck && (
          <p
            lang={deck.lang}
            className="mt-2.5 font-bn-text text-body-sm text-content-secondary"
          >
            {deck.text}
          </p>
        )}

        <div className="mt-3">{Meta}</div>
      </Link>
    </article>
  );
}

/**
 * Play affordance. A drawn triangle in a square, not a rounded pill — the
 * geometry matches the mark, and a circle here would read as a borrowed YouTube
 * button.
 */
function PlayMark({ large = false }: { large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute bottom-0 left-0 z-10 grid place-items-center bg-accent text-accent-contrast ${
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
