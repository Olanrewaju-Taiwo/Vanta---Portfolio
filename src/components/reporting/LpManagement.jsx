/**
 * components/reporting/LpManagement.jsx — /lp-profiles.
 *
 * Every investor, what they receive and when. Edit preferences opens the
 * profile editor in place. New investors are added in Relationships.
 */
import React, { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { LP_SECTION_LABELS } from "../../../convex/lpReportsLib.ts";
import { ProfileEditor } from "../LPProfilesView.jsx";
import { Button, Chip, Empty, Icon, Kpi, Tag, hubCard, th, td } from "./ui.jsx";

const field = { height: 36, padding: "0 12px 0 36px", borderRadius: 6, border: "1px solid var(--cardBorder)", background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5, width: "100%", boxSizing: "border-box" };

export default function LpManagement({ canManage = false }) {
  const navigate = useNavigate();
  const entries = useQuery(api.lpProfiles.listProfiles, {});
  const ventures = useQuery(api.lpProfiles.ventureOptions, {});
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [open, setOpen] = useState(null);

  const list = entries ?? [];
  const types = useMemo(() => {
    const m = new Map();
    for (const e of list) { const t = e.type || "Other"; m.set(t, (m.get(t) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [list]);
  const active = list.filter((e) => e.profile && e.profile.active !== false);
  const recipients = active.reduce((n, e) => n + (e.profile.recipients?.length ?? 0), 0);
  const days = active.map((e) => e.profile.sendDay).filter(Boolean).sort((a, b) => a - b);
  const shown = list.filter((e) => (type === "all" || (e.type || "Other") === type)
    && (!q.trim() || `${e.name} ${e.contactPerson ?? ""} ${e.email ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));

  if (entries === undefined) return <div style={{ ...hubCard, padding: 40, textAlign: "center", color: "var(--textMuted)" }}>Loading…</div>;

  return (
    <div style={{ display: "grid", gap: 16 }} data-testid="lp-management">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
        <Kpi label="Investors" value={list.length} icon="groups" sub={`${types.length} type${types.length === 1 ? "" : "s"}`} />
        <Kpi label="Receiving LP reports" value={active.length} icon="forward_to_inbox" sub={`${recipients} recipient${recipients === 1 ? "" : "s"}`} />
        <Kpi label="Without a profile" value={list.length - list.filter((e) => e.profile).length} icon="person_off" sub="Set up to include them" />
        <Kpi label="Send days" value={days.length ? [...new Set(days)].slice(0, 3).join(", ") : "—"} icon="event" sub="Day of month" />
      </div>

      <div style={{ ...hubCard, padding: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 260px", maxWidth: 420 }}>
          <Icon name="search" style={{ position: "absolute", left: 10, top: 9, color: "var(--textMuted)" }} />
          <input style={field} placeholder="Search name, contact or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search LPs" />
        </div>
        <span style={{ flex: 1 }} />
        <Chip active={type === "all"} onClick={() => setType("all")} count={list.length}>All</Chip>
        {types.map(([t, n]) => <Chip key={t} active={type === t} onClick={() => setType(t)} count={n}>{t}</Chip>)}
        <Button kind="primary" icon="add" onClick={() => navigate("/investors")}>Add LP</Button>
      </div>

      {shown.length === 0 ? (
        <Empty icon="groups" text={list.length ? "No LPs match" : "No investors yet"} />
      ) : (
        <div style={{ ...hubCard, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                <th style={th}>LP & contact</th><th style={th}>Type</th><th style={th}>Companies</th><th style={th}>Sections</th><th style={th}>Cadence</th><th style={{ ...th, textAlign: "right" }} />
              </tr></thead>
              <tbody>
                {shown.map((e) => {
                  const p = e.profile;
                  const isOpen = open === e.investorId;
                  return (
                    <React.Fragment key={e.investorId}>
                      <tr style={{ background: isOpen ? "var(--inputBg)" : undefined }}>
                        <td style={td}>
                          <div style={{ fontWeight: 600 }}>{e.name}</div>
                          <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{[e.contactPerson, e.email].filter(Boolean).join(" · ") || "—"}</div>
                        </td>
                        <td style={td}>{e.type ? <Tag>{e.type}</Tag> : <span style={{ color: "var(--textDim)" }}>—</span>}</td>
                        <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{p ? p.ventureIds.length : "—"}</td>
                        <td style={td}>
                          {p ? <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{p.sections.map((s) => <Tag key={s}>{LP_SECTION_LABELS[s] ?? s}</Tag>)}</div>
                            : <span style={{ fontSize: 12.5, color: "var(--textMuted)" }}>No profile</span>}
                        </td>
                        <td style={{ ...td, whiteSpace: "nowrap" }}>
                          {p ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                              <span style={{ width: 6, height: 6, borderRadius: 99, background: p.active === false ? "var(--textDim)" : "var(--success)" }} />
                              {p.active === false ? "Paused" : p.sendDay ? `Monthly · day ${p.sendDay}` : "Monthly"}
                            </span>
                          ) : "—"}
                        </td>
                        <td style={{ ...td, textAlign: "right" }}>
                          <Button kind="ghost" icon="tune" onClick={() => setOpen(isOpen ? null : e.investorId)} aria-expanded={isOpen}>
                            {p ? "Edit preferences" : "Set up"}
                          </Button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr><td colSpan={6} style={{ ...td, background: "var(--inputBg)", padding: 16 }}>
                          <ProfileEditor key={e.investorId} entry={e} ventures={ventures} canManage={canManage} onDone={() => setOpen(null)} />
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
