/**
 * Resolves and applies the reader's theme before first paint.
 *
 * This has to be a blocking inline script in <head>. Resolving the theme in a
 * React effect would let the browser paint the default first, so every
 * dark-mode reader would see a white flash on every navigation.
 *
 * It always stamps `data-theme`, including when the reader has expressed no
 * preference — in that case it resolves the OS setting here and stamps the
 * result. That is a deliberate change, and it is what lets the dark palette be
 * declared exactly once in globals.css.
 *
 * Previously the stylesheet carried the entire dark token set twice: once
 * under `:root[data-theme='dark']` and again inside a
 * `@media (prefers-color-scheme: dark)` block for the no-choice case. Every
 * token edit had to be made in both places or the two themes silently drifted
 * apart. Resolving the media query here instead of in CSS collapses that to one
 * source of truth.
 *
 * Storage still holds only an *explicit* choice ('light' | 'dark') or nothing.
 * "Follow the OS" is the absence of a key, never a stored string — so a reader
 * on system stays on system when their OS flips at sunset, which the listener
 * below keeps honest within the session too.
 *
 * With JavaScript disabled nothing is stamped and the light palette applies.
 * That is a deliberate, legible default rather than a broken page.
 */
const STORAGE_KEY = 'dekhun_theme';

// Written as a string rather than a function so it can be inlined verbatim.
// Kept deliberately tiny — it blocks paint.
const script = `
(function () {
  var d = document.documentElement;
  function resolve() {
    var stored = null;
    try { stored = localStorage.getItem('${STORAGE_KEY}'); } catch (e) {}
    if (stored === 'dark' || stored === 'light') return stored;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  d.setAttribute('data-theme', resolve());
  try {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function () {
      var stored = null;
      try { stored = localStorage.getItem('${STORAGE_KEY}'); } catch (e) {}
      // An explicit choice outranks the OS; only re-resolve when there is none.
      if (stored !== 'dark' && stored !== 'light') {
        d.setAttribute('data-theme', mq.matches ? 'dark' : 'light');
      }
    };
    mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener(onChange);
  } catch (e) {}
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
