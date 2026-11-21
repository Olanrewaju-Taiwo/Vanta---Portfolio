/**
 * components/SharePoint.jsx — the SharePoint side of an initiative's Files
 * card (convex/sharepoint.ts).
 *
 *   SharePointPanel   the initiative's linked folder, with Create / Link /
 *                     Browse actions
 *   SharePointBrowser a folder browser: move through the library, create
 *                     folders, and either pick a folder (to link) or pick
 *                     files to bring in, linked (stay in SharePoint) or
 *                     copied into Vanta
 */

import React, { useCallback, useEffect, useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { btn } from "../styles.js";

const icon = (name, size = 17, extra = {}) => (
  <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: size, ...extra }}>{name}</span>
);

function formatSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function errorText(e, fallback) {
  const raw = String(e?.data || e?.message || fallback);
  return raw.replace(/^.*Uncaught Error:\s*/s, "").replace(/\s+at .*$/s, "") || fallback;
}

export function SharePointBrowser({ mode, canEdit, onClose, onPickFolder, onImport }) {
  const browse = useAction(api.sharepoint.browse);
  const createFolder = useAction(api.sharepoint.createFolder);
  const [trail, setTrail] = useState([{ id: undefined, name: "Library" }]);
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState({});
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const current = trail[trail.length - 1];

  const load = useCallback(async (itemId) => {
    setItems(null); setError(""); setSelected({});
    try {
      const res = await browse(itemId ? { itemId } : {});
      setItems(res.items);
    } catch (e) {
      setError(errorText(e, "Could not open SharePoint."));
      setItems([]);
    }
  }, [browse]);

  useEffect(() => { load(current.id); }, [current.id, load]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const makeFolder = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true); setError("");
    try {
      await createFolder({ name: newName.trim(), ...(current.id ? { parentId: current.id } : {}) });
      setNewName("");
      await load(current.id);
    } catch (err) {
      setError(errorText(err, "Could not create the folder."));
    }
    setBusy(false);
  };

  const chosen = Object.keys(selected).filter((id) => selected[id]);
  const run = async (fn) => { setBusy(true); setError(""); try { await fn(); } catch (e) { setError(errorText(e, "That didn't work.")); } setBusy(false); };

  return (
    <div role="dialog" aria-modal="true" aria-label="SharePoint" onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: "min(760px, 100%)", maxHeight: "86vh", display: "flex", flexDirection: "column", background: "var(--card)", borderRadius: 12, boxShadow: "0 30px 80px -20px rgba(0,0,0,0.5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid var(--cardBorder)" }}>
          {icon("cloud", 20, { color: "var(--brand)" })}
          <div style={{ fontWeight: 700, fontSize: 15, flex: 1 }}>
            {mode === "pickFolder" ? "Choose a SharePoint folder" : "Bring files in from SharePoint"}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", display: "flex" }}>
            {icon("close", 22)}
          </button>
        </div>

        <nav aria-label="Folder path" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, padding: "10px 18px", fontSize: 13 }}>
          {trail.map((crumb, i) => (
            <React.Fragment key={`${crumb.id ?? "root"}-${i}`}>
              {i > 0 && icon("chevron_right", 16, { color: "var(--textMuted)" })}
              <button type="button" disabled={i === trail.length - 1} onClick={() => setTrail(trail.slice(0, i + 1))}
                style={{ background: "none", border: "none", padding: 0, cursor: i === trail.length - 1 ? "default" : "pointer", color: i === trail.length - 1 ? "var(--text)" : "var(--brand)", fontWeight: i === trail.length - 1 ? 700 : 600, fontFamily: "inherit", fontSize: 13 }}>
                {crumb.name}
              </button>
            </React.Fragment>
          ))}
        </nav>

        {error && <div role="alert" style={{ margin: "0 18px 10px", fontSize: 12.5, color: "var(--danger)" }}>{error}</div>}

        <div style={{ flex: 1, overflowY: "auto", padding: "0 18px" }}>
          {items === null ? (
            <div style={{ padding: 20, fontSize: 13, color: "var(--textMuted)" }}>Loading…</div>
          ) : items.length === 0 && !error ? (
            <div style={{ padding: 20, fontSize: 13, color: "var(--textMuted)" }}>This folder is empty.</div>
          ) : items.map((item) => (
            <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px", borderBottom: "1px solid var(--cardBorder)" }}>
              {mode === "import" && !item.isFolder && (
                <input type="checkbox" aria-label={`Select ${item.name}`} checked={Boolean(selected[item.id])}
                  onChange={(e) => setSelected((s) => ({ ...s, [item.id]: e.target.checked }))} />
              )}
              {icon(item.isFolder ? "folder" : "draft", 19, { color: item.isFolder ? "var(--brand)" : "var(--textMuted)" })}
              {item.isFolder ? (
                <button type="button" onClick={() => setTrail([...trail, { id: item.id, name: item.name }])}
                  style={{ flex: 1, textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--text)", fontWeight: 600, fontSize: 13.5, fontFamily: "inherit" }}>
                  {item.name}
                </button>
              ) : (
                <span style={{ flex: 1, fontSize: 13.5 }}>{item.name}</span>
              )}
              <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
                {item.isFolder ? `${item.childCount ?? 0} items` : formatSize(item.size)}
              </span>
              {item.webUrl && (
                <a href={item.webUrl} target="_blank" rel="noreferrer" title="Open in SharePoint" style={{ color: "var(--textMuted)", display: "flex" }}>
                  {icon("open_in_new", 16)}
                </a>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "12px 18px", borderTop: "1px solid var(--cardBorder)" }}>
          {canEdit && (
            <form onSubmit={makeFolder} style={{ display: "flex", gap: 6, flex: "1 1 260px" }}>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New folder name" aria-label="New folder name"
                style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1px solid var(--inputBorder)", background: "var(--inputBg)", color: "var(--text)", font: "inherit", fontSize: 13 }} />
              <button type="submit" disabled={busy || !newName.trim()} style={{ ...btn(false), fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 4 }}>
                {icon("create_new_folder", 16)}Create folder
              </button>
            </form>
          )}
          {mode === "pickFolder" ? (
            <button type="button" disabled={busy || !current.id} onClick={() => run(() => onPickFolder(current))}
              style={{ ...btn(true), fontSize: 13 }} title={current.id ? "" : "Open a folder first"}>
              Use “{current.name}”
            </button>
          ) : (
            <>
              <button type="button" disabled={busy || !chosen.length} onClick={() => run(() => onImport(chosen, "link"))}
                style={{ ...btn(false), fontSize: 13 }} title="The files stay in SharePoint; Vanta keeps a record and can read them">
                Link {chosen.length || ""} to initiative
              </button>
              <button type="button" disabled={busy || !chosen.length} onClick={() => run(() => onImport(chosen, "copy"))}
                style={{ ...btn(true), fontSize: 13 }}>
                Copy {chosen.length || ""} into Vanta
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SharePointPanel({ ventureId, status, canEdit, onNotice, onError }) {
  const createInitiativeFolder = useAction(api.sharepoint.createInitiativeFolder);
  const linkFolder = useAction(api.sharepoint.linkFolder);
  const importItems = useAction(api.sharepoint.importItems);
  const unlinkFolder = useMutation(api.sharepoint.unlinkFolder);
  const [browser, setBrowser] = useState(null); // "pickFolder" | "import"
  const [busy, setBusy] = useState(false);

  if (!status?.configured) return null;
  const link = status.link;

  const wrap = async (fn, okText) => {
    setBusy(true);
    try { const r = await fn(); if (okText) onNotice?.(typeof okText === "function" ? okText(r) : okText); }
    catch (e) { onError?.(errorText(e, "SharePoint request failed.")); }
    setBusy(false);
  };

  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "10px 12px", marginBottom: 12, borderRadius: 10, background: "var(--bgSub)", border: "1px solid var(--cardBorder)", fontSize: 13 }}>
      {icon("cloud", 18, { color: "var(--brand)" })}
      {link ? (
        <>
          <span style={{ flex: "1 1 200px" }}>
            SharePoint folder: <strong>{link.folderName}</strong>
          </span>
          {link.webUrl && (
            <a href={link.webUrl} target="_blank" rel="noreferrer" style={{ ...btn(false), fontSize: 12, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
              {icon("open_in_new", 15)}Open
            </a>
          )}
          {canEdit && (
            <>
              <button type="button" disabled={busy} onClick={() => setBrowser("import")} style={{ ...btn(false), fontSize: 12 }}>Bring in files</button>
              <button type="button" disabled={busy} onClick={() => setBrowser("pickFolder")} style={{ ...btn(false), fontSize: 12 }}>Change folder</button>
              <button type="button" disabled={busy} onClick={() => wrap(() => unlinkFolder({ ventureId }), "SharePoint folder unlinked. Files already brought in stay.")}
                style={{ ...btn(false), fontSize: 12 }}>Unlink</button>
            </>
          )}
        </>
      ) : (
        <>
          <span style={{ flex: "1 1 200px", color: "var(--textMuted)" }}>No SharePoint folder linked to this initiative yet.</span>
          {canEdit && (
            <>
              <button type="button" disabled={busy} onClick={() => wrap(() => createInitiativeFolder({ ventureId }), (r) => `Created and linked SharePoint folder “${r.folderName}”.`)}
                style={{ ...btn(true), fontSize: 12 }}>Create SharePoint folder</button>
              <button type="button" disabled={busy} onClick={() => setBrowser("pickFolder")} style={{ ...btn(false), fontSize: 12 }}>Link existing folder</button>
            </>
          )}
        </>
      )}

      {browser && (
        <SharePointBrowser
          mode={browser}
          canEdit={canEdit}
          onClose={() => setBrowser(null)}
          onPickFolder={async (folder) => {
            await linkFolder({ ventureId, folderId: folder.id });
            onNotice?.(`Linked SharePoint folder “${folder.name}”.`);
            setBrowser(null);
          }}
          onImport={async (itemIds, mode) => {
            const r = await importItems({ ventureId, itemIds, mode });
            onNotice?.(`${mode === "link" ? "Linked" : "Copied"} ${r.imported} file${r.imported === 1 ? "" : "s"}${r.skipped.length ? ` (skipped: ${r.skipped.join(", ")})` : ""}. Press Extract to make them searchable.`);
            setBrowser(null);
          }}
        />
      )}
    </div>
  );
}
