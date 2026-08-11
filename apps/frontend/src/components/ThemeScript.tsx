/**
 * Applies the reader's saved theme before first paint.
 *
 * This has to be a blocking inline script in <head>. Resolving the theme in a
 * React effect would let the browser paint the default theme first, so every
 * dark-mode reader would see a white flash on every navigation — the same
 * class of bug as the Bengali-then-English language flash.
 *
 * Three states, deliberately:
 *   'light' / 'dark' — an explicit choice, stamped on <html data-theme>.
 *   absent           — follow the OS, which the CSS handles via
 *                      prefers-color-scheme. We stamp nothing.
 */
const STORAGE_KEY = 'dekhun_theme';

// Written as a string rather than a function so it can be inlined verbatim.
// Kept deliberately tiny — it blocks paint.
const script = `
(function () {
  try {
    var t = localStorage.getItem('${STORAGE_KEY}');
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
    }
  } catch (e) {
    /* Private mode or blocked storage: fall through to the OS preference. */
  }
})();
`;

export default function ThemeScript() {
  return (
    <script
      // Static, author-controlled string with no interpolated input.
      dangerouslySetInnerHTML={{ __html: script }}
      suppressHydrationWarning
    />
  );
}

export { STORAGE_KEY as THEME_STORAGE_KEY };
