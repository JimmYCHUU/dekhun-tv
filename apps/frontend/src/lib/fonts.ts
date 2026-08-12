import {
  Anek_Bangla,
  Bricolage_Grotesque,
  Martian_Mono,
  Newsreader,
  Tiro_Bangla,
} from 'next/font/google';

/**
 * STUDIO / PAPER — the type system.
 *
 * Dekhun TV is a television channel that publishes, not a blog that embeds
 * video. The stack is built around that: a Bengali display face with enough
 * presence to carry a front page, a literary Bengali serif to read in, and a
 * mono that speaks in timecode.
 *
 * What this replaces, and why:
 *
 *   Noto Serif Bengali was the display face. Noto is a *fallback* family — its
 *   design brief is universal coverage, not voice. It is the single most
 *   common Bengali webfont on the internet, which is precisely why a page set
 *   in it reads as generic. It is gone from the display role.
 *
 *   Schibsted Grotesk carried both Latin display and Latin UI. One grotesque
 *   doing both jobs is what made the Latin side read as a template.
 *
 * The five roles:
 *
 *   bnDisplay — Anek Bangla, variable. Drawn for Indic display setting, with a
 *   tall x-height and open counters that survive being set at 7vw. Bengali is
 *   the primary language, so this is the loudest voice on the site.
 *
 *   bnText — Tiro Bangla. Originates in the typeface cut for the Murty
 *   Classical Library of India, so it is a genuine reading face rather than a
 *   UI face pressed into service. Single weight by design (see the note on
 *   emphasis below).
 *
 *   latinDisplay — Bricolage Grotesque, variable with optical-size and width
 *   axes. It has real quirk at display size and settles down at small sizes,
 *   which is what lets one family cover the Latin masthead, nav and labels.
 *
 *   latinText — Newsreader. Kept. A variable serif drawn for reading news on
 *   screen, optically sized, and it sits comfortably beside Tiro Bangla in
 *   colour and contrast.
 *
 *   mono — Martian Mono. Timecodes, on-air state, section numerals, datelines.
 *   Its width axis lets the same family be a narrow 11px label and a wide
 *   readout without a second family.
 *
 * Every Bengali family requests the `latin` subset too: Bengali news copy is
 * full of Latin acronyms, names and numerals, and without it those characters
 * fall through to whatever the OS supplies mid-word.
 */

export const bnDisplay = Anek_Bangla({
  subsets: ['bengali', 'latin'],
  variable: '--font-bn-display',
  display: 'swap',
  // Bengali faces are physically large. Without a metric-matched fallback the
  // swap is a visible reflow on every headline on the page.
  adjustFontFallback: true,
});

/**
 * Tiro Bangla ships one weight, on purpose — it is a book face, and book faces
 * do not have a bold. Never set `font-bold` on it: the browser will synthesise
 * a faux-bold that smears Bengali conjuncts into unreadable blobs. Emphasis
 * inside Tiro-set copy switches family to Anek Bangla instead; see the
 * `.article-body strong` rule in globals.css.
 */
export const bnText = Tiro_Bangla({
  subsets: ['bengali', 'latin'],
  weight: ['400'],
  style: ['normal'],
  variable: '--font-bn-text',
  display: 'swap',
});

export const latinDisplay = Bricolage_Grotesque({
  subsets: ['latin'],
  // Variable across weight; the optical-size and width axes are what make it
  // usable from an 11px label to a masthead without a second family.
  axes: ['opsz', 'wdth'],
  variable: '--font-display',
  display: 'swap',
});

export const latinText = Newsreader({
  subsets: ['latin'],
  axes: ['opsz'],
  variable: '--font-serif',
  display: 'swap',
  // Next has no fallback metrics for Newsreader, so leaving this on emits
  // "Failed to find font override values" on every compile and applies no
  // adjustment anyway. This face is used for body copy inside a fixed measure,
  // where a swap reflows the paragraph rather than the layout around it.
  adjustFontFallback: false,
});

export const mono = Martian_Mono({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-mono',
  display: 'swap',
  adjustFontFallback: false,
});

/**
 * Class list for <body>. The default body face is set in globals.css, not
 * here — this only publishes the CSS variables.
 */
export const fontVariables = [
  bnDisplay.variable,
  bnText.variable,
  latinDisplay.variable,
  latinText.variable,
  mono.variable,
].join(' ');
