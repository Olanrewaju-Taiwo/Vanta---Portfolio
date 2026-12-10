/**
 * FilesView.jsx — the file repository, as a data-room workspace.
 *
 * Left rail: data rooms (top-level folders) and the Home / Recent / All files /
 * Starred views. Main area: a breadcrumbed table of the current folder's
 * sub-folders and items. Items are uploaded files, in-app documents or links —
 * the curated source material reports are composed from.
 */
import React, { useState, useMemo, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";
import { Icon } from "./reporting/ui.jsx";

// ── palette & style ────────────────────────────────────────────────────────────

const ROOM_COLORS = ["#8b5cf6", "#ec4899", "#f59e0b", "#3b82f6", "#10b981", "#ef4444", "#06b6d4", "#a855f7"];
const card = { background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 10 };
const btn = (variant = "ghost") => ({
  display: "inline-flex", alignItems: "center", gap: 6, height: 38, padding: "0 14px",
  borderRadius: 8, fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
  border: variant === "primary" ? "none" : "1px solid var(--cardBorder)",
  background: variant === "primary" ? "linear-gradient(135deg,#8b5cf6,#d946ef)" : "var(--card)",
  color: variant === "primary" ? "#fff" : "var(--text)",
});
const field = {
  height: 40, padding: "0 12px", borderRadius: 8, border: "1px solid var(--cardBorder)",
  background: "var(--inputBg)", color: "var(--text)", fontFamily: "inherit", fontSize: 14, outline: "none", boxSizing: "border-box",
};
const colH = { textAlign: "left", padding: "10px 12px", fontSize: 12, fontWeight: 600, color: "var(--textMuted)", textTransform: "none", borderBottom: "1px solid var(--cardBorder)" };
const colC = { padding: "12px", fontSize: 13.5, color: "var(--text)", borderBottom: "1px solid var(--cardBorder)", verticalAlign: "middle" };

function formatDate(ts) {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}
function fileIcon(mimeType) {
  if (!mimeType) return "insert_drive_file";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.includes("pdf")) return "picture_as_pdf";
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel") || mimeType.includes("csv")) return "table_chart";
  if (mimeType.includes("presentation") || mimeType.includes("powerpoint")) return "slideshow";
  if (mimeType.includes("document") || mimeType.includes("word")) return "description";
  return "insert_drive_file";
}
function typeLabel(item) {
  if (item.kind === "link") return "Link";
  if (item.kind === "document") return "Document";
  const m = item.fileType || "";
  if (m.includes("pdf")) return "PDF";
  if (m.includes("spreadsheet") || m.includes("excel") || m.includes("csv")) return "Sheet";
  if (m.includes("presentation") || m.includes("powerpoint")) return "Slides";
  if (m.includes("word") || m.includes("document")) return "Doc";
  if (m.startsWith("image/")) return "Image";
  return "File";
}

// ── component ──────────────────────────────────────────────────────────────────

export default function FilesView({ canManage = true }) {
  const folders = useQuery(api.fileRepo.folders);
  const allItems = useQuery(api.fileRepo.allItems);

  const createFolder = useMutation(api.fileRepo.createFolder);
  const renameFolder = useMutation(api.fileRepo.renameFolder);
  const deleteFolder = useMutation(api.fileRepo.deleteFolder);
  const toggleFolderStar = useMutation(api.fileRepo.toggleFolderStar);
  const toggleItemStar = useMutation(api.fileRepo.toggleItemStar);

  const [view, setView] = useState("home");        // home | recent | all | starred | folder
  const [folderId, setFolderId] = useState(null);
  const [expanded, setExpanded] = useState(new Set());
  const [search, setSearch] = useState("");
  const [sortDesc, setSortDesc] = useState(true);

  const foldersList = folders ?? [];
  const childFolders = (pid) => foldersList.filter((f) => String(f.parentId ?? "root") === String(pid ?? "root"))
    .sort((a, b) => a.name.localeCompare(b.name));
  const childCount = (id) => childFolders(id).length + (foldersList.find((f) => f._id === id)?.itemCount ?? 0);
  const current = folderId ? foldersList.find((f) => f._id === folderId) : null;

  const openFolder = (id) => { setFolderId(id); setView("folder"); };
  const breadcrumb = useMemo(() => {
    const chain = []; let cur = current; let g = 0;
    while (cur && g++ < 20) { chain.unshift(cur); cur = cur.parentId ? foldersList.find((f) => f._id === cur.parentId) : null; }
    return chain;
  }, [current, foldersList]);

  const toggleExpand = (id) => setExpanded((p) => {
    const n = new Set(p); n.has(String(id)) ? n.delete(String(id)) : n.add(String(id)); return n;
  });

  // ── rows for the current view ────────────────────────────────────────────────
  const folderItems = useQuery(api.fileRepo.items, view === "folder" && folderId ? { folderId } : "skip");

  const rows = useMemo(() => {
    let fRows = [], iRows = [];
    if (view === "home") fRows = childFolders(null);
    else if (view === "folder") { fRows = childFolders(folderId); iRows = folderItems ?? []; }
    else if (view === "all") iRows = allItems ?? [];
    else if (view === "recent") iRows = (allItems ?? []).slice(0, 50);
    else if (view === "starred") { fRows = foldersList.filter((f) => f.starred); iRows = (allItems ?? []).filter((i) => i.starred); }
    if (search) {
      const q = search.toLowerCase();
      fRows = fRows.filter((f) => f.name.toLowerCase().includes(q));
      iRows = iRows.filter((i) => i.name.toLowerCase().includes(q) || (i.path || "").toLowerCase().includes(q));
    }
    const dir = sortDesc ? -1 : 1;
    fRows = [...fRows].sort((a, b) => dir * ((b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt)));
    return { fRows, iRows };
  }, [view, folderId, folderItems, allItems, foldersList, search, sortDesc]);

  const starFolder = (id) => toggleFolderStar({ id }).catch((e) => toastError("Could not star", friendlyError(e)));
  const starItem = (id) => toggleItemStar({ id }).catch((e) => toastError("Could not star", friendlyError(e)));

  const newRoom = async () => {
    const name = window.prompt("New data room name");
    if (!name || !name.trim()) return;
    const color = ROOM_COLORS[foldersList.filter((f) => !f.parentId).length % ROOM_COLORS.length];
    try { const id = await createFolder({ name: name.trim(), color }); openFolder(id); setExpanded((p) => new Set(p).add(String(id))); toastSuccess("Data room created"); }
    catch (e) { toastError("Could not create", friendlyError(e)); }
  };
  const newFolder = async () => {
    const name = window.prompt(current ? `New folder in "${current.name}"` : "New folder name");
    if (!name || !name.trim()) return;
    try { const id = await createFolder({ name: name.trim(), parentId: folderId ?? undefined }); if (folderId) setExpanded((p) => new Set(p).add(String(folderId))); openFolder(id); toastSuccess("Folder created"); }
    catch (e) { toastError("Could not create", friendlyError(e)); }
  };
  const doDeleteFolder = async (f) => {
    if (await confirmDialog({ title: "Delete folder", message: `Delete "${f.name}" and everything inside it? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" })) {
      try { await deleteFolder({ id: f._id }); if (folderId === f._id) { setFolderId(null); setView("home"); } toastSuccess("Deleted"); }
      catch (e) { toastError("Could not delete", friendlyError(e)); }
    }
  };
  const doRenameFolder = async (f) => {
    const name = window.prompt("Rename folder", f.name);
    if (name && name.trim() && name.trim() !== f.name) {
      try { await renameFolder({ id: f._id, name: name.trim() }); toastSuccess("Renamed"); }
      catch (e) { toastError("Could not rename", friendlyError(e)); }
    }
  };

  const navItem = (key, icon, label) => (
    <button type="button" onClick={() => { setView(key); setFolderId(null); }}
      style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "10px 14px", borderRadius: 8, border: "none",
        background: view === key ? "var(--inputBg)" : "transparent", cursor: "pointer", fontFamily: "inherit",
        fontSize: 14, fontWeight: view === key ? 700 : 500, color: view === key ? "var(--text)" : "var(--textMuted)" }}>
      <Icon name={icon} size={20} /> {label}
    </button>
  );

  const FolderTree = ({ f, depth }) => {
    const kids = childFolders(f._id);
    const open = expanded.has(String(f._id));
    return (
      <>
        <div onClick={() => openFolder(f._id)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 8px", paddingLeft: 10 + depth * 14, cursor: "pointer",
          borderRadius: 6, background: folderId === f._id ? "var(--inputBg)" : "transparent", fontSize: 13.5, color: "var(--text)", fontWeight: folderId === f._id ? 600 : 400 }}>
          <span onClick={(e) => { e.stopPropagation(); if (kids.length) toggleExpand(f._id); }} style={{ width: 16, display: "inline-flex", justifyContent: "center", color: "var(--textMuted)" }}>
            {kids.length > 0 && <Icon name={open ? "expand_more" : "chevron_right"} size={16} />}
          </span>
          <Icon name={open && kids.length ? "folder_open" : "folder"} size={17} style={{ color: f.color || "var(--textMuted)" }} fill />
          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
        </div>
        {open && kids.map((k) => <FolderTree key={k._id} f={k} depth={depth + 1} />)}
      </>
    );
  };

  if (folders === undefined) return <div style={{ padding: 40, color: "var(--textMuted)" }}>Loading…</div>;
  const roots = childFolders(null);
  const starredNav = foldersList.filter((f) => f.starred);

  return (
    <div style={{ display: "flex", gap: 0, height: "calc(100vh - 140px)", minHeight: 520 }}>
      {/* ── left rail ─────────────────────────────────────────── */}
      <aside style={{ width: 256, flexShrink: 0, display: "flex", flexDirection: "column", gap: 14, paddingRight: 18, borderRight: "1px solid var(--cardBorder)", overflow: "auto" }}>
        {canManage && (
          <button type="button" onClick={newRoom} style={{ ...btn("primary"), height: 44, justifyContent: "center", fontSize: 14 }}>
            <Icon name="add" size={20} /> New Data Room
          </button>
        )}
        <div style={{ display: "grid", gap: 2 }}>
          {navItem("home", "home", "Home")}
          {navItem("recent", "history", "Recent")}
          {navItem("all", "description", "All files")}
        </div>

        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 14px", fontSize: 12, fontWeight: 700, color: "var(--textMuted)" }}>
            <Icon name="star" size={15} style={{ color: "#f59e0b" }} fill /> STARRED
          </div>
          {starredNav.length === 0
            ? <div style={{ padding: "2px 14px 6px", fontSize: 12.5, color: "var(--textDim)", fontStyle: "italic" }}>No starred items yet</div>
            : starredNav.map((f) => (
              <div key={f._id} onClick={() => openFolder(f._id)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 14px", cursor: "pointer", fontSize: 13.5, color: "var(--text)" }}>
                <Icon name="folder" size={16} style={{ color: f.color || "var(--textMuted)" }} fill /> {f.name}
              </div>
            ))}
        </div>

        <div style={{ flex: 1 }}>
          <div style={{ padding: "4px 14px", fontSize: 12, fontWeight: 700, color: "var(--textMuted)" }}>DATA ROOMS</div>
          {roots.length === 0
            ? <div style={{ padding: "2px 14px", fontSize: 12.5, color: "var(--textDim)" }}>None yet</div>
            : roots.map((f) => <FolderTree key={f._id} f={f} depth={0} />)}
        </div>
      </aside>

      {/* ── main ──────────────────────────────────────────────── */}
      <section style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", paddingLeft: 18 }}>
        {/* header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
            <button type="button" onClick={() => { setView("home"); setFolderId(null); }} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", display: "inline-flex" }}><Icon name="home" size={22} /></button>
            {view === "folder" ? breadcrumb.map((f, i) => (
              <React.Fragment key={f._id}>
                <Icon name="chevron_right" size={16} style={{ color: "var(--textMuted)" }} />
                <button type="button" onClick={() => openFolder(f._id)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, fontWeight: 700,
                  color: i === breadcrumb.length - 1 ? "var(--text)" : "var(--textMuted)", fontFamily: "inherit", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</button>
              </React.Fragment>
            )) : <span style={{ fontSize: 22, fontWeight: 700, color: "var(--text)", textTransform: "capitalize" }}>{view === "all" ? "All files" : view}</span>}
          </div>
          {canManage && (
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" style={btn("ghost")} onClick={newFolder}><Icon name="create_new_folder" size={18} /> New folder</button>
              <UploadButton folderId={folderId} onNeedFolder={() => toastError("Open a folder first", "Choose or create a folder to upload into.")} />
            </div>
          )}
        </div>

        {/* search + filters */}
        <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <Icon name="search" size={18} style={{ position: "absolute", left: 12, top: 11, color: "var(--textMuted)" }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" style={{ ...field, width: "100%", paddingLeft: 38 }} />
          </div>
          <button type="button" onClick={() => setSortDesc((v) => !v)} style={{ ...btn("ghost"), height: 40 }}>
            <Icon name="swap_vert" size={18} /> Modified {sortDesc ? "↓" : "↑"}
          </button>
        </div>

        {/* table */}
        <div style={{ ...card, overflow: "auto", flex: 1 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...colH, paddingLeft: 16 }}>Name</th>
                <th style={colH}>Type</th>
                <th style={{ ...colH, width: 70, textAlign: "right" }}>Items</th>
                <th style={{ ...colH, width: 70, textAlign: "right" }}>Views</th>
                <th style={{ ...colH, width: 120 }}>Modified</th>
                <th style={{ ...colH, width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {rows.fRows.length === 0 && rows.iRows.length === 0 && (
                <tr><td colSpan={6} style={{ ...colC, textAlign: "center", color: "var(--textMuted)", padding: 48, borderBottom: "none" }}>
                  {search ? "Nothing matches your search." : view === "home" ? (canManage ? "No data rooms yet — create one to start." : "No data rooms.") : "Empty."}
                </td></tr>
              )}
              {rows.fRows.map((f) => (
                <FolderRow key={f._id} f={f} count={childCount(f._id)} canManage={canManage}
                  onOpen={() => openFolder(f._id)} onStar={() => starFolder(f._id)} onRename={() => doRenameFolder(f)} onDelete={() => doDeleteFolder(f)} />
              ))}
              {rows.iRows.map((it) => (
                <ItemRow key={it._id} it={it} canManage={canManage} showPath={view !== "folder"} onStar={() => starItem(it._id)} />
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: 10, fontSize: 12, color: "var(--textMuted)" }}>
          {rows.fRows.length} folder{rows.fRows.length !== 1 ? "s" : ""} · {rows.iRows.length} item{rows.iRows.length !== 1 ? "s" : ""}
        </div>

        {view === "folder" && folderId && canManage && <FolderActions folderId={folderId} />}
      </section>
    </div>
  );
}

// ── rows ───────────────────────────────────────────────────────────────────────

function Row({ children }) {
  return <tr onMouseEnter={(e) => { e.currentTarget.style.background = "var(--inputBg)"; }} onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>{children}</tr>;
}

function FolderRow({ f, count, canManage, onOpen, onStar, onRename, onDelete }) {
  const [menu, setMenu] = useState(false);
  return (
    <Row>
      <td style={{ ...colC, paddingLeft: 16, cursor: "pointer" }} onClick={onOpen}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Icon name="folder" size={22} style={{ color: f.color || "#8b5cf6" }} fill />
          <span style={{ fontWeight: 600 }}>{f.name}</span>
        </div>
      </td>
      <td style={colC}>Folder</td>
      <td style={{ ...colC, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{count || "—"}</td>
      <td style={{ ...colC, textAlign: "right", color: "var(--textMuted)" }}>—</td>
      <td style={{ ...colC, color: "var(--textMuted)" }}>{formatDate(f.updatedAt ?? f.createdAt)}</td>
      <td style={{ ...colC, textAlign: "center", position: "relative" }}>
        <span style={{ display: "inline-flex", gap: 2 }}>
          <IconBtn name="star" fill={!!f.starred} color={f.starred ? "#f59e0b" : "var(--textMuted)"} title="Star" onClick={onStar} disabled={!canManage} />
          {canManage && <IconBtn name="more_vert" color="var(--textMuted)" title="More" onClick={() => setMenu((v) => !v)} />}
        </span>
        {menu && (
          <div onMouseLeave={() => setMenu(false)} style={{ position: "absolute", right: 8, top: 36, zIndex: 20, ...cardMenu }}>
            <MenuItem icon="drive_file_rename_outline" label="Rename" onClick={() => { setMenu(false); onRename(); }} />
            <MenuItem icon="delete" label="Delete" danger onClick={() => { setMenu(false); onDelete(); }} />
          </div>
        )}
      </td>
    </Row>
  );
}

function ItemRow({ it, canManage, showPath, onStar }) {
  const href = it.kind === "link" ? it.url : it.fileUrl;
  return (
    <Row>
      <td style={{ ...colC, paddingLeft: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Icon name={it.kind === "file" ? fileIcon(it.fileType) : it.kind === "link" ? "link" : "description"} size={20} style={{ color: "var(--textMuted)" }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.name}</div>
            {showPath && it.path && <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{it.path}</div>}
          </div>
        </div>
      </td>
      <td style={colC}>{typeLabel(it)}</td>
      <td style={{ ...colC, textAlign: "right", color: "var(--textMuted)" }}>—</td>
      <td style={{ ...colC, textAlign: "right", color: "var(--textMuted)" }}>{it.kind === "link" ? "—" : 0}</td>
      <td style={{ ...colC, color: "var(--textMuted)" }}>{formatDate(it.updatedAt ?? it.createdAt)}</td>
      <td style={{ ...colC, textAlign: "center" }}>
        <span style={{ display: "inline-flex", gap: 2 }}>
          <IconBtn name="star" fill={!!it.starred} color={it.starred ? "#f59e0b" : "var(--textMuted)"} title="Star" onClick={onStar} disabled={!canManage} />
          {href && <a href={href} target="_blank" rel="noopener noreferrer" title="Open" style={{ color: "var(--textMuted)", display: "inline-flex", padding: 4 }}><Icon name="open_in_new" size={18} /></a>}
        </span>
      </td>
    </Row>
  );
}

const cardMenu = { background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,.3)", padding: 4, minWidth: 150 };
function MenuItem({ icon, label, danger, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", border: "none", background: "none",
      cursor: "pointer", fontFamily: "inherit", fontSize: 13, color: danger ? "var(--danger,#ef4444)" : "var(--text)", borderRadius: 6, textAlign: "left" }}>
      <Icon name={icon} size={17} /> {label}
    </button>
  );
}
function IconBtn({ name, color, title, onClick, fill, disabled }) {
  return (
    <button type="button" title={title} disabled={disabled} onClick={onClick}
      style={{ background: "none", border: "none", cursor: disabled ? "default" : "pointer", color, padding: 4, display: "inline-flex", opacity: disabled ? 0.4 : 1 }}>
      <Icon name={name} size={18} fill={fill} />
    </button>
  );
}

// ── upload + in-folder add actions ─────────────────────────────────────────────

function UploadButton({ folderId, onNeedFolder }) {
  const uploadUrl = useMutation(api.fileRepo.generateUploadUrl);
  const addFile = useMutation(api.fileRepo.addFile);
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const onPick = async (files) => {
    if (!folderId) { onNeedFolder(); return; }
    setBusy(true);
    try {
      for (const file of files) {
        const url = await uploadUrl();
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
        const { storageId } = await res.json();
        await addFile({ folderId, fileId: storageId, name: file.name, fileType: file.type, fileSize: file.size });
      }
      toastSuccess(files.length > 1 ? `${files.length} files uploaded` : "File uploaded");
    } catch (e) { toastError("Upload failed", friendlyError(e)); }
    finally { setBusy(false); }
  };
  return (
    <>
      <input ref={ref} type="file" multiple style={{ display: "none" }} onChange={(e) => { if (e.target.files.length) onPick([...e.target.files]); e.target.value = ""; }} />
      <button type="button" style={btn("primary")} disabled={busy} onClick={() => (folderId ? ref.current?.click() : onNeedFolder())}>
        <Icon name="upload" size={18} /> {busy ? "Uploading…" : "Upload"}
      </button>
    </>
  );
}

function FolderActions({ folderId }) {
  const addDocument = useMutation(api.fileRepo.addDocument);
  const addLink = useMutation(api.fileRepo.addLink);
  const [mode, setMode] = useState(null); // "doc" | "link"
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");

  const saveDoc = async () => {
    if (!name.trim()) { toastError("Title required"); return; }
    try { await addDocument({ folderId, name, body }); setMode(null); setName(""); setBody(""); toastSuccess("Document added"); }
    catch (e) { toastError("Could not save", friendlyError(e)); }
  };
  const saveLink = async () => {
    try { await addLink({ folderId, name: name.trim() || url.trim(), url: url.trim() }); setMode(null); setName(""); setUrl(""); toastSuccess("Link added"); }
    catch (e) { toastError("Could not add link", friendlyError(e)); }
  };

  return (
    <div style={{ marginTop: 14 }}>
      {!mode && (
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" style={btn("ghost")} onClick={() => setMode("doc")}><Icon name="note_add" size={18} /> New document</button>
          <button type="button" style={btn("ghost")} onClick={() => setMode("link")}><Icon name="add_link" size={18} /> Add link</button>
        </div>
      )}
      {mode === "doc" && (
        <div style={{ ...card, padding: 16, marginTop: 4 }}>
          <input autoFocus style={{ ...field, width: "100%", fontWeight: 600, marginBottom: 10 }} placeholder="Document title" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea style={{ width: "100%", minHeight: 160, padding: 12, borderRadius: 8, border: "1px solid var(--cardBorder)", background: "var(--inputBg)", color: "var(--text)",
            fontFamily: "inherit", fontSize: 14, lineHeight: 1.6, resize: "vertical", boxSizing: "border-box" }} placeholder="Write or paste source content…" value={body} onChange={(e) => setBody(e.target.value)} />
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" style={btn("primary")} onClick={saveDoc}><Icon name="save" size={16} /> Save</button>
            <button type="button" style={btn("ghost")} onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      )}
      {mode === "link" && (
        <div style={{ ...card, padding: 14, marginTop: 4, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input style={{ ...field, flex: "1 1 180px" }} placeholder="Label (optional)" value={name} onChange={(e) => setName(e.target.value)} />
          <input autoFocus style={{ ...field, flex: "2 1 280px" }} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") saveLink(); }} />
          <button type="button" style={btn("primary")} disabled={!url.trim()} onClick={saveLink}>Add</button>
          <button type="button" style={btn("ghost")} onClick={() => setMode(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
