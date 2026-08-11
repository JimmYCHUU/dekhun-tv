import {
  Anek_Bangla,
  Newsreader,
  Noto_Serif_Bengali,
  Schibsted_Grotesk,
} from 'next/font/google';

/**
 * Type system.
 *
 * Replaces a five-family stack in which two families — Merriweather and
 * Playfair Display — were downloaded and preloaded on every page while being
 * referenced by exactly zero classes, and in which the Bengali serif was
 * loaded at weight 700 only, so every non-bold heading was synthetically
 * faux-bolded by the browser.
 *
 * Four families, each with a job:
 *
 *   Bengali display — Noto Serif Bengali. Bengali is the primary language, and
 *   Noto remains the best-engineered Bengali typeface for conjunct rendering,
 *   which is where cheaper families visibly fall apart. Loaded across the full
 *   weight range this time.
 *
 *   Bengali text — Anek Bangla. A contemporary variable Bengali family with
 *   more character than Noto Sans, drawn for interface use, which suits the
 *   broadcast register better than a neutral fallback.
 *
 *   Latin display/UI — Schibsted Grotesk. Commissioned by a news media group,
 *   so it is drawn for headlines and dense furniture rather than adapted to
 *   them. Deliberately not Inter, and deliberately not the Playfair/DM Sans
 *   pairing that reads as a template.
 *
 *   Latin editorial — Newsreader. A variable serif designed for reading news
 *   on screen, with optical sizing so it holds up at both deck and body size.
 *
 * All four request the `latin` subset in addition to `bengali`. Previously the
 * Bengali families requested `bengali` only, so any Latin character inside a
 * Bengali string — a name, an acronym, a number — fell through to whatever
 * the operating system happened to supply.
 */

export const bnDisplay = Noto_Serif_Bengali({
  subsets: ['bengali', 'latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-bn-display',
  display: 'swap',
  // Bengali faces are large; without a metric-matched fallback the swap is a
  // visible reflow on every headline.
  adjustFontFallback: true,
});

export const bnSans = Anek_Bangla({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bn-sans',
  display: 'swap',
});

export const latinSans = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

export const latinSerif = Newsreader({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-serif',
  display: 'swap',
  // Next.js has no fallback metrics for Newsreader, so leaving this on makes
  // the build emit "Failed to find font override values" on every compile and
  // silently applies no adjustment anyway. Turned off explicitly: this face is
  // used for editorial body copy inside a fixed measure, where a swap costs a
  // reflow of the paragraph rather than of the layout around it.
  adjustFontFallback: false,
});

/**
 * Class list for <body>.
 *
 * Note there is no separate Latin display family: the display role is filled
 * by Schibsted Grotesk at large sizes with tight tracking. Broadcast
 * identities gain coherence from one confident grotesque used across the whole
 * scale, rather than a display face that shows up only in the hero. The
 * `--font-display` alias is declared in globals.css.
 */
export const fontVariables = [
  bnDisplay.variable,
  bnSans.variable,
  latinSans.variable,
  latinSerif.variable,
].join(' ');
