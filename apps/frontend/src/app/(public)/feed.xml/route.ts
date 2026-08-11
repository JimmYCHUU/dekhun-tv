import { permanentRedirect } from 'next/navigation';
import { routing } from '@/i18n/routing';

/**
 * `/feed.xml` is a convenience alias, not the canonical feed.
 *
 * Feed URLs get pasted into readers and aggregators and then never revisited,
 * so a bare `/feed.xml` is worth honouring — but under `localePrefix: 'always'`
 * every locale has its own prefixed feed, and the Bengali one lives at
 * `/bn/feed.xml`. Serving feed content from two URLs would give aggregators two
 * copies of the same items with different GUID bases, so this redirects rather
 * than duplicating.
 *
 * Permanent, because the canonical location is not going to move again.
 */
export function GET(): never {
  permanentRedirect(`/${routing.defaultLocale}/feed.xml`);
}
