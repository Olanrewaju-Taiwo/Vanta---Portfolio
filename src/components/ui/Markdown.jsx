/**
 * components/ui/Markdown.jsx — tiny, dependency-free markdown renderer.
 *
 * The assistant replies in light markdown (**bold**, `code`, "- " bullets,
 * "1." lists). Rendered as plain text those show as literal asterisks; this
 * turns the common cases into real elements. Not a full parser — deliberately
 * small, safe (no raw HTML), and good enough for chat answers.
 */
import React from "react";

// Inline: **bold** and `code`.
function inline(text, keyBase) {
  const nodes = [];
  const re = /(\*\*([^*]+)\*\*|`([^`]+)`)/;
  let rest = String(text);
  let k = 0;
  while (rest.length) {
    const m = rest.match(re);
    if (!m) { nodes.push(rest); break; }
    if (m.index > 0) nodes.push(rest.slice(0, m.index));
    if (m[2] !== undefined) {
      nodes.push(<strong key={`${keyBase}-b${k++}`}>{m[2]}</strong>);
    } else {
      nodes.push(
        <code key={`${keyBase}-c${k++}`} style={{ background: "var(--inputBg)", borderRadius: 4, padding: "1px 5px", fontSize: "0.9em" }}>
          {m[3]}
        </code>
      );
    }
    rest = rest.slice(m.index + m[0].length);
  }
  return nodes;
}

export default function Markdown({ text }) {
  const lines = String(text || "").split("\n");
  const out = [];
  let list = null; // { type: "ul" | "ol", items: [] }

  const flush = () => {
    if (!list) return;
    const Tag = list.type;
    const key = `list-${out.length}`;
    out.push(
      <Tag key={key} style={{ margin: "4px 0 6px", paddingLeft: 20 }}>
        {list.items.map((it, i) => (
          <li key={i} style={{ marginBottom: 3 }}>{inline(it, `${key}-${i}`)}</li>
        ))}
      </Tag>
    );
    list = null;
  };

  lines.forEach((raw, idx) => {
    const line = raw.replace(/\s+$/, "");
    const bullet = line.match(/^\s*[-*]\s+(.*)/);
    const numbered = line.match(/^\s*\d+\.\s+(.*)/);
    const heading = line.match(/^\s*#{1,4}\s+(.*)/);

    if (bullet) {
      if (!list || list.type !== "ul") { flush(); list = { type: "ul", items: [] }; }
      list.items.push(bullet[1]);
      return;
    }
    if (numbered) {
      if (!list || list.type !== "ol") { flush(); list = { type: "ol", items: [] }; }
      list.items.push(numbered[1]);
      return;
    }
    flush();
    if (heading) {
      out.push(<div key={`h${idx}`} style={{ fontWeight: 800, margin: "6px 0 2px" }}>{inline(heading[1], `h${idx}`)}</div>);
      return;
    }
    if (!line.trim()) { out.push(<div key={`sp${idx}`} style={{ height: 6 }} />); return; }
    out.push(<div key={`p${idx}`} style={{ marginBottom: 2 }}>{inline(line, `p${idx}`)}</div>);
  });
  flush();

  return <div>{out}</div>;
}
