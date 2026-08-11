/**
 * Convert TipTap JSON content to HTML string.
 * Handles common node types: paragraph, heading, bulletList, orderedList,
 * listItem, blockquote, image, hardBreak, and marks (bold, italic, underline,
 * strike, link, code).
 */
export function renderTipTapJson(doc: TipTapDoc): string {
  // `content` is unvalidated JSON from the database, so it is not safe to
  // assume it is an array — a string here would throw during render, and with
  // no error boundary that takes the whole article page down.
  if (!doc || !Array.isArray(doc.content)) return '';
  return doc.content.map(renderNode).join('');
}

interface TipTapDoc {
  type: 'doc';
  content: TipTapNode[];
}

interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: TipTapMark[];
  text?: string;
}

interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

function renderNode(node: TipTapNode): string {
  switch (node.type) {
    case 'paragraph':
      return `<p>${renderChildren(node)}</p>`;
    case 'heading': {
      // `as number` is a compile-time cast only — at runtime this is whatever
      // JSON was stored. Splicing it straight into the tag name allowed
      // arbitrary attributes (and therefore script) to be injected via a
      // crafted body payload. Coerce and clamp to a real heading level.
      const raw = Number(node.attrs?.level);
      const level = Number.isInteger(raw) && raw >= 1 && raw <= 6 ? raw : 2;
      return `<h${level}>${renderChildren(node)}</h${level}>`;
    }
    case 'bulletList':
      return `<ul>${renderChildren(node)}</ul>`;
    case 'orderedList':
      return `<ol>${renderChildren(node)}</ol>`;
    case 'listItem':
      return `<li>${renderChildren(node)}</li>`;
    case 'blockquote':
      return `<blockquote>${renderChildren(node)}</blockquote>`;
    case 'image': {
      const src = safeUrl(node.attrs?.src);
      if (!src) return '';
      const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt : '';
      // `loading`/`decoding` keep body images off the critical path; browsers
      // need no dimensions here because .article-body constrains the width.
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" />`;
    }
    case 'hardBreak':
      return '<br />';
    case 'text':
      return renderText(node);
    default:
      // Unknown node — render children if any
      return renderChildren(node);
  }
}

function renderChildren(node: TipTapNode): string {
  if (!Array.isArray(node.content)) return '';
  return node.content.map(renderNode).join('');
}

/**
 * Allow only URLs that cannot execute script.
 *
 * `escapeHtml` alone is not enough for an `href` or `src`: it leaves
 * `javascript:alert(1)` completely intact, since that string contains no
 * characters that need escaping. Returns null when the URL should be dropped.
 */
function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Relative URLs and fragments are always fine.
  if (/^(\/|#|\.\/|\.\.\/)/.test(trimmed)) return trimmed;

  // Reject any scheme outside the explicit allowlist. Note the character class
  // also catches obfuscation like "java\tscript:" that browsers still honour.
  const scheme = trimmed.match(/^([a-z][a-z0-9+.-]*)\s*:/i);
  if (!scheme) return trimmed; // schemeless, e.g. "example.com/path"

  return ['http', 'https', 'mailto', 'tel'].includes(scheme[1].toLowerCase())
    ? trimmed
    : null;
}

function renderText(node: TipTapNode): string {
  let html = escapeHtml(node.text ?? '');
  if (!node.marks) return html;

  for (const mark of node.marks) {
    switch (mark.type) {
      case 'bold':
        html = `<strong>${html}</strong>`;
        break;
      case 'italic':
        html = `<em>${html}</em>`;
        break;
      case 'underline':
        html = `<u>${html}</u>`;
        break;
      case 'strike':
        html = `<s>${html}</s>`;
        break;
      case 'code':
        html = `<code>${html}</code>`;
        break;
      case 'link': {
        // Drop the anchor entirely rather than emitting a javascript: href.
        const href = safeUrl(mark.attrs?.href);
        if (href) {
          html = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${html}</a>`;
        }
        break;
      }
    }
  }
  return html;
}

function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Inject an ad after the Nth paragraph in rendered HTML.
 * Returns the modified HTML string.
 */
export function injectAdAfterParagraph(
  html: string,
  afterParagraph: number,
  adHtml: string,
): string {
  let count = 0;
  return html.replace(/<\/p>/g, (match) => {
    count++;
    if (count === afterParagraph) {
      return `${match}${adHtml}`;
    }
    return match;
  });
}

/**
 * Estimate reading time from TipTap JSON content.
 * Uses ~200 words per minute for Bengali.
 */
export function estimateReadingTime(doc: TipTapDoc | null): number {
  if (!doc) return 1;
  const text = extractText(doc.content ?? []);
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

function extractText(nodes: TipTapNode[]): string {
  return nodes
    .map((node) => {
      if (node.text) return node.text;
      if (node.content) return extractText(node.content);
      return '';
    })
    .join(' ');
}
