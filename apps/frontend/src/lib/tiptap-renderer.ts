/**
 * Convert TipTap JSON content to HTML string.
 * Handles common node types: paragraph, heading, bulletList, orderedList,
 * listItem, blockquote, image, hardBreak, and marks (bold, italic, underline,
 * strike, link, code).
 */
export function renderTipTapJson(doc: TipTapDoc): string {
  if (!doc || !doc.content) return '';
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
      const level = (node.attrs?.level as number) ?? 2;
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
      const src = (node.attrs?.src as string) ?? '';
      const alt = (node.attrs?.alt as string) ?? '';
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />`;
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
  if (!node.content) return '';
  return node.content.map(renderNode).join('');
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
        const href = (mark.attrs?.href as string) ?? '#';
        html = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${html}</a>`;
        break;
      }
    }
  }
  return html;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
