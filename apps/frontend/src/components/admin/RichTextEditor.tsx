'use client';

import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TipTapLink from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import type { JSONContent } from '@tiptap/react';

/* ── Toolbar button ────────────────────────────────────── */
function ToolbarBtn({
  active,
  onClick,
  children,
  title,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`px-2.5 py-1.5 rounded text-sm font-medium transition ${
        active
          ? 'bg-[#D56001] text-white'
          : 'text-[#3D2A10] hover:bg-[#F5ECE0]'
      }`}
    >
      {children}
    </button>
  );
}

/* ── Toolbar ───────────────────────────────────────────── */
function Toolbar({ editor }: { editor: Editor }) {
  const addLink = () => {
    const url = window.prompt('URL:');
    if (url) {
      editor.chain().focus().setLink({ href: url }).run();
    }
  };

  const addImage = () => {
    const src = window.prompt('Image URL:');
    if (src) {
      editor.chain().focus().setImage({ src }).run();
    }
  };

  return (
    <div className="flex flex-wrap gap-0.5 px-3 py-2 border-b border-[#F5ECE0] bg-[#FDFAF6]">
      <ToolbarBtn
        title="Bold"
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        B
      </ToolbarBtn>
      <ToolbarBtn
        title="Italic"
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <em>I</em>
      </ToolbarBtn>
      <ToolbarBtn
        title="Underline"
        active={editor.isActive('underline')}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <u>U</u>
      </ToolbarBtn>
      <ToolbarBtn
        title="Strikethrough"
        active={editor.isActive('strike')}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <s>S</s>
      </ToolbarBtn>

      <div className="w-px h-6 bg-[#F5ECE0] mx-1 self-center" />

      <ToolbarBtn
        title="Heading 2"
        active={editor.isActive('heading', { level: 2 })}
        onClick={() =>
          editor.chain().focus().toggleHeading({ level: 2 }).run()
        }
      >
        H2
      </ToolbarBtn>
      <ToolbarBtn
        title="Heading 3"
        active={editor.isActive('heading', { level: 3 })}
        onClick={() =>
          editor.chain().focus().toggleHeading({ level: 3 }).run()
        }
      >
        H3
      </ToolbarBtn>

      <div className="w-px h-6 bg-[#F5ECE0] mx-1 self-center" />

      <ToolbarBtn
        title="Bullet List"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        • List
      </ToolbarBtn>
      <ToolbarBtn
        title="Ordered List"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        1. List
      </ToolbarBtn>
      <ToolbarBtn
        title="Blockquote"
        active={editor.isActive('blockquote')}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        &ldquo; Quote
      </ToolbarBtn>

      <div className="w-px h-6 bg-[#F5ECE0] mx-1 self-center" />

      <ToolbarBtn title="Add Link" onClick={addLink}>
        🔗
      </ToolbarBtn>
      <ToolbarBtn title="Add Image" onClick={addImage}>
        🖼
      </ToolbarBtn>

      <div className="w-px h-6 bg-[#F5ECE0] mx-1 self-center" />

      <ToolbarBtn
        title="Undo"
        onClick={() => editor.chain().focus().undo().run()}
      >
        ↩
      </ToolbarBtn>
      <ToolbarBtn
        title="Redo"
        onClick={() => editor.chain().focus().redo().run()}
      >
        ↪
      </ToolbarBtn>
    </div>
  );
}

/* ── Editor component ──────────────────────────────────── */
interface RichTextEditorProps {
  content?: JSONContent;
  onChange: (content: JSONContent) => void;
  placeholder?: string;
}

export default function RichTextEditor({
  content,
  onChange,
  placeholder = 'Start writing your article…',
}: RichTextEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Underline,
      TipTapLink.configure({ openOnClick: false }),
      Image,
      Placeholder.configure({ placeholder }),
    ],
    content: content ?? undefined,
    onUpdate: ({ editor: e }) => {
      onChange(e.getJSON());
    },
    editorProps: {
      attributes: {
        class:
          'prose prose-sm sm:prose-base max-w-none px-5 py-4 min-h-[320px] focus:outline-none text-[#1A1108]',
      },
    },
  });

  if (!editor) return null;

  return (
    <div className="border border-[#F5ECE0] rounded-xl overflow-hidden bg-white">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}
