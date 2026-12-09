/**
 * FilesView.jsx — the file repository.
 *
 * A curated document store the user builds by hand: nested folders holding
 * uploaded files, in-app documents and links. This is the source material
 * reports are composed from. A secondary "All Vanta files" tab surfaces the
 * auto-aggregated files already scattered across the app, read-only.
 */
import React, { useState, useMemo, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import { hubCard, th, td, num, eyebrow, Icon } from "./reporting/ui.jsx";

// ── shared bits ───────────────────────────────────────────────────────────────

const btn = (variant = "ghost") => ({
  display: "inline-flex", alignItems: "center", gap: 6, height: 34, padding: "0 12px",
  borderRadius: 6, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer",
  whiteSpace: "nowrap",
  border: variant === "primary" ? "1px solid var(--text)" : "1px solid var(--cardBorder)",
  background: variant === "primary" ? "var(--text)" : "var(--card)",
  color: variant === "primary" ? "var(--bg)" : "var(--text)",
});
const field = {
  height: 34, padding: "0 10px", borderRadius: 6, border: "1px solid var(--cardBorder)",
  background: "var(--inputBg)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5,
  outline: "none", boxSizing: "border-box",
};

function formatSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function formatDate(ts) {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function fileIcon(mimeType) {
  if (!mimeType) return "insert_drive_file";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.includes("pdf")) return "picture_as_pdf";
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel") || mimeType.includes("csv")) return "table_chart";
  if (mimeType.includes("presentation") || mimeType.includes("powerpoint")) return "slideshow";
  if (mimeType.includes("document") || mimeType.includes("word") || mimeType.includes("text")) return "article";
  if (mimeType.includes("zip") || mimeType.includes("compressed")) return "folder_zip";
  return "insert_drive_file";
}
const KIND_ICON = { file: "insert_drive_file", document: "article", link: "link" };

// ── folder tree ───────────────────────────────────────────────────────────────

function FolderNode({ folder, childrenOf, depth, selectedId, expanded, onToggle, onSelect }) {
  const kids = childrenOf.get(String(folder._id)) ?? [];
  const isOpen = expanded.has(String(folder._id));
  const active = selectedId === folder._id;
  return (
    <>
      <div
        onClick={() => onSelect(folder._id)}
        style={{
          display: "flex", alignItems: "center", gap: 6, padding: "7px 10px",
          paddingLeft: 10 + depth * 16, cursor: "pointer", fontSize: 13.5,
          color: "var(--text)", fontWeight: active ? 600 : 400,
          background: active ? "var(--inputBg)" : "transparent",
          borderLeft: `3px solid ${active ? "var(--accent, var(--text))" : "transparent"}`,
        }}
      >
        <span
          onClick={(e) => { e.stopPropagation(); if (kids.length) onToggle(folder._id); }}
          style={{ width: 16, display: "inline-flex", justifyContent: "center", color: "var(--textMuted)" }}
        >
          {kids.length > 0 && <Icon name={isOpen ? "expand_more" : "chevron_right"} size={16} />}
        </span>
        <Icon name={isOpen && kids.length ? "folder_open" : "folder"} size={17} style={{ color: "var(--textMuted)" }} />
        <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{folder.name}</span>
        <span style={{ fontSize: 11.5, color: "var(--textMuted)", ...num }}>{folder.itemCount || ""}</span>
      </div>
      {isOpen && kids.map((k) => (
        <FolderNode key={k._id} folder={k} childrenOf={childrenOf} depth={depth + 1}
          selectedId={selectedId} expanded={expanded} onToggle={onToggle} onSelect={onSelect} />
      ))}
    </>
  );
}

// ── repository ────────────────────────────────────────────────────────────────

function Repository({ canManage }) {
  const folders = useQuery(api.fileRepo.folders);
  const createFolder = useMutation(api.fileRepo.createFolder);
  const renameFolder = useMutation(api.fileRepo.renameFolder);
  const deleteFolder = useMutation(api.fileRepo.deleteFolder);

  const [selectedId, setSelectedId] = useState(null);
  const [expanded, setExpanded] = useState(new Set());
  const [newFolder, setNewFolder] = useState(null); // { parentId } | null
  const [folderName, setFolderName] = useState("");

  const childrenOf = useMemo(() => {
    const map = new Map();
    for (const f of folders ?? []) {
      const key = String(f.parentId ?? "root");
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(f);
    }
    return map;
  }, [folders]);

  const roots = childrenOf.get("root") ?? [];
  const selected = (folders ?? []).find((f) => f._id === selectedId) ?? null;

  const toggle = (id) => setExpanded((prev) => {
    const next = new Set(prev);
    next.has(String(id)) ? next.delete(String(id)) : next.add(String(id));
    return next;
  });

  const submitFolder = async () => {
    const name = folderName.trim();
    if (!name) return;
    try {
      const id = await createFolder({ name, parentId: newFolder.parentId ?? undefined });
      if (newFolder.parentId) setExpanded((p) => new Set(p).add(String(newFolder.parentId)));
      setSelectedId(id);
      setFolderName(""); setNewFolder(null);
      toastSuccess("Folder created");
    } catch (err) { toastError("Could not create folder", friendlyError(err)); }
  };

  const doRename = async () => {
    const name = window.prompt("Rename folder", selected.name);
    if (name && name.trim() && name.trim() !== selected.name) {
      try { await renameFolder({ id: selected._id, name: name.trim() }); toastSuccess("Renamed"); }
      catch (err) { toastError("Could not rename", friendlyError(err)); }
    }
  };
  const doDelete = async () => {
    if (await confirmDialog({ title: "Delete folder", message: `Delete "${selected.name}" and everything inside it? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" })) {
      try { await deleteFolder({ id: selected._id }); setSelectedId(null); toastSuccess("Folder deleted"); }
      catch (err) { toastError("Could not delete", friendlyError(err)); }
    }
  };

  if (folders === undefined) return <div style={{ padding: 32, color: "var(--textMuted)" }}>Loading…</div>;

  return (
    <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
      {/* folder tree */}
      <nav style={{ ...hubCard, padding: "10px 0", width: 260, flexShrink: 0, alignSelf: "stretch" }}>
        <div style={{ display: "flex", alignItems: "center", padding: "4px 14px 10px" }}>
          <span style={eyebrow}>Folders</span>
          <span style={{ flex: 1 }} />
          {canManage && (
            <button type="button" title="New top-level folder" onClick={() => { setNewFolder({ parentId: null }); setFolderName(""); }}
              style={{ ...btn("ghost"), height: 26, padding: "0 8px", fontSize: 12 }}>
              <Icon name="create_new_folder" size={16} />
            </button>
          )}
        </div>
        {newFolder && newFolder.parentId == null && (
          <div style={{ display: "flex", gap: 6, padding: "0 12px 10px" }}>
            <input autoFocus style={{ ...field, flex: 1 }} placeholder="Folder name" value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") submitFolder(); if (e.key === "Escape") setNewFolder(null); }} />
            <button type="button" style={{ ...btn("primary"), height: 34, padding: "0 10px" }} onClick={submitFolder}><Icon name="check" size={16} /></button>
          </div>
        )}
        {roots.length === 0 && !newFolder && (
          <div style={{ padding: "8px 16px 16px", fontSize: 12.5, color: "var(--textMuted)" }}>
            No folders yet. Create one to start gathering source material.
          </div>
        )}
        {roots.map((f) => (
          <FolderNode key={f._id} folder={f} childrenOf={childrenOf} depth={0}
            selectedId={selectedId} expanded={expanded} onToggle={toggle} onSelect={setSelectedId} />
        ))}
      </nav>

      {/* folder contents */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {!selected ? (
          <div style={{ ...hubCard, padding: "64px 32px", textAlign: "center", color: "var(--textMuted)" }}>
            <Icon name="folder_open" size={40} style={{ opacity: 0.5 }} />
            <div style={{ marginTop: 12, fontSize: 14 }}>Select a folder, or create one, to add files, documents and links.</div>
          </div>
        ) : (
          <FolderContents
            folder={selected} canManage={canManage}
            onNewSubfolder={() => { setNewFolder({ parentId: selected._id }); setFolderName(""); }}
            onRename={doRename} onDelete={doDelete}
            subfolderInput={newFolder && String(newFolder.parentId) === String(selected._id) ? (
              <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
                <input autoFocus style={{ ...field, flex: 1, maxWidth: 280 }} placeholder="Subfolder name" value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") submitFolder(); if (e.key === "Escape") setNewFolder(null); }} />
                <button type="button" style={btn("primary")} onClick={submitFolder}><Icon name="check" size={16} /> Add</button>
                <button type="button" style={btn("ghost")} onClick={() => setNewFolder(null)}>Cancel</button>
              </div>
            ) : null}
          />
        )}
      </div>
    </div>
  );
}

// ── one folder's contents ─────────────────────────────────────────────────────

function FolderContents({ folder, canManage, onNewSubfolder, onRename, onDelete, subfolderInput }) {
  const items = useQuery(api.fileRepo.items, { folderId: folder._id });
  const uploadUrl = useMutation(api.fileRepo.generateUploadUrl);
  const addFile = useMutation(api.fileRepo.addFile);
  const addLink = useMutation(api.fileRepo.addLink);
  const removeItem = useMutation(api.fileRepo.removeItem);

  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [linkForm, setLinkForm] = useState(false);
  const [linkName, setLinkName] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [editing, setEditing] = useState(null); // item being documented, or "new"

  const onUpload = async (files) => {
    setBusy(true);
    try {
      for (const file of files) {
        const url = await uploadUrl();
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
        const { storageId } = await res.json();
        await addFile({ folderId: folder._id, fileId: storageId, name: file.name, fileType: file.type, fileSize: file.size });
      }
      toastSuccess(files.length > 1 ? `${files.length} files uploaded` : "File uploaded");
    } catch (err) { toastError("Upload failed", friendlyError(err)); }
    finally { setBusy(false); }
  };

  const submitLink = async () => {
    try {
      await addLink({ folderId: folder._id, name: linkName.trim() || linkUrl.trim(), url: linkUrl.trim(), note: undefined });
      setLinkForm(false); setLinkName(""); setLinkUrl("");
      toastSuccess("Link added");
    } catch (err) { toastError("Could not add link", friendlyError(err)); }
  };

  const del = async (item) => {
    if (await confirmDialog({ title: "Delete item", message: `Delete "${item.name}"?`, confirmLabel: "Delete", tone: "danger" })) {
      try { await removeItem({ id: item._id }); toastSuccess("Deleted"); }
      catch (err) { toastError("Could not delete", friendlyError(err)); }
    }
  };

  if (editing) return <DocumentEditor folderId={folder._id} item={editing === "new" ? null : editing} onClose={() => setEditing(null)} />;

  return (
    <div
      onDragOver={(e) => { if (canManage) e.preventDefault(); }}
      onDrop={(e) => { if (canManage && e.dataTransfer.files.length) { e.preventDefault(); onUpload([...e.dataTransfer.files]); } }}
    >
      {/* header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <Icon name="folder_open" size={22} style={{ color: "var(--textMuted)" }} />
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--text)" }}>{folder.name}</h2>
        <span style={{ flex: 1 }} />
        {canManage && (
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={btn("ghost")} onClick={onNewSubfolder}><Icon name="create_new_folder" size={16} /> Subfolder</button>
            <button type="button" style={btn("ghost")} title="Rename" onClick={onRename}><Icon name="edit" size={16} /></button>
            <button type="button" style={btn("ghost")} title="Delete folder" onClick={onDelete}><Icon name="delete" size={16} /></button>
          </div>
        )}
      </div>
      <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 16 }}>Created {formatDate(folder.createdAt)}{folder.createdBy ? ` · ${folder.createdBy}` : ""}</div>

      {subfolderInput}

      {/* add toolbar */}
      {canManage && (
        <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
          <input ref={fileRef} type="file" multiple style={{ display: "none" }}
            onChange={(e) => { if (e.target.files.length) onUpload([...e.target.files]); e.target.value = ""; }} />
          <button type="button" style={btn("primary")} disabled={busy} onClick={() => fileRef.current?.click()}>
            <Icon name="upload_file" size={16} /> {busy ? "Uploading…" : "Upload file"}
          </button>
          <button type="button" style={btn("ghost")} onClick={() => setEditing("new")}><Icon name="note_add" size={16} /> New document</button>
          <button type="button" style={btn("ghost")} onClick={() => setLinkForm((v) => !v)}><Icon name="add_link" size={16} /> Add link</button>
        </div>
      )}

      {linkForm && (
        <div style={{ ...hubCard, padding: 14, marginBottom: 16, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input style={{ ...field, flex: "1 1 180px" }} placeholder="Label (optional)" value={linkName} onChange={(e) => setLinkName(e.target.value)} />
          <input autoFocus style={{ ...field, flex: "2 1 280px" }} placeholder="https://…" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitLink(); }} />
          <button type="button" style={btn("primary")} disabled={!linkUrl.trim()} onClick={submitLink}>Add</button>
          <button type="button" style={btn("ghost")} onClick={() => setLinkForm(false)}>Cancel</button>
        </div>
      )}

      {/* items */}
      {items === undefined ? (
        <div style={{ padding: 24, color: "var(--textMuted)" }}>Loading…</div>
      ) : items.length === 0 ? (
        <div style={{ ...hubCard, padding: "48px 32px", textAlign: "center", color: "var(--textMuted)" }}>
          <Icon name="inventory_2" size={34} style={{ opacity: 0.5 }} />
          <div style={{ marginTop: 10, fontSize: 13.5 }}>
            {canManage ? "Empty folder. Upload files, write a document, add a link — or drag files here." : "No items in this folder."}
          </div>
        </div>
      ) : (
        <div style={{ ...hubCard, overflow: "hidden" }}>
          {items.map((item, i) => (
            <div key={item._id} style={{
              display: "flex", alignItems: "center", gap: 12, padding: "12px 16px",
              borderTop: i ? "1px solid var(--cardBorder)" : "none",
            }}>
              <Icon name={item.kind === "file" ? fileIcon(item.fileType) : KIND_ICON[item.kind]} size={20} style={{ color: "var(--textMuted)", flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</div>
                <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
                  {item.kind === "file" && `File · ${formatSize(item.fileSize) || "—"}`}
                  {item.kind === "document" && `Document · ${(item.body || "").length} chars`}
                  {item.kind === "link" && <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.url}</span>}
                  {" · "}{formatDate(item.updatedAt ?? item.createdAt)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                {item.kind === "file" && item.fileUrl && (
                  <a href={item.fileUrl} target="_blank" rel="noopener noreferrer" title="Open" style={{ ...btn("ghost"), textDecoration: "none" }}><Icon name="open_in_new" size={16} /></a>
                )}
                {item.kind === "link" && (
                  <a href={item.url} target="_blank" rel="noopener noreferrer" title="Open link" style={{ ...btn("ghost"), textDecoration: "none" }}><Icon name="open_in_new" size={16} /></a>
                )}
                {item.kind === "document" && canManage && (
                  <button type="button" style={btn("ghost")} title="Edit" onClick={() => setEditing(item)}><Icon name="edit" size={16} /></button>
                )}
                {canManage && (
                  <button type="button" style={btn("ghost")} title="Delete" onClick={() => del(item)}><Icon name="delete" size={16} /></button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── in-app document editor ────────────────────────────────────────────────────

function DocumentEditor({ folderId, item, onClose }) {
  const addDocument = useMutation(api.fileRepo.addDocument);
  const updateItem = useMutation(api.fileRepo.updateItem);
  const [name, setName] = useState(item?.name ?? "");
  const [body, setBody] = useState(item?.body ?? "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) { toastError("Title required"); return; }
    setBusy(true);
    try {
      if (item) await updateItem({ id: item._id, name, body });
      else await addDocument({ folderId, name, body });
      toastSuccess("Document saved");
      onClose();
    } catch (err) { toastError("Could not save", friendlyError(err)); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ ...hubCard, padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <Icon name="article" size={20} style={{ color: "var(--textMuted)" }} />
        <span style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>{item ? "Edit document" : "New document"}</span>
        <span style={{ flex: 1 }} />
        <button type="button" style={btn("ghost")} onClick={onClose}>Cancel</button>
        <button type="button" style={btn("primary")} disabled={busy} onClick={save}><Icon name="save" size={16} /> {busy ? "Saving…" : "Save"}</button>
      </div>
      <input style={{ ...field, width: "100%", height: 40, fontSize: 15, fontWeight: 600, marginBottom: 12 }}
        placeholder="Document title" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <textarea style={{ width: "100%", minHeight: 360, padding: 14, borderRadius: 8, border: "1px solid var(--cardBorder)",
        background: "var(--inputBg)", color: "var(--text)", fontFamily: "inherit", fontSize: 14, lineHeight: 1.6, resize: "vertical", boxSizing: "border-box" }}
        placeholder="Write or paste the source content here — notes, figures, extracts. Reports can be drafted from this." value={body} onChange={(e) => setBody(e.target.value)} />
    </div>
  );
}

// ── read-only Vanta aggregation (secondary tab) ───────────────────────────────

function VantaFiles() {
  const files = useQuery(api.uploadedFiles.list);
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    let list = files ?? [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((f) => (f.fileName || "").toLowerCase().includes(q) || (f.source || "").toLowerCase().includes(q));
    }
    return list;
  }, [files, search]);
  if (!files) return <div style={{ padding: 32, color: "var(--textMuted)" }}>Loading…</div>;
  return (
    <div>
      <div style={{ marginBottom: 16, position: "relative", maxWidth: 480 }}>
        <Icon name="search" size={18} style={{ position: "absolute", left: 12, top: 10, color: "var(--textMuted)" }} />
        <input type="text" placeholder="Search files by name or source…" value={search} onChange={(e) => setSearch(e.target.value)}
          style={{ width: "100%", height: 38, paddingLeft: 36, paddingRight: 12, border: "1px solid var(--cardBorder)", borderRadius: 6,
            background: "var(--inputBg)", color: "var(--text)", fontSize: 14, fontFamily: "inherit", outline: "none", boxSizing: "border-box" }} />
      </div>
      <div style={{ ...hubCard, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Name</th><th style={th}>Source</th><th style={{ ...th, ...num }}>Size</th><th style={th}>Date</th><th style={{ ...th, width: 48 }} /></tr></thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={5} style={{ ...td, textAlign: "center", color: "var(--textMuted)", padding: 32 }}>{search ? "No files match." : "No files."}</td></tr>
            ) : filtered.map((f) => (
              <tr key={String(f.fileId)}>
                <td style={{ ...td, fontWeight: 500, maxWidth: 320 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Icon name={fileIcon(f.fileType)} size={18} style={{ color: "var(--textMuted)", flexShrink: 0 }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.fileName}</span>
                  </div>
                </td>
                <td style={{ ...td, fontSize: 13, color: "var(--textMuted)" }}>{f.source}</td>
                <td style={{ ...td, ...num, fontSize: 13, color: "var(--textMuted)" }}>{formatSize(f.fileSize) || "—"}</td>
                <td style={{ ...td, fontSize: 13, color: "var(--textMuted)", whiteSpace: "nowrap" }}>{formatDate(f.uploadedAt)}</td>
                <td style={{ ...td, textAlign: "center" }}>
                  {f.fileUrl && <a href={f.fileUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--text)" }} title="Download"><Icon name="download" size={18} /></a>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 12, fontSize: 12, color: "var(--textMuted)" }}>{filtered.length} file{filtered.length !== 1 ? "s" : ""} · aggregated from across Vanta, read-only</div>
    </div>
  );
}

// ── shell ─────────────────────────────────────────────────────────────────────

export default function FilesView({ canManage = true }) {
  const [tab, setTab] = useState("repository");
  const tabStyle = (key) => ({
    height: 36, padding: "0 16px", border: "none", borderBottom: `2px solid ${tab === key ? "var(--text)" : "transparent"}`,
    background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: tab === key ? 600 : 500,
    color: tab === key ? "var(--text)" : "var(--textMuted)",
  });
  return (
    <div style={{ padding: "0 0 32px" }}>
      <div style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--cardBorder)", marginBottom: 20 }}>
        <button type="button" style={tabStyle("repository")} onClick={() => setTab("repository")}>Repository</button>
        <button type="button" style={tabStyle("vanta")} onClick={() => setTab("vanta")}>All Vanta files</button>
      </div>
      {tab === "repository" ? <Repository canManage={canManage} /> : <VantaFiles />}
    </div>
  );
}
