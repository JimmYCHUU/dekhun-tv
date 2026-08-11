import type { MetadataRoute } from 'next';
import bn from '../../messages/bn.json';

/**
 * Web app manifest, served at /manifest.webmanifest.
 *
 * There was none, so "add to home screen" produced a browser bookmark with a
 * screenshot for an icon — on a site whose readers are overwhelmingly on
 * Android, and which already ships a Firebase service worker for push. A push
 * subscription without an installable app is half a product.
 *
 * **Single locale by design.** A manifest is one document for the whole origin;
 * there is no per-locale variant a browser will fetch. Bengali is the primary
 * audience and the unprefixed edition, so the manifest speaks Bengali and
 * `start_url` points at `/`, which serves Bengali under the `as-needed` prefix
 * rule.
 *
 * The strings are read from the message file rather than retyped here, so the
 * installed name cannot drift from the name in the masthead. The import is
 * direct rather than through `getTranslations` because this file has no request
 * to take a locale from — the locale is a constant.
 */

/**
 * Mirrors the token layer: `--n-25`, which is the light `--surface`.
 *
 * Hex is unavoidable here — a manifest is JSON consumed by the OS, which cannot
 * resolve a CSS variable. `background_color` must match the page ground or the
 * splash screen flashes a different colour before first paint, and `theme_color`
 * is kept identical to the light `themeColor` in the root layout's viewport so
 * the system chrome does not change shade between the installed app and the
 * browser.
 */
const SURFACE_LIGHT = '#FCFBFA';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: `${bn.site.name} — ${bn.site.tagline}`,
    short_name: bn.site.name,
    description: bn.site.description,
    lang: 'bn-BD',
    dir: 'ltr',
    categories: ['news', 'magazines'],

    start_url: '/',
    scope: '/',
    display: 'standalone',

    background_color: SURFACE_LIGHT,
    theme_color: SURFACE_LIGHT,

    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        // Deliberately not declared `maskable`: neither asset carries the safe
        // padding a maskable icon needs, and claiming it would have Android
        // crop into the mark.
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],

    // Search is the one destination worth a long-press shortcut; sections would
    // have to be hardcoded here, and a hardcoded section list is exactly what
    // the rest of this rebuild removed.
    shortcuts: [
      {
        name: bn.search.title,
        short_name: bn.search.submit,
        url: '/search',
      },
    ],
  };
}
