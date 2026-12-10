/**
 * RichTextEditor.jsx — a TipTap rich-text editor with a formatting toolbar,
 * used to build newsletter sections. Stores and emits plain HTML. Styling is a
 * single scoped <style> block (the app keeps no CSS files); everything else is
 * inline, in the house style.
 */
import React, { useEffect, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TextStyle, FontSize } from "@tiptap/extension-text-style";

const PM_STYLE = `
.pm-editor .ProseMirror { outline: none; min-height: 120px; font-size: 14px; line-height: 1.6; color: var(--text); font-family: inherit; }
.pm-editor .ProseMirror > * + * { margin-top: 2px; }
.pm-editor .ProseMirror p { margin: 0 0 10px; }
.pm-editor .ProseMirror h2 { font-size: 20px; font-weight: 700; margin: 4px 0 10px; }
.pm-editor .ProseMirror h3 { font-size: 16px; font-weight: 700; margin: 4px 0 8px; }
.pm-editor .ProseMirror ul, .pm-editor .ProseMirror ol { margin: 0 0 10px; padding-left: 22px; }
.pm-editor .ProseMirror li { margin: 2px 0; }
.pm-editor .ProseMirror a { color: var(--brand, #E86C00); text-decoration: underline; }
.pm-editor .ProseMirror p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: var(--textMuted); float: left; height: 0; pointer-events: none; }
`;

function Tb({ active, onClick, title, children, width }) {
  return (
    <button type="button" title={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      style={{ minWidth: width ?? 30, height: 30, padding: "0 8px", borderRadius: 6, cursor: "pointer",
        border: "1px solid var(--cardBorder)", background: active ? "var(--text)" : "var(--card)",
        color: active ? "var(--card)" : "var(--text)", fontSize: 13, fontWeight: 700, fontFamily: "inherit", lineHeight: 1 }}>
      {children}
    </button>
  );
}

export default function RichTextEditor({ value, onChange, editable = true, placeholder = "Write…" }) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    editable,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true } }),
      TextStyle,
      FontSize,
      Placeholder.configure({ placeholder }),
    ],
    content: value || "",
    onUpdate: ({ editor }) => onChangeRef.current?.(editor.getHTML()),
  });

  // Pull in an external change (e.g. the AI rewrote this section) without
  // disturbing the caret while someone is typing.
  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if ((value || "") !== current) editor.commands.setContent(value || "", false);
  }, [value, editor]);

  useEffect(() => { if (editor) editor.setEditable(editable); }, [editable, editor]);

  if (!editor) return null;
  const SIZES = [["Small", "13px"], ["Normal", ""], ["Large", "18px"], ["X-Large", "22px"]];

  return (
    <div className="pm-editor" style={{ border: "1px solid var(--cardBorder)", borderRadius: 8, background: "var(--card)" }}>
      <style>{PM_STYLE}</style>
      {editable && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, padding: 6, borderBottom: "1px solid var(--cardBorder)", position: "sticky", top: 0, background: "var(--card)", borderRadius: "8px 8px 0 0", zIndex: 1 }}>
          <Tb active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold"><b>B</b></Tb>
          <Tb active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic"><i>I</i></Tb>
          <Tb active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Underline"><u>U</u></Tb>
          <Tb active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strikethrough"><s>S</s></Tb>
          <span style={{ width: 1, background: "var(--cardBorder)", margin: "0 2px" }} />
          <Tb active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="Heading" width={34}>H2</Tb>
          <Tb active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title="Subheading" width={34}>H3</Tb>
          <select title="Font size" value="" onChange={(e) => { const val = e.target.value; const ch = editor.chain().focus(); (val ? ch.setFontSize(val) : ch.unsetFontSize()).run(); }}
            style={{ height: 30, borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 12, padding: "0 4px" }}>
            <option value="" disabled>Size</option>
            {SIZES.map(([l, s]) => <option key={l} value={s}>{l}</option>)}
          </select>
          <span style={{ width: 1, background: "var(--cardBorder)", margin: "0 2px" }} />
          <Tb active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Bullet list">•</Tb>
          <Tb active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Numbered list" width={34}>1.</Tb>
          <Tb active={editor.isActive("link")} onClick={() => {
            const prev = editor.getAttributes("link").href || "";
            const url = window.prompt("Link URL", prev);
            if (url === null) return;
            if (url === "") editor.chain().focus().extendMarkRange("link").unsetLink().run();
            else editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
          }} title="Link">🔗</Tb>
          <Tb onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} title="Clear formatting">⌫</Tb>
        </div>
      )}
      <div style={{ padding: "10px 12px" }}><EditorContent editor={editor} /></div>
    </div>
  );
}
