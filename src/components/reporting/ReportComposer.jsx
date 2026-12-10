/**
 * ReportComposer.jsx — build a report from scratch off the file repository.
 *
 * Three steps: pick source material from the repository, tell the AI what to
 * write, then edit the draft it returns. Nothing is pulled from Vanta's
 * portfolio data — the sources are whatever the user curated in Files.
 */
import React, { useState, useRef } from "react";
import { useQuery, useAction, useMutation } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import { hubCard, eyebrow, Icon } from "./ui.jsx";

const TYPE_LABEL = { mpr: "MPR", board: "Board pack", lp_report: "LP report", newsletter: "Newsletter" };
const KIND_ICON = { file: "insert_drive_file", document: "article", link: "link" };

const btn = (variant = "ghost") => ({
  display: "inline-flex", alignItems: "center", gap: 6, height: 36, padding: "0 14px",
  borderRadius: 6, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
  border: variant === "primary" ? "1px solid var(--text)" : "1px solid var(--cardBorder)",
  background: variant === "primary" ? "var(--text)" : "var(--card)",
  color: variant === "primary" ? "var(--bg)" : "var(--text)",
});
const field = {
  width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid var(--cardBorder)",
  background: "var(--inputBg)", color: "var(--text)", fontFamily: "inherit", fontSize: 14,
  lineHeight: 1.5, boxSizing: "border-box", resize: "vertical", display: "block", verticalAlign: "top",
  // Promote to its own compositing layer. Under the app-wide html{zoom:0.9}
  // (index.html) Chromium mispositions the text caret inside a textarea that
  // sits under a transformed/animated ancestor — the caret renders above the
  // box. Its own layer makes the caret compute against the field itself.
  transform: "translateZ(0)",
};
const stepDot = (active, done) => ({
  display: "inline-flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, borderRadius: "50%",
  fontSize: 12, fontWeight: 700, flexShrink: 0,
  background: done ? "var(--text)" : active ? "var(--text)" : "var(--inputBg)",
  color: done || active ? "var(--bg)" : "var(--textMuted)",
  border: active || done ? "none" : "1px solid var(--cardBorder)",
});

export default function ReportComposer({ reportType = "newsletter", onDraft, onClose }) {
  const folders = useQuery(api.fileRepo.folders);
  const draftAction = useAction(api.lpProfiles.generateReportContent);
  const uploadUrl = useMutation(api.fileRepo.generateUploadUrl);
  const addFile = useMutation(api.fileRepo.addFile);
  const createFolder = useMutation(api.fileRepo.createFolder);
  const navigate = useNavigate();
  const fileRef = useRef(null);

  const [folderId, setFolderId] = useState(null);
  const [selected, setSelected] = useState({});      // itemId -> item
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [draft, setDraft] = useState(null);          // { sections: [...] }
  const models = useQuery(api.reportAi.catalog) ?? [];
  const resolved = useQuery(api.reportAi.resolveModel);
  const [model, setModel] = useState(null);
  const activeModel = model ?? resolved?.id ?? null;

  const items = useQuery(api.fileRepo.items, folderId ? { folderId } : "skip");
  const sourceText = useQuery(api.fileRepo.sourceText, Object.keys(selected).length ? { itemIds: Object.keys(selected) } : "skip");
  const selectedList = Object.values(selected);

  const toggle = (item) => setSelected((prev) => {
    const next = { ...prev };
    if (next[item._id]) delete next[item._id]; else next[item._id] = item;
    return next;
  });

  // Upload straight into the repository without leaving the composer. New files
  // land in the selected folder (or a "Report uploads" data room) and are added
  // to the chosen sources immediately — and show up in Files too.
  const ensureFolderId = async () => {
    if (folderId) return folderId;
    const existing = (folders ?? []).find((f) => !f.parentId && f.name === "Report uploads");
    if (existing) return existing._id;
    return await createFolder({ name: "Report uploads" });
  };
  const onUpload = async (files) => {
    setUploading(true);
    try {
      const target = await ensureFolderId();
      const added = [];
      for (const file of files) {
        const url = await uploadUrl();
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
        const { storageId } = await res.json();
        const id = await addFile({ folderId: target, fileId: storageId, name: file.name, fileType: file.type, fileSize: file.size });
        added.push({ _id: id, kind: "file", name: file.name, fileType: file.type });
      }
      setSelected((prev) => { const next = { ...prev }; for (const it of added) next[it._id] = it; return next; });
      if (!folderId) setFolderId(target);
      toastSuccess(files.length > 1 ? `${files.length} files uploaded` : "File uploaded", "Saved to Files and added as a source.");
    } catch (e) { toastError("Upload failed", friendlyError(e)); }
    finally { setUploading(false); }
  };
  const UploadBtn = () => (
    <button type="button" style={btn("ghost")} disabled={uploading} onClick={() => fileRef.current?.click()}>
      <Icon name="upload" size={16} /> {uploading ? "Uploading…" : "Upload files"}
    </button>
  );

  const generate = async () => {
    if (!prompt.trim()) { toastError("Tell the AI what to write"); return; }
    setBusy(true);
    try {
      const result = await draftAction({
        reportType,
        prompt: prompt.trim(),
        attachmentText: sourceText || undefined,
        ...(activeModel ? { model: activeModel } : {}),
      });
      setDraft(result);
      toastSuccess("Draft ready — edit below");
    } catch (err) { toastError("Couldn't create the draft", friendlyError(err)); }
    finally { setBusy(false); }
  };

  const updateSection = (i, patch) => setDraft((d) => ({
    ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)),
  }));

  const roots = (folders ?? []).filter((f) => !f.parentId);
  const children = (id) => (folders ?? []).filter((f) => String(f.parentId) === String(id));

  return (
    <div style={{ ...hubCard, padding: 0, overflow: "hidden" }}>
      {/* header / steps */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 20px", borderBottom: "1px solid var(--cardBorder)", background: "var(--inputBg)" }}>
        <Icon name="auto_awesome" size={20} style={{ color: "var(--brand, #E86C00)" }} />
        <span style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>Compose {TYPE_LABEL[reportType] ?? "report"}</span>
        <span style={{ flex: 1 }} />
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--textMuted)" }}>
          <span style={stepDot(!draft, false)}>1</span> Sources
          <span style={{ opacity: 0.4 }}>→</span>
          <span style={stepDot(!draft, false)}>2</span> Prompt
          <span style={{ opacity: 0.4 }}>→</span>
          <span style={stepDot(!!draft, false)}>3</span> Edit
        </span>
        {onClose && <button type="button" style={btn("ghost")} onClick={onClose}><Icon name="close" size={16} /></button>}
      </div>

      {!draft ? (
        <div style={{ padding: 20, display: "grid", gap: 20 }}>
          {/* source picker */}
          <div>
            <input ref={fileRef} type="file" multiple style={{ display: "none" }}
              onChange={(e) => { if (e.target.files.length) onUpload([...e.target.files]); e.target.value = ""; }} />
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <span style={eyebrow}>1 · Pick source material</span>
              <span style={{ flex: 1 }} />
              <button type="button" onClick={() => navigate("/files")} style={{ background: "none", border: "none", cursor: "pointer", fontFamily: "inherit",
                fontSize: 13, color: "var(--brand, #8b5cf6)", display: "inline-flex", alignItems: "center", gap: 4, padding: 0 }}>
                <Icon name="folder_open" size={16} /> Open Files
              </button>
              <UploadBtn />
            </div>
            {folders === undefined ? (
              <div style={{ color: "var(--textMuted)", fontSize: 13 }}>Loading repository…</div>
            ) : roots.length === 0 ? (
              <div style={{ ...hubCard, padding: 20, fontSize: 13, color: "var(--textMuted)" }}>
                Nothing in the repository yet. Upload files right here — they're saved to{" "}
                <button type="button" onClick={() => navigate("/files")} style={{ background: "none", border: "none", padding: 0, cursor: "pointer",
                  fontFamily: "inherit", fontSize: 13, color: "var(--brand, #8b5cf6)", textDecoration: "underline" }}>Files</button>{" "}
                and added as sources — or open Files to add documents and links first.
                <div style={{ marginTop: 12 }}><UploadBtn /></div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <div style={{ ...hubCard, width: 220, flexShrink: 0, padding: "6px 0", maxHeight: 280, overflow: "auto" }}>
                  {roots.map((f) => (
                    <React.Fragment key={f._id}>
                      <FolderRow f={f} depth={0} active={folderId} onSelect={setFolderId} />
                      {children(f._id).map((c) => <FolderRow key={c._id} f={c} depth={1} active={folderId} onSelect={setFolderId} />)}
                    </React.Fragment>
                  ))}
                </div>
                <div style={{ ...hubCard, flex: 1, minWidth: 0, padding: 0, maxHeight: 280, overflow: "auto" }}>
                  {!folderId ? (
                    <div style={{ padding: 20, fontSize: 13, color: "var(--textMuted)" }}>Select a folder to see its items.</div>
                  ) : items === undefined ? (
                    <div style={{ padding: 20, fontSize: 13, color: "var(--textMuted)" }}>Loading…</div>
                  ) : items.length === 0 ? (
                    <div style={{ padding: 20, fontSize: 13, color: "var(--textMuted)" }}>This folder is empty.</div>
                  ) : items.map((item, i) => (
                    <label key={item._id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", cursor: "pointer",
                      borderTop: i ? "1px solid var(--cardBorder)" : "none" }}>
                      <input type="checkbox" checked={!!selected[item._id]} onChange={() => toggle(item)} />
                      <Icon name={KIND_ICON[item.kind]} size={18} style={{ color: "var(--textMuted)" }} />
                      <span style={{ flex: 1, fontSize: 13.5, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
                      <span style={{ fontSize: 11.5, color: "var(--textMuted)", textTransform: "capitalize" }}>{item.kind}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            {selectedList.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {selectedList.map((item) => (
                  <span key={item._id} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: 4,
                    background: "var(--inputBg)", fontSize: 12, color: "var(--text)" }}>
                    <Icon name={KIND_ICON[item.kind]} size={13} /> {item.name}
                    <button type="button" onClick={() => toggle(item)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", padding: 0, fontSize: 14 }}>×</button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* prompt */}
          <div>
            <div style={{ ...eyebrow, marginBottom: 8 }}>2 · What should the report say?</div>
            <textarea style={{ ...field, minHeight: 100 }} value={prompt} onChange={(e) => setPrompt(e.target.value)}
              placeholder={`Describe the ${TYPE_LABEL[reportType] ?? "report"} to draft from the selected sources — the angle, what to emphasise, the audience.`} />
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
              <button type="button" style={btn("primary")} disabled={busy} onClick={generate}>
                <Icon name="auto_awesome" size={16} /> {busy ? "Drafting…" : "Generate draft"}
              </button>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }} title="Pick the AI model for this draft">
                <Icon name="tune" size={15} style={{ color: "var(--textMuted)" }} />
                <select value={activeModel ?? ""} onChange={(e) => setModel(e.target.value)}
                  style={{ height: 34, borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontSize: 13, fontFamily: "inherit", padding: "0 8px" }}>
                  {models.map((m) => <option key={m.id} value={m.id} title={m.tagline}>{m.alias}</option>)}
                </select>
              </span>
              <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>
                {selectedList.length} source{selectedList.length !== 1 ? "s" : ""} selected
              </span>
            </div>
          </div>
        </div>
      ) : (
        /* draft editor */
        <div style={{ padding: 20, display: "grid", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ ...eyebrow }}>3 · Edit the draft</div>
            <span style={{ flex: 1 }} />
            <button type="button" style={btn("ghost")} onClick={() => setDraft(null)}><Icon name="arrow_back" size={16} /> Back to sources</button>
            <button type="button" style={btn("ghost")} disabled={busy} onClick={generate}><Icon name="refresh" size={16} /> Regenerate</button>
            {onDraft && <button type="button" style={btn("primary")} onClick={() => onDraft(draft, { prompt, sourceText })}><Icon name="check" size={16} /> Use this draft</button>}
          </div>
          {(draft.sections ?? []).length === 0 && (
            <div style={{ color: "var(--textMuted)", fontSize: 13 }}>The model returned no sections. Try a more specific prompt.</div>
          )}
          {(draft.sections ?? []).map((s, i) => (
            <div key={i} style={{ ...hubCard, padding: 14 }}>
              <input style={{ ...field, fontWeight: 600, marginBottom: 8 }} value={s.title ?? ""} onChange={(e) => updateSection(i, { title: e.target.value })} placeholder="Section title" />
              <textarea style={{ ...field, minHeight: 120 }} value={s.body ?? ""} onChange={(e) => updateSection(i, { body: e.target.value })} placeholder="Section content" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FolderRow({ f, depth, active, onSelect }) {
  return (
    <div onClick={() => onSelect(f._id)} style={{
      display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", paddingLeft: 12 + depth * 16, cursor: "pointer",
      fontSize: 13.5, color: "var(--text)", fontWeight: active === f._id ? 600 : 400,
      background: active === f._id ? "var(--inputBg)" : "transparent",
    }}>
      <Icon name="folder" size={16} style={{ color: "var(--textMuted)" }} />
      <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
      <span style={{ fontSize: 11.5, color: "var(--textMuted)" }}>{f.itemCount || ""}</span>
    </div>
  );
}
