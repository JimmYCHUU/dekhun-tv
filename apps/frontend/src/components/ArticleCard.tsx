import type { ElementType } from 'react';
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
 * each size carries a `:lang(bn)` correction for font-size, line-height and
 * tracking. It is also what stops a screen reader reading Bengali aloud with an
 * English voice, which it did on every English page.
 */

export type CardVariant =
  /** The lead. Image over a full-width headline. */
  | 'splash'
  /** The front-page hero. Headline set into a full-bleed photograph. */
  | 'lead'
  /** The card under the hero: label rule, headline, excerpt, photo at the foot. */
  | 'panel'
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
/**
 * Image hover, asymmetric on purpose.
 *
 * The base duration is the *exit*, the hover duration is the *enter*: a photo
 * that takes 200ms to settle back reads as responsive, while the slow push in
 * reads as deliberate. The lead used to run 1200ms in both directions, which is
 * four times the ceiling for anything a pointer drives, and the return was the
 * half you actually noticed.
 *
 * `hover:` is gated on `(hover: hover)` project-wide by the
 * `hoverOnlyWhenSupported` future flag, so a tap on a phone does not leave the
 * image stuck mid-scale.
 */
const IMAGE_MOTION =
  'object-cover transition-transform duration-menu ease-out ' +
  'motion-safe:group-hover:duration-[700ms]';

const HEADLINE: Record<CardSize, string> = {
  sm: 'text-head-xs',
  md: 'text-head-sm sm:text-head-md',
  lg: 'text-head-lg',
  // Caps at `head-xl`, one step below the hero.
  //
  // `display-sm` is reserved for the front-page hero and used nowhere else, so
  // the biggest headline on the site is always the top story of the day. This
  // size is the section-page splash, which should read as the lead of its
  // section — not as a second front page.
  xl: 'text-head-lg sm:text-head-xl',
};

interface Props {
  article: Article;
  locale: Locale;
  variant?: CardVariant;
  size?: CardSize;
  /**
   * The heading element. Defaults to `h2` for the large variants and `h3` for
   * the small ones, which is right everywhere except the lead: the front page
   * needs exactly one `h1` and it belongs to the top story. It had none at all
   * while the lead was an overlay rendering `h2`.
   */
  as?: ElementType;
  priority?: boolean;
  showDeck?: boolean;
  className?: string;
  imageSizes?: string;
  /** Rank numeral for most-read. Set as a graphic element, not a list marker. */
  rank?: number;
  /**
   * Overrides the image box on `stacked`.
   *
   * Exists for rows whose columns are deliberately unequal. A fixed aspect
   * ratio makes the image height a function of the column width, so a 5/4/3 row
   * puts its three headlines at three different heights — which reads as a
   * broken grid rather than as ranked prominence. Handing those rows a uniform
   * height at `lg` puts the headlines back on one baseline while the widths
   * still descend.
   */
  mediaClassName?: string;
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
  as,
  priority = false,
  showDeck = false,
  className = '',
  imageSizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
  rank,
  mediaClassName = 'aspect-[3/2]',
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

  /* ── Lead ─────────────────────────────────────────────────────────────
     The hero. Headline set into a full-bleed photograph.

     This is a reversal, and a deliberate one. An earlier pass moved the lead
     headline off the photograph onto the paper, which is the safer editorial
     choice and is what the Post and the Guardian do. The brief now points at
     Somoy News, where the hero is cinematic and the type sits in the picture —
     so it sits in the picture. What was wrong before was not the idea, it was
     the execution: a thin two-stop scrim that left Bengali fighting
     photographic detail.

     Three things make it hold up here. The scrim is `.scrim-hero`, weighted to
     the bottom-left corner the type occupies. The type is in normal flow inside
     a min-height box rather than absolutely positioned, so a tall Bengali
     headline grows the box instead of being clipped. And the whole plate is a
     `.studio` ground, so the dateline and label re-read the studio tokens and
     come out correct without a single hard-coded colour. */
  if (variant === 'lead') {
    const Heading = as ?? 'h2';

    return (
      <article
        className={`studio group relative isolate overflow-hidden bg-studio-950 ${className}`}
      >
        {image && (
          <Image
            src={image}
            alt={altText(article, locale)}
            fill
            sizes="100vw"
            priority={priority}
            className={`-z-10 ${IMAGE_MOTION} motion-safe:group-hover:scale-[1.02]`}
          />
        )}
        <div className="scrim-hero absolute inset-0 -z-10" aria-hidden="true" />

        <Link
          href={href}
          /* The bottom padding is clearance, not taste: the panel row is
             pulled up 56px at `sm` and 80px at `lg`, and without room below
             the dateline the cards crop the hero's own meta line. */
          className="shell flex min-h-[24rem] flex-col justify-end pb-10 pt-24 sm:min-h-[30rem] sm:pb-24 lg:min-h-[34rem] lg:pb-32"
        >
          {/* Widths are absolute, never `ch`. The `ch` unit measures the active
              font's zero glyph, which is narrow in a Bengali face while the
              words are long — `max-w-[20ch]` once produced a headline two words
              wide and eight lines deep. */}
          <div className="max-w-[20rem] sm:max-w-[32rem] lg:max-w-[44rem]">
            {sectionName(article, locale) && (
              <p className="dateline mb-3 !text-live">
                {sectionName(article, locale)}
              </p>
            )}

            <Heading
              lang={title.lang}
              className="text-head-xl font-bn-display font-semibold text-balance text-content sm:text-display-sm"
            >
              {Headline}
            </Heading>

            {showDeck && deck && (
              <p
                lang={deck.lang}
                className="mt-3.5 font-bn-text text-body text-pretty text-content-secondary"
              >
                {deck.text}
              </p>
            )}

            <div className="mt-4">{Meta}</div>
          </div>
        </Link>

        {isVideo && <PlayMark large />}
      </article>
    );
  }

  /* ── Panel ────────────────────────────────────────────────────────────
     The card that sits under the hero.

     Its order is the unusual part and the reason it works: label and time,
     rule, headline, excerpt, and only then the photograph, at the foot. Every
     other card on the web leads with the picture, which means a row of them
     reads as a row of pictures with captions. Leading with type means the row
     reads as a row of stories, and the photograph becomes the thing that closes
     the item rather than the thing that sells it.

     A real background and a hairline here, unlike every other variant — this is
     the one place on the page that is genuinely a card, because it has to lift
     off the hero photograph behind it. */
  if (variant === 'panel') {
    return (
      <article
        className={`group flex h-full flex-col border border-line bg-surface-raised ${className}`}
      >
        <Link href={href} className="flex h-full flex-col">
          <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-2.5">
            <span className="dateline truncate !text-live">
              {sectionName(article, locale)}
            </span>
            <RelativeTime
              className="dateline shrink-0"
              date={article.publishedAt ?? article.createdAt}
            />
          </div>

          <div className="px-4 pb-4 pt-3.5">
            <h3
              lang={title.lang}
              className="text-head-md font-bn-display font-semibold text-balance text-content"
            >
              {Headline}
            </h3>

            {deck && (
              <p
                lang={deck.lang}
                className="mt-2.5 line-clamp-3 font-bn-text text-body-sm text-pretty text-content-secondary"
              >
                {deck.text}
              </p>
            )}
          </div>

          {image && (
            <div className="relative mt-auto aspect-[2/1] overflow-hidden bg-surface-sunken">
              <Image
                src={image}
                alt={altText(article, locale)}
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 30vw"
                className={`${IMAGE_MOTION} motion-safe:group-hover:scale-[1.03]`}
              />
              {isVideo && <PlayMark />}
            </div>
          )}
        </Link>
      </article>
    );
  }

  /* ── Splash ───────────────────────────────────────────────────────────
     Image sits above a headline that runs the full measure, the way a
     broadsheet sets its top story. */
  if (variant === 'splash') {
    const SplashHeading = as ?? 'h2';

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
                className={`${IMAGE_MOTION} motion-safe:group-hover:scale-[1.02]`}
              />
              {isVideo && <PlayMark large />}
            </div>
          )}

          <SplashHeading
            lang={title.lang}
            /* semibold, not bold. At display scale 700 is a poster weight and
               it is half of why the page read shouty; the size reduction alone
               would not have fixed it. */
            className={`font-bn-display font-semibold text-content text-balance ${HEADLINE.xl}`}
          >
            {Headline}
          </SplashHeading>

          {showDeck && deck && (
            <p
              lang={deck.lang}
              /* `max-w-measure`, not `54ch`: `ch` is the width of the active
                 font's zero, which is narrow in a Bengali face while the words
                 are long. */
              className="mt-4 max-w-measure font-bn-text text-lede text-pretty text-content-secondary"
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
                className={`${IMAGE_MOTION} motion-safe:group-hover:scale-[1.05]`}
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
              className="mt-2 font-bn-text text-body-sm text-pretty text-content-secondary"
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
          <div
            className={`relative mb-4 overflow-hidden bg-surface-sunken ${mediaClassName}`}
          >
            <Image
              src={image}
              alt={altText(article, locale)}
              fill
              sizes={imageSizes}
              priority={priority}
              className={`${IMAGE_MOTION} motion-safe:group-hover:scale-[1.03]`}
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
            className="mt-2.5 font-bn-text text-body-sm text-pretty text-content-secondary"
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
