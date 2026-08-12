/**
 * components/reports/RecipientPicker.jsx
 *
 * Choose who a report goes to: contacts already in Vanta, a spreadsheet of
 * them, or typed addresses.
 *
 * Imported rows become real contacts rather than a one-off recipient list.
 * A list that exists only inside one send is invisible the next quarter, so
 * the same file gets uploaded again and the same duplicates accumulate —
 * importing into the contact book means the second quarter is a search
 * instead of an upload.
 */

import React, { useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { IS, lbl, btn } from "../../styles.js";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Header names vary across every CRM export anyone actually has, so match on
 * a normalised form and accept the common aliases rather than demanding an
 * exact template. Getting this wrong means a silently empty import.
 */
const COLUMN_ALIASES = {
  email:     ["email", "emailaddress", "e-mail", "mail", "workemail", "primaryemail", "contactemail"],
  name:      ["name", "fullname", "contactname", "contact"],
  firstName: ["firstname", "first", "givenname", "forename"],
  lastName:  ["lastname", "last", "surname", "familyname"],
  title:     ["title", "jobtitle", "role", "position"],
  phone:     ["phone", "phonenumber", "mobile", "tel", "telephone"],
  orgName:   ["company", "organisation", "organization", "org", "firm", "account", "employer"],
  notes:     ["notes", "note", "comment", "comments"],
};

const normKey = (s) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");

function mapRow(raw) {
  const out = {};
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    for (const key of Object.keys(raw)) {
      if (aliases.includes(normKey(key))) {
        const val = String(raw[key] ?? "").trim();
        if (val) { out[field] = val; break; }
      }
    }
  }
  return out;
}

export default function RecipientPicker({ selected, onChange, isMobile }) {
  const [term, setTerm]       = useState("");
  const [manual, setManual]   = useState("");
  const [importing, setImporting] = useState(false);
  const [importTag, setImportTag] = useState("");
  const fileRef = useRef(null);

  const listed   = useQuery(api.contacts.list, term.trim() ? "skip" : { limit: 300 }) ?? [];
  const searched = useQuery(api.contacts.search, term.trim() ? { term: term.trim(), limit: 50 } : "skip") ?? [];
  const contacts = (term.trim() ? searched : listed).filter((c) => c.primaryEmail);

  const bulkImportMut = useMutation(api.contacts.bulkImport);

  const chosen = useMemo(() => new Set(selected.map((s) => s.toLowerCase())), [selected]);

  const toggle = (email) => {
    const e = email.toLowerCase();
    onChange(chosen.has(e) ? selected.filter((s) => s.toLowerCase() !== e) : [...selected, e]);
  };

  const addManual = () => {
    const found = manual.split(/[\n,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    const valid = found.filter((e) => EMAIL_RE.test(e));
    const bad   = found.filter((e) => !EMAIL_RE.test(e));
    if (!valid.length) { toastError("Nothing added", bad.length ? `Not a valid address: ${bad.join(", ")}` : "Enter an address."); return; }
    onChange([...new Set([...selected, ...valid])]);
    setManual("");
    if (bad.length) toastError("Some addresses skipped", bad.join(", "));
  };

  async function handleFile(file) {
    if (!file) return;
    setImporting(true);
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) throw new Error("That file has no readable sheet.");

      const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" }).map(mapRow)
        .filter((r) => r.email && EMAIL_RE.test(r.email));

      if (!rows.length) {
        throw new Error("No valid email addresses found. The file needs a column named Email (or Email Address).");
      }

      const result = await bulkImportMut({ rows, tag: importTag.trim() || undefined });
      // Select what was just imported — importing then hunting for the same
      // people in the list would make the upload pointless.
      onChange([...new Set([...selected, ...rows.map((r) => r.email.toLowerCase())])]);
      toastSuccess(
        "Contacts imported",
        `${result.created} new, ${result.updated} updated${result.skipped ? `, ${result.skipped} skipped` : ""} — all added as recipients.`,
      );
    } catch (e) {
      toastError("Import failed", friendlyError(e));
    }
    setImporting(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <div style={{ ...lbl, marginBottom: 0 }}>Recipients</div>
        <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{selected.length} selected</div>
      </div>

      {selected.length > 0 && (
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", margin: "8px 0 10px" }}>
          {selected.slice(0, 40).map((e) => (
            <span key={e} style={{
              display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5,
              background: "var(--inputBg)", borderRadius: 20, padding: "3px 6px 3px 11px",
            }}>
              {e}
              <button onClick={() => toggle(e)} aria-label={`Remove ${e}`}
                      style={{ background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", fontSize: 13, lineHeight: 1, padding: "0 2px" }}>×</button>
            </span>
          ))}
          {selected.length > 40 && (
            <span style={{ fontSize: 11.5, color: "var(--textMuted)", alignSelf: "center" }}>
              +{selected.length - 40} more
            </span>
          )}
        </div>
      )}

      <input style={{ ...IS, marginBottom: 8 }} value={term} onChange={(e) => setTerm(e.target.value)}
             placeholder="Search contacts by name…" />

      <div style={{ maxHeight: 190, overflowY: "auto", borderRadius: 8, background: "var(--inputBg)", marginBottom: 10 }}>
        {contacts.length === 0 ? (
          <div style={{ padding: "16px 12px", fontSize: 12.5, color: "var(--textMuted)", textAlign: "center" }}>
            {term.trim() ? "No contacts match." : "No contacts with an email address yet — import a list below."}
          </div>
        ) : contacts.map((c) => {
          const on = chosen.has((c.primaryEmail ?? "").toLowerCase());
          return (
            <label key={c._id}
                   style={{ display: "flex", alignItems: "center", gap: 9, padding: "7px 11px", cursor: "pointer", opacity: on ? 1 : 0.75 }}>
              <input type="checkbox" checked={on} onChange={() => toggle(c.primaryEmail)}
                     style={{ accentColor: "var(--accent)" }} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{c.name}</div>
                <div style={{ fontSize: 11.5, color: "var(--textMuted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {[c.primaryEmail, c.orgName].filter(Boolean).join(" · ")}
                </div>
              </div>
            </label>
          );
        })}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr auto", gap: 8, marginBottom: 10 }}>
        <textarea style={{ ...IS, minHeight: 54 }} value={manual} onChange={(e) => setManual(e.target.value)}
                  placeholder="Or type addresses — one per line, or comma-separated" />
        <button style={{ ...btn(false, false, true), alignSelf: "start", whiteSpace: "nowrap" }}
                disabled={!manual.trim()} onClick={addManual}>Add</button>
      </div>

      <div style={{ borderTop: "1px solid var(--cardBorder)", paddingTop: 10 }}>
        <div style={{ ...lbl, marginBottom: 4 }}>Import a contact list</div>
        <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginBottom: 8, lineHeight: 1.6 }}>
          CSV or Excel. Needs an <strong>Email</strong> column; Name, Company, Title and Phone are picked up if present.
          Imported people are added to Contacts, so next quarter this is a search rather than another upload.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 8 }}>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" disabled={importing}
                 onChange={(e) => handleFile(e.target.files?.[0])}
                 style={{ ...IS, padding: "7px 10px", fontSize: 12, cursor: importing ? "wait" : "pointer" }} />
          <input style={{ ...IS, fontSize: 12 }} value={importTag} onChange={(e) => setImportTag(e.target.value)}
                 placeholder="Tag them (optional), e.g. Fund II LPs" />
        </div>
        {importing && <div style={{ fontSize: 12, color: "var(--accent)", marginTop: 8 }}>Importing…</div>}
      </div>
    </div>
  );
}
