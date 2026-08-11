'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { formatDateShort, relativeTime, toISO } from '@/lib/format';
import type { Locale } from '@/i18n/routing';

/**
 * A timestamp that reads as "২ ঘণ্টা আগে" without breaking hydration.
 *
 * The previous implementation called `Date.now()` during render inside client
 * components that were also server-rendered, so the server's string and the
 * client's string disagreed on every card — a guaranteed hydration mismatch,
 * repeated across the whole page.
 *
 * The fix is to render something deterministic first. Server and first client
 * render both produce the absolute date; an effect then swaps in the relative
 * form. The visible result is identical, and there is nothing for React to
 * complain about.
 *
 * Recency is what makes a news page feel alive, so the relative form also
 * refreshes on an interval — "just now" that is still claiming "just now" an
 * hour later is worse than no relative time at all.
 */
export default function RelativeTime({
  date,
  className,
  /** Stop showing relative form beyond this age; absolute reads better. */
  maxRelativeHours = 24,
  refreshMs = 60_000,
}: {
  date: string | Date | null | undefined;
  className?: string;
  maxRelativeHours?: number;
  refreshMs?: number;
}) {
  const locale = useLocale() as Locale;
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!date) return;

    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return;

    const update = () => {
      const ageHours = (Date.now() - parsed.getTime()) / 3_600_000;
      setLabel(
        ageHours > maxRelativeHours
          ? formatDateShort(parsed, locale)
          : relativeTime(parsed, locale),
      );
    };

    update();

    // No point ticking for a story from last week.
    const ageHours = (Date.now() - parsed.getTime()) / 3_600_000;
    if (ageHours > maxRelativeHours) return;

    const id = setInterval(update, refreshMs);
    return () => clearInterval(id);
  }, [date, locale, maxRelativeHours, refreshMs]);

  if (!date) return null;

  const iso = toISO(date);

  return (
    <time dateTime={iso} className={className} suppressHydrationWarning>
      {label ?? formatDateShort(date, locale)}
    </time>
  );
}
