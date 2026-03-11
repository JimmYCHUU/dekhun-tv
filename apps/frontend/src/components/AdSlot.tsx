/**
 * AdSense-ready ad slot component.
 * Returns null (hidden) when no real ad code is configured.
 * In production, replace the placeholder logic with real AdSense/ad network code.
 */
export default function AdSlot({
  size,
  className = '',
  adCode,
}: {
  size: '728x90' | '300x250' | '300x600' | '320x100';
  className?: string;
  /** Optional ad embed code — if not provided the slot is hidden */
  adCode?: string;
}) {
  // Hide the slot entirely when no ad code is configured
  if (!adCode) return null;

  const dimensions: Record<string, { w: string; h: string }> = {
    '728x90': { w: 'w-full max-w-[728px]', h: 'h-[90px]' },
    '300x250': { w: 'w-[300px]', h: 'h-[250px]' },
    '300x600': { w: 'w-[300px]', h: 'h-[600px]' },
    '320x100': { w: 'w-full max-w-[320px]', h: 'h-[100px]' },
  };

  const dim = dimensions[size];

  return (
    <div
      className={`${dim.w} ${dim.h} mx-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: adCode }}
    />
  );
}
