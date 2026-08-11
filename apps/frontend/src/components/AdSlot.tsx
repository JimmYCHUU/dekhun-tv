import { getTranslations } from 'next-intl/server';

/**
 * An advertising slot.
 *
 * The previous version returned `null` unless it was handed `adCode`, and no
 * caller anywhere in the site passed it — so every slot rendered nothing,
 * including the article page's entire 320px right rail, which was reserved,
 * empty and unexplained. Meanwhile a grey "advertisement" rectangle was
 * hardcoded into the article body, where it could not be turned off.
 *
 * The rules this component follows:
 *
 *  - **Reserve before you fill.** When there IS an ad, the box is sized up
 *    front from the slot's fixed dimensions, so the creative drops into space
 *    that already exists. Ads are the single largest source of layout shift on
 *    a news site, and the shift happens when the container grows to fit a late
 *    arrival.
 *  - **Never reserve for nothing.** With no ad configured, production renders
 *    nothing at all and the slot collapses — reserving space that stays empty
 *    is not a CLS fix, it is a hole in the page.
 *  - **Be visible while building.** Development renders a labelled outline, so
 *    an empty slot is obviously an unconfigured slot rather than a bug.
 */

/** Fixed IAB dimensions. The height is the layout contract, not a style. */
const AD_SIZES = {
  '728x90': { width: 728, height: 90 },
  '300x250': { width: 300, height: 250 },
  '300x600': { width: 300, height: 600 },
  '320x100': { width: 320, height: 100 },
} as const;

export type AdSize = keyof typeof AD_SIZES;

interface AdSlotProps {
  size: AdSize;
  className?: string;
  /**
   * Markup for the creative — an iframe or an ad-network container element.
   *
   * Note that a `<script>` arriving this way will NOT execute: assigning to
   * innerHTML never runs scripts. Networks that require a loader (AdSense and
   * similar) need that loader added once in the layout, with only their
   * container element passed here.
   */
  adCode?: string;
}

export default async function AdSlot({
  size,
  className = '',
  adCode,
}: AdSlotProps) {
  const t = await getTranslations('ad');
  const { width, height } = AD_SIZES[size];

  if (!adCode) {
    if (process.env.NODE_ENV === 'production') return null;

    return (
      <div
        data-ad-slot={size}
        // Decorative scaffolding for developers; it must not reach the
        // accessibility tree, where it would read as content.
        aria-hidden="true"
        className={`mx-auto grid place-items-center rounded-sm border border-dashed border-line bg-surface-sunken text-label-xs uppercase text-content-muted ${className}`}
        style={{ width: '100%', maxWidth: width, height }}
      >
        {t('placeholder', { size })}
      </div>
    );
  }

  return (
    <div
      data-ad-slot={size}
      className={`mx-auto ${className}`}
      style={{ width: '100%', maxWidth: width }}
    >
      {/* Labelling paid placement is a publisher obligation, and the label sits
          inside the reserved block so it cannot push the page down later. */}
      <p className="mb-1.5 text-label-xs uppercase text-content-muted">
        {t('label')}
      </p>
      <div
        // `overflow-hidden`: an oversized creative is clipped rather than
        // allowed to widen the column it sits in.
        className="overflow-hidden"
        style={{ height }}
        dangerouslySetInnerHTML={{ __html: adCode }}
      />
    </div>
  );
}
