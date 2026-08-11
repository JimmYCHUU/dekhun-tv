'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TipTapImage from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';

/**
 * The rich text editor journalists spend their day inside.
 *
 * What changed, and why each mattered:
 *
 *  - **No more `prose` utilities.** The editor styled itself with
 *    `prose prose-sm` while @tailwindcss/typography was not installed, so every
 *    heading, list and quote rendered as plain body text. globals.css now owns
 *    `.ProseMirror`, which is also what the published article uses — the editor
 *    is a preview of the story rather than an approximation of it.
 *  - **Link and Underline come from StarterKit.** v3 bundles both. Registering
 *    them again raised "Duplicate extension names" and left the two copies
 *    fighting over configuration, so `openOnClick: false` was not reliably
 *    applied.
 *  - **`content` now syncs.** It was passed to `useEditor` once and never again,
 *    so a re-fetch or a recovered local draft loaded into state and never
 *    appeared on screen: the reporter saw an empty box over a full document.
 *  - **No `window.prompt`.** Prompts cannot validate, cannot be styled, and
 *    accepted `javascript:` hrefs straight into published copy.
 */

/* ── Link safety ────────────────────────────────────────────────────────── */

/**
 * Schemes allowed in an href. `javascript:` and `data:` are stored XSS the
 * moment the article renders on the public site, and `window.prompt` accepted
 * both without comment.
 */
const SAFE_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:'];

/**
 * Returns a safe absolute URL, or null when the input cannot be trusted.
 *
 * Parsing with `URL` rather than a regex is deliberate: the parser strips the
 * tabs and newlines that browsers also strip, so `java\nscript:alert(1)` is
 * normalised to `javascript:` here exactly as it would be in an href, and is
 * then rejected on protocol.
 */
export function normalizeLinkHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // A bare `example.com` has no scheme; treat it as https rather than letting
  // it become a relative link to /admin/example.com.
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (!SAFE_LINK_PROTOCOLS.includes(parsed.protocol)) return null;
  return parsed.toString();
}

/** Images may only come from the web, never from a `data:` payload. */
function normalizeImageSrc(raw: string): string | null {
  const href = normalizeLinkHref(raw);
  if (!href) return null;
  return href.startsWith('http://') || href.startsWith('https://') ? href : null;
}

/* ── Toolbar primitives ─────────────────────────────────────────────────── */

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  /** Omit entirely for one-shot actions — aria-pressed on a non-toggle lies. */
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      // Without this a bare <button> inside the article <form> submits it, so
      // clicking Bold used to attempt a save.
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`pressable inline-flex h-8 min-w-[2rem] items-center justify-center rounded-sm px-2 text-body-sm font-medium transition-colors duration-fast ease-out disabled:pointer-events-none disabled:opacity-35 ${
        active
          ? 'bg-accent text-accent-contrast'
          : 'text-content-secondary hover:bg-surface-sunken hover:text-content'
      }`}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-1 my-1 w-px self-stretch bg-line" />;
}

/**
 * A small panel anchored under the toolbar.
 *
 * Not a modal: inserting a link is a light, frequent action and a full dialog
 * with a scrim would be heavier than the task. It still takes focus, closes on
 * Escape and on an outside click, and returns focus to its trigger — a popover
 * that traps nobody but strands the keyboard is worse than no popover.
 */
function ToolbarPopover({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus came from the toolbar button that opened this; Escape or an outside
  // click must hand it back, or the writer is dumped at the top of the document
  // mid-sentence. Applying is the exception — the command has already put the
  // caret back in the article, so only restore while the panel still holds
  // focus itself.
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    return () => {
      if (panel?.contains(document.activeElement)) trigger?.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };

    const onPointerDown = (event: MouseEvent) => {
      if (panelRef.current?.contains(event.target as Node)) return;
      onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    // Bubble phase, and on mousedown rather than click, so the panel closes
    // before a click elsewhere lands rather than after it.
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [onClose]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={label}
      // Full width below 24rem so the panel cannot overflow a 375px screen.
      className="absolute left-2 right-2 top-full z-30 mt-1 max-w-sm rounded-md border border-line bg-surface-raised p-3 shadow-lg motion-safe:animate-rise sm:right-auto sm:w-80"
    >
      {children}
    </div>
  );
}

const FIELD_CLASS =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

/* ── Toolbar ────────────────────────────────────────────────────────────── */

function Toolbar({
  editor,
  onRequestMedia,
}: {
  editor: Editor;
  onRequestMedia?: () => Promise<{ url: string; alt?: string } | null>;
}) {
  const fieldId = useId();
  const [openPanel, setOpenPanel] = useState<'link' | 'image' | null>(null);

  const [linkValue, setLinkValue] = useState('');
  const [linkError, setLinkError] = useState('');
  const linkInputRef = useRef<HTMLInputElement>(null);

  const [imageSrc, setImageSrc] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageDecorative, setImageDecorative] = useState(false);
  const [imageError, setImageError] = useState('');
  const [browsing, setBrowsing] = useState(false);
  const imageSrcRef = useRef<HTMLInputElement>(null);

  // The toolbar has to repaint on every selection change to keep its pressed
  // states honest, but `useEditor` no longer re-renders on transaction by
  // default in v3 — without this subscription the Bold button never lights up.
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
      blockquote: e.isActive('blockquote'),
      link: e.isActive('link'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const closePanel = useCallback(() => setOpenPanel(null), []);

  function openLinkPanel() {
    // Prefill from the link under the cursor so the panel edits rather than
    // silently replaces an existing href.
    const existing = editor.getAttributes('link').href as string | undefined;
    setLinkValue(existing ?? '');
    setLinkError('');
    setOpenPanel('link');
    requestAnimationFrame(() => linkInputRef.current?.select());
  }

  function applyLink() {
    const href = normalizeLinkHref(linkValue);
    if (!href) {
      setLinkError(
        'Enter a web address starting with http://, https://, mailto: or tel:.',
      );
      linkInputRef.current?.focus();
      return;
    }

    editor
      .chain()
      .focus()
      // Extend to the whole link when the caret merely sits inside one,
      // otherwise editing an href only re-marks the selected characters.
      .extendMarkRange('link')
      .setLink({ href })
      .run();
    closePanel();
  }

  function openImagePanel() {
    setImageSrc('');
    setImageAlt('');
    setImageDecorative(false);
    setImageError('');
    setOpenPanel('image');
    requestAnimationFrame(() => imageSrcRef.current?.focus());
  }

  async function browseMedia() {
    if (!onRequestMedia || browsing) return;
    setBrowsing(true);
    try {
      const picked = await onRequestMedia();
      if (!picked) return;
      setImageSrc(picked.url);
      if (picked.alt) setImageAlt(picked.alt);
      setImageError('');
    } finally {
      setBrowsing(false);
    }
  }

  function applyImage() {
    const src = normalizeImageSrc(imageSrc);
    if (!src) {
      setImageError('Choose an image from the library, or paste an http(s) URL.');
      imageSrcRef.current?.focus();
      return;
    }
    if (!imageDecorative && !imageAlt.trim()) {
      setImageError(
        'Describe the image, or mark it decorative. Images inserted here previously carried no alt text at all.',
      );
      return;
    }

    editor
      .chain()
      .focus()
      .setImage({ src, alt: imageDecorative ? '' : imageAlt.trim() })
      .run();
    closePanel();
  }

  return (
    <div className="relative border-b border-line bg-surface-sunken">
      <div className="flex flex-wrap items-stretch gap-0.5 p-1.5">
        <ToolbarButton
          label="Bold"
          active={state.bold}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <span className="font-bold">B</span>
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          active={state.italic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <span className="italic">I</span>
        </ToolbarButton>
        <ToolbarButton
          label="Underline"
          active={state.underline}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <span className="underline underline-offset-2">U</span>
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          active={state.strike}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <span className="line-through">S</span>
        </ToolbarButton>
        <ToolbarButton
          label="Inline code"
          active={state.code}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <span className="font-mono text-label-sm">{'</>'}</span>
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          label="Heading level 2"
          active={state.h2}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          H2
        </ToolbarButton>
        <ToolbarButton
          label="Heading level 3"
          active={state.h3}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          H3
        </ToolbarButton>
        <ToolbarButton
          label="Pull quote"
          active={state.blockquote}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          &ldquo;
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          label="Bulleted list"
          active={state.bulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <IconBulletList />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          active={state.orderedList}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <IconOrderedList />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          label={state.link ? 'Edit link' : 'Insert link'}
          active={openPanel === 'link'}
          onClick={() => (openPanel === 'link' ? closePanel() : openLinkPanel())}
        >
          <IconLink />
        </ToolbarButton>
        {/* Only offered when there is a link to remove — a permanently visible
            control that does nothing 95% of the time is just noise. */}
        {state.link && (
          <ToolbarButton
            label="Remove link"
            onClick={() =>
              editor.chain().focus().extendMarkRange('link').unsetLink().run()
            }
          >
            <IconUnlink />
          </ToolbarButton>
        )}
        <ToolbarButton
          label="Insert image"
          active={openPanel === 'image'}
          onClick={() => (openPanel === 'image' ? closePanel() : openImagePanel())}
        >
          <IconImage />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          label="Clear formatting"
          onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
        >
          <IconClearFormat />
        </ToolbarButton>
        <ToolbarButton
          label="Undo"
          disabled={!state.canUndo}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <IconUndo />
        </ToolbarButton>
        <ToolbarButton
          label="Redo"
          disabled={!state.canRedo}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <IconRedo />
        </ToolbarButton>
      </div>

      {openPanel === 'link' && (
        <ToolbarPopover label="Insert link" onClose={closePanel}>
          <label
            htmlFor={`${fieldId}-href`}
            className="block text-label-sm font-semibold uppercase text-content-secondary"
          >
            Link address
          </label>
          <input
            ref={linkInputRef}
            id={`${fieldId}-href`}
            type="text"
            inputMode="url"
            value={linkValue}
            onChange={(event) => {
              setLinkValue(event.target.value);
              setLinkError('');
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // The popover lives inside the article <form>; Enter here must
              // insert a link, not submit the article.
              event.preventDefault();
              applyLink();
            }}
            aria-invalid={Boolean(linkError)}
            aria-describedby={linkError ? `${fieldId}-href-error` : undefined}
            placeholder="https://example.com/story"
            className={`mt-1.5 ${FIELD_CLASS}`}
          />
          {linkError && (
            <p id={`${fieldId}-href-error`} className="mt-1.5 text-meta text-live">
              {linkError}
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={closePanel}
              className="pressable h-8 rounded-sm border border-line px-3 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={applyLink}
              className="pressable h-8 rounded-sm bg-accent px-3 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover"
            >
              Apply link
            </button>
          </div>
        </ToolbarPopover>
      )}

      {openPanel === 'image' && (
        <ToolbarPopover label="Insert image" onClose={closePanel}>
          {onRequestMedia && (
            <button
              type="button"
              onClick={browseMedia}
              disabled={browsing}
              className="pressable mb-3 flex h-9 w-full items-center justify-center gap-2 rounded-sm border border-line-strong px-3 text-body-sm font-semibold text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-50"
            >
              <IconImage />
              {browsing ? 'Opening media library…' : 'Choose from media library'}
            </button>
          )}

          <label
            htmlFor={`${fieldId}-src`}
            className="block text-label-sm font-semibold uppercase text-content-secondary"
          >
            Image address
          </label>
          <input
            ref={imageSrcRef}
            id={`${fieldId}-src`}
            type="text"
            inputMode="url"
            value={imageSrc}
            onChange={(event) => {
              setImageSrc(event.target.value);
              setImageError('');
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // Same reason as the link field: this input sits inside the
              // article <form>, so an unhandled Enter here submitted the whole
              // story instead of inserting the picture.
              event.preventDefault();
              applyImage();
            }}
            placeholder="https://example.com/photo.jpg"
            className={`mt-1.5 ${FIELD_CLASS}`}
          />

          <label
            htmlFor={`${fieldId}-alt`}
            className="mt-3 block text-label-sm font-semibold uppercase text-content-secondary"
          >
            Alt text
          </label>
          <input
            id={`${fieldId}-alt`}
            type="text"
            value={imageAlt}
            disabled={imageDecorative}
            onChange={(event) => {
              setImageAlt(event.target.value);
              setImageError('');
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              applyImage();
            }}
            aria-describedby={`${fieldId}-alt-hint`}
            placeholder="What the photograph shows"
            className={`mt-1.5 ${FIELD_CLASS} disabled:opacity-50`}
          />
          <p id={`${fieldId}-alt-hint`} className="mt-1.5 text-meta text-content-muted">
            Describe the picture for readers who cannot see it.
          </p>

          <label className="mt-2 flex items-center gap-2 text-meta text-content-secondary">
            <input
              type="checkbox"
              checked={imageDecorative}
              onChange={(event) => {
                setImageDecorative(event.target.checked);
                setImageError('');
              }}
              className="size-4 accent-[rgb(var(--accent))]"
            />
            Decorative only — skip the description
          </label>

          {imageError && (
            <p role="alert" className="mt-2 text-meta text-live">
              {imageError}
            </p>
          )}

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={closePanel}
              className="pressable h-8 rounded-sm border border-line px-3 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={applyImage}
              className="pressable h-8 rounded-sm bg-accent px-3 text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover"
            >
              Insert image
            </button>
          </div>
        </ToolbarPopover>
      )}
    </div>
  );
}

/* ── Counters ───────────────────────────────────────────────────────────── */

function EditorStats({ editor }: { editor: Editor }) {
  const { words, characters } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const text = e.getText({ blockSeparator: ' ' }).trim();
      return {
        words: text ? text.split(/\s+/).length : 0,
        characters: text.length,
      };
    },
  });

  return (
    <p className="text-meta text-content-muted" data-numeric>
      {words.toLocaleString('en-US')} {words === 1 ? 'word' : 'words'} ·{' '}
      {characters.toLocaleString('en-US')} characters
    </p>
  );
}

/* ── Editor ─────────────────────────────────────────────────────────────── */

interface RichTextEditorProps {
  content?: JSONContent;
  onChange: (content: JSONContent) => void;
  placeholder?: string;
  /** Names the writing surface for screen readers. */
  ariaLabel?: string;
  /**
   * Bengali copy needs the Bengali stack and looser leading; the `lang`
   * attribute also drives hyphenation and the `:lang(bn)` rule in globals.css.
   */
  contentLang?: 'bn' | 'en';
  /**
   * Opens the media library and resolves with the chosen asset, or null if the
   * editor backed out. Owned by /admin/media, which is another agent's screen —
   * the editor only asks.
   */
  onRequestMedia?: () => Promise<{ url: string; alt?: string } | null>;
  /** Invoked by Cmd/Ctrl+S so writers never leave the keyboard to save. */
  onSave?: () => void;
}

export default function RichTextEditor({
  content,
  onChange,
  placeholder = 'Start writing…',
  ariaLabel = 'Article body',
  contentLang = 'bn',
  onRequestMedia,
  onSave,
}: RichTextEditorProps) {
  // `useEditor` captures its options once, so anything the editor calls back
  // into is read through a ref rather than closed over at creation.
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  /**
   * The last document this editor handed upward. The parent stores it in state
   * and passes it straight back as `content`, so without this the sync effect
   * below would mistake every keystroke for an incoming document and reset the
   * caret to the top of the article.
   */
  const lastEmitted = useRef<JSONContent | null>(content ?? null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        // StarterKit v3 already ships Link and Underline. Registering them
        // separately produced "Duplicate extension names" warnings and left
        // configuration precedence undefined, so they are configured here.
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          // Applies to pasted and autolinked URLs too, not just the popover.
          isAllowedUri: (url: string) => normalizeLinkHref(url) !== null,
        },
        underline: {},
      }),
      TipTapImage.configure({
        // Base64 images would embed multi-megabyte payloads in the article JSON
        // and bypass the media library entirely.
        allowBase64: false,
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: content ?? '',
    onUpdate: ({ editor: instance }) => {
      const json = instance.getJSON();
      lastEmitted.current = json;
      onChangeRef.current(json);
    },
    editorProps: {
      attributes: {
        // No `prose` utilities: globals.css owns `.ProseMirror`, and it is the
        // same treatment the published article gets.
        class: `px-4 py-4 sm:px-5 ${contentLang === 'bn' ? 'font-bn-sans' : 'font-sans'}`,
        lang: contentLang,
        'aria-label': ariaLabel,
        'aria-multiline': 'true',
      },
      handleKeyDown: (_view, event) => {
        if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') {
          return false;
        }
        if (!onSaveRef.current) return false;
        event.preventDefault();
        onSaveRef.current();
        return true;
      },
    },
  });

  // Content arriving from outside: a re-fetch, or a recovered local draft. The
  // old editor read `content` exactly once, so restoring a draft updated state
  // and left the writer staring at an empty document.
  useEffect(() => {
    if (!editor || content === undefined) return;
    if (content === lastEmitted.current) return;
    lastEmitted.current = content;
    // `emitUpdate: false` — this is someone else's version arriving, not an
    // edit, so it must not bounce straight back out as a change and mark the
    // form dirty.
    editor.commands.setContent(content, { emitUpdate: false });
  }, [editor, content]);

  if (!editor) {
    // A sized placeholder rather than null: returning null collapses the card
    // and the page jumps when the editor mounts.
    return (
      <div
        className="h-96 rounded-md border border-line bg-surface-sunken"
        aria-hidden="true"
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface-raised focus-within:border-line-accent">
      <Toolbar editor={editor} onRequestMedia={onRequestMedia} />
      <EditorContent editor={editor} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-sunken px-3 py-2">
        <EditorStats editor={editor} />
        {onSave && (
          <p className="text-meta text-content-muted">
            <kbd className="rounded-xs border border-line bg-surface-raised px-1 font-sans">
              Ctrl
            </kbd>
            /
            <kbd className="rounded-xs border border-line bg-surface-raised px-1 font-sans">
              ⌘
            </kbd>
            {' + S saves'}
          </p>
        )}
      </div>
    </div>
  );
}

/* ── Icons ──────────────────────────────────────────────────────────────── */

function IconBulletList() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true">
      <circle cx="3.5" cy="5" r="1.4" />
      <circle cx="3.5" cy="10" r="1.4" />
      <circle cx="3.5" cy="15" r="1.4" />
      <path d="M7.5 4.25h9.5v1.5H7.5zM7.5 9.25h9.5v1.5H7.5zM7.5 14.25h9.5v1.5H7.5z" />
    </svg>
  );
}

function IconOrderedList() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true">
      <path d="M2 3.5h1.2v3.2H2zM2 8.4h2.4v.9H3v.6h1.4v2.3H2v-.9h1.4v-.6H2zM2 14h2.4v3.2H2v-.9h1.4v-.5H2z" />
      <path d="M7.5 4.25h9.5v1.5H7.5zM7.5 9.25h9.5v1.5H7.5zM7.5 14.25h9.5v1.5H7.5z" />
    </svg>
  );
}

function IconLink() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      className="size-4"
      aria-hidden="true"
    >
      <path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 1 0-7.07-7.07L11.5 4.4" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 1 0 7.07 7.07l1.3-1.3" />
    </svg>
  );
}

function IconUnlink() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      className="size-4"
      aria-hidden="true"
    >
      <path d="M17 7l3-3M4 20l3-3" />
      <path d="M9.5 14.5a5 5 0 0 0 6.4-.6l1.6-1.6" />
      <path d="M14.5 9.5a5 5 0 0 0-6.4.6l-1.6 1.6" />
    </svg>
  );
}

function IconImage() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinejoin="round"
      className="size-4"
      aria-hidden="true"
    >
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <circle cx="8.75" cy="9.75" r="1.6" />
      <path d="M4 16.5l4.6-4.2a2 2 0 0 1 2.7 0l3.2 3 1.6-1.4a2 2 0 0 1 2.7.1L21 16" />
    </svg>
  );
}

function IconClearFormat() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      className="size-4"
      aria-hidden="true"
    >
      <path d="M7 6h11M12.5 6L9 18" />
      <path d="M15 14l5 5m0-5l-5 5" />
    </svg>
  );
}

function IconUndo() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
      aria-hidden="true"
    >
      <path d="M8 8H4V4" />
      <path d="M4 8a8 8 0 1 1 2 9" />
    </svg>
  );
}

function IconRedo() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
      aria-hidden="true"
    >
      <path d="M16 8h4V4" />
      <path d="M20 8a8 8 0 1 0-2 9" />
    </svg>
  );
}
