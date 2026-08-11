/**
 * Sanitise MeiliSearch highlight HTML.
 *
 * MeiliSearch wraps matched terms in `<em>` but does NOT escape the underlying
 * text — so any HTML present in a stored headline passes through verbatim.
 * Rendering `_formatted` output directly into `dangerouslySetInnerHTML` is
 * therefore an XSS sink.
 *
 * This lives in `lib/` because it was previously defined privately inside the
 * search results page, while the header autocomplete rendered the identical
 * field with no sanitisation at all. Any new consumer of `_formatted` must go
 * through here.
 *
 * Strategy: stash the legitimate `<em>` tags behind placeholders that cannot
 * occur in real text, escape everything else, then restore them.
 */
export function sanitizeHighlight(html: string): string {
  const EM_OPEN_PH = '\x00EM_O\x00';
  const EM_CLOSE_PH = '\x00EM_C\x00';

  let safe = String(html ?? '')
    .replace(/<em>/gi, EM_OPEN_PH)
    .replace(/<\/em>/gi, EM_CLOSE_PH);

  safe = safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');

  safe = safe
    .replaceAll(EM_OPEN_PH, '<em>')
    .replaceAll(EM_CLOSE_PH, '</em>');

  return safe;
}
