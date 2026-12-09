/**
 * components/DataCollectionView.jsx — structured data collection hub.
 *
 * Metric definitions, document ingestion with AI parsing and human QA,
 * manual data entry, and collected metrics view. The AI parses uploaded
 * documents; a human approves or rejects before the numbers count.
 */

import React, { useState, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { roleHasPermission } from "../../convex/permissionCatalog";
import { btn, card, cardSm, IS, lbl, statCard } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";

const TABS = [
  { id: "overview",    label: "Overview",    icon: "dashboard" },
  { id: "definitions", label: "Metrics",     icon: "tune" },
  { id: "ingests",     label: "Ingests",     icon: "upload_file" },
  { id: "collected",   label: "Data",        icon: "table_chart" },
  { id: "manual",      label: "Manual Entry", icon: "edit_note" },
];

const FREQ_OPTIONS = ["monthly", "quarterly", "annual", "ad_hoc"];
const CATEGORIES = ["Financial", "Growth", "Unit Economics", "Engagement", "Operational", "Custom"];

const statusColor = (s) => ({
  pending: "#f59e0b", parsing: "#6366f1", review: "#3b82f6", approved: "#10b981", rejected: "#ef4444",
}[s] ?? "var(--textMuted)");

function timeAgo(ts) {
  if (!ts) return "";
  const d = Date.now() - ts;
  if (d < 60_000) return "just now";
  if (d < 3_600_000) return Math.floor(d / 60_000) + "m ago";
  if (d < 86_400_000) return Math.floor(d / 3_600_000) + "h ago";
  return Math.floor(d / 86_400_000) + "d ago";
}

export default function DataCollectionView({ portfolio = [], isMobile = false }) {
  const [tab, setTab] = useState("overview");
  const [ventureFilter, setVentureFilter] = useState("");
  const [period, setPeriod] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");

  const me = useQuery(api.userRoles.getCurrentRole);
  const canManage = roleHasPermission(me?.role, me?.permissions, "datacollect.manage", me?.isAssessor);

  const definitions = useQuery(api.dataCollection.listDefinitions, {});
  const ingests = useQuery(api.dataCollection.listIngests, ventureFilter ? { ventureId: ventureFilter } : {});
  const collected = useQuery(api.dataCollection.listCollectedMetrics,
    ventureFilter ? { ventureId: ventureFilter, ...(period ? { period } : {}) } : "skip");

  const createDef = useMutation(api.dataCollection.createDefinition);
  const approveIngest = useMutation(api.dataCollection.approveIngest);
  const rejectIngest = useMutation(api.dataCollection.rejectIngest);
  const seedStandardMetrics = useMutation(api.dataCollection.seedStandardMetrics);
  const createIngest = useMutation(api.dataCollection.createIngest);

  // Stats
  const defCount = definitions?.length ?? 0;
  const standardCount = definitions?.filter((d) => d.isStandard).length ?? 0;
  const totalIngests = ingests?.length ?? 0;
  const pendingReview = ingests?.filter((i) => i.status === "review").length ?? 0;
  const approvedIngests = ingests?.filter((i) => i.status === "approved").length ?? 0;
  const totalCollected = collected?.length ?? 0;
  const verifiedCount = collected?.filter((m) => m.humanVerified).length ?? 0;

  const pad = isMobile ? 12 : 24;

  return (
    <div style={{ padding: pad, maxWidth: 1200 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 28, color: "var(--brand)" }}>database</span>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--text)" }}>Data Collection</h2>
            <p style={{ margin: 0, fontSize: 12, color: "var(--textMuted)" }}>Structured metric ingestion with AI parsing and human QA</p>
          </div>
        </div>
      </div>

      {/* Tab strip */}
      <div style={{ display: "flex", gap: 2, marginBottom: 20, overflowX: "auto", borderBottom: "1px solid var(--cardBorder)" }}>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            ...btn(false, false, true), background: "transparent", border: "none",
            borderBottom: tab === t.id ? "2px solid var(--brand)" : "2px solid transparent",
            color: tab === t.id ? "var(--brand)" : "var(--textMuted)",
            fontWeight: tab === t.id ? 600 : 400, padding: "8px 16px", borderRadius: 0,
            fontSize: 13, whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 6,
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{t.icon}</span>
            {!isMobile && t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === "overview" && (
        <OverviewTab defCount={defCount} standardCount={standardCount} totalIngests={totalIngests}
          pendingReview={pendingReview} approvedIngests={approvedIngests}
          canManage={canManage} busy={busy} setBusy={setBusy}
          seedStandardMetrics={seedStandardMetrics} setTab={setTab} />
      )}

      {/* Definitions */}
      {tab === "definitions" && (
        <DefinitionsTab definitions={definitions} canManage={canManage} busy={busy} setBusy={setBusy}
          createDef={createDef} seedStandardMetrics={seedStandardMetrics} />
      )}

      {/* Ingests */}
      {tab === "ingests" && (
        <IngestsTab ingests={ingests} portfolio={portfolio} ventureFilter={ventureFilter} setVentureFilter={setVentureFilter}
          statusFilter={statusFilter} setStatusFilter={setStatusFilter}
          canManage={canManage} busy={busy} setBusy={setBusy}
          approveIngest={approveIngest} rejectIngest={rejectIngest}
          createIngest={createIngest} />
      )}

      {/* Collected data */}
      {tab === "collected" && (
        <CollectedTab collected={collected} portfolio={portfolio}
          ventureFilter={ventureFilter} setVentureFilter={setVentureFilter}
          period={period} setPeriod={setPeriod}
          totalCollected={totalCollected} verifiedCount={verifiedCount} />
      )}

      {/* Manual entry */}
      {tab === "manual" && (
        <ManualEntryTab portfolio={portfolio} definitions={definitions}
          canManage={canManage} busy={busy} setBusy={setBusy}
          createIngest={createIngest} />
      )}
    </div>
  );
}

/* ── Overview ────────────────────────────────────────────────────────────── */

function OverviewTab({ defCount, standardCount, totalIngests, pendingReview, approvedIngests, canManage, busy, setBusy, seedStandardMetrics, setTab }) {
  const [seeding, setSeeding] = useState(false);
  const handleSeed = async () => {
    setSeeding(true);
    try {
      const r = await guard(seedStandardMetrics({}));
      toastSuccess(`Seeded ${r.seeded} standard metrics`);
    } finally { setSeeding(false); }
  };

  const stats = [
    { label: "Metric Definitions", value: defCount, icon: "tune", color: "var(--brand)" },
    { label: "Standard Metrics", value: standardCount, icon: "verified", color: "#10b981" },
    { label: "Total Ingests", value: totalIngests, icon: "upload_file", color: "#3b82f6" },
    { label: "Pending Review", value: pendingReview, icon: "pending", color: "#f59e0b" },
    { label: "Approved", value: approvedIngests, icon: "check_circle", color: "#10b981" },
  ];

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 24 }}>
        {stats.map((s) => (
          <div key={s.label} style={statCard()}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 20, color: s.color }}>{s.icon}</span>
              <span style={{ fontSize: 11, color: "var(--textMuted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>{s.label}</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: "var(--text)" }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <div style={{ ...card, marginBottom: 24 }}>
        <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>Quick Actions</h3>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {canManage && defCount < 10 && (
            <button onClick={handleSeed} disabled={seeding} style={{ ...btn(), background: "#6366f1", color: "#fff", padding: "10px 16px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>playlist_add</span>
              {seeding ? "Seeding..." : "Seed Standard Metrics"}
            </button>
          )}
          <button onClick={() => setTab("definitions")} style={{ ...btn(false, false, true), padding: "10px 16px" }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>tune</span>
            Manage Definitions
          </button>
          <button onClick={() => setTab("ingests")} style={{ ...btn(false, false, true), padding: "10px 16px" }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>upload_file</span>
            View Ingests
          </button>
          <button onClick={() => setTab("manual")} style={{ ...btn(false, false, true), padding: "10px 16px" }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>edit_note</span>
            Manual Entry
          </button>
        </div>
      </div>

      {pendingReview > 0 && (
        <div style={{ ...card, background: "#f59e0b08", border: "1px solid #f59e0b30", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 20, color: "#f59e0b" }}>warning</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{pendingReview} ingest{pendingReview > 1 ? "s" : ""} pending review</span>
          </div>
          <p style={{ fontSize: 13, color: "var(--textMuted)", margin: "4px 0 0" }}>
            AI-extracted metrics need human approval before they enter the auditable dataset.
          </p>
        </div>
      )}
    </>
  );
}

/* ── Definitions ─────────────────────────────────────────────────────────── */

function DefinitionsTab({ definitions, canManage, busy, setBusy, createDef, seedStandardMetrics }) {
  const [defName, setDefName] = useState("");
  const [defCategory, setDefCategory] = useState("Financial");
  const [defUnit, setDefUnit] = useState("");
  const [defFreq, setDefFreq] = useState("monthly");
  const [catFilter, setCatFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [seeding, setSeeding] = useState(false);

  const handleAddDef = async () => {
    if (!defName) return;
    setBusy(true);
    try {
      await guard(createDef({ name: defName, key: defName.toLowerCase().replace(/\s+/g, "_"), category: defCategory, unit: defUnit || undefined, frequency: defFreq, isStandard: false }));
      toastSuccess("Metric definition created");
      setDefName(""); setDefUnit("");
    } finally { setBusy(false); }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const r = await guard(seedStandardMetrics({}));
      toastSuccess(`Seeded ${r.seeded} standard metrics`);
    } finally { setSeeding(false); }
  };

  const filtered = useMemo(() => {
    if (!definitions) return [];
    let result = definitions;
    if (catFilter !== "all") result = result.filter((d) => d.category === catFilter);
    if (search) {
      const q = search.toLowerCase();
      result = result.filter((d) => d.name.toLowerCase().includes(q) || d.key?.toLowerCase().includes(q));
    }
    return result;
  }, [definitions, catFilter, search]);

  const categories = useMemo(() => {
    if (!definitions) return [];
    return [...new Set(definitions.map((d) => d.category))];
  }, [definitions]);

  return (
    <>
      {/* Stats + seed */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
          {definitions?.length ?? 0} definitions ({definitions?.filter((d) => d.isStandard).length ?? 0} standard)
        </div>
        {canManage && (definitions?.length ?? 0) < 10 && (
          <button onClick={handleSeed} disabled={seeding} style={{ ...btn(), background: "#6366f1", color: "#fff", padding: "6px 14px", fontSize: 12 }}>
            {seeding ? "Seeding..." : "Seed Standard Metrics"}
          </button>
        )}
      </div>

      {/* Add form */}
      {canManage && (
        <div style={{ ...card, marginBottom: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>Add Metric Definition</div>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ minWidth: 160 }}>
              <label style={lbl}>Name</label>
              <input value={defName} onChange={(e) => setDefName(e.target.value)} placeholder="Monthly Revenue" style={IS} />
            </div>
            <div>
              <label style={lbl}>Category</label>
              <select value={defCategory} onChange={(e) => setDefCategory(e.target.value)} style={IS}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Unit</label>
              <input value={defUnit} onChange={(e) => setDefUnit(e.target.value)} placeholder="NGN" style={{ ...IS, width: 80 }} />
            </div>
            <div>
              <label style={lbl}>Frequency</label>
              <select value={defFreq} onChange={(e) => setDefFreq(e.target.value)} style={IS}>
                {FREQ_OPTIONS.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
            <button onClick={handleAddDef} disabled={busy || !defName} style={{ ...btn(), background: "var(--brand)", color: "#fff", padding: "10px 16px" }}>Add</button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
        <button onClick={() => setCatFilter("all")} style={{
          ...btn(false, false, true), padding: "4px 12px", fontSize: 12,
          background: catFilter === "all" ? "var(--accentBg)" : "transparent",
          color: catFilter === "all" ? "var(--brand)" : "var(--textMuted)",
          border: "1px solid " + (catFilter === "all" ? "var(--brand)" : "var(--cardBorder)"),
        }}>All</button>
        {categories.map((c) => (
          <button key={c} onClick={() => setCatFilter(catFilter === c ? "all" : c)} style={{
            ...btn(false, false, true), padding: "4px 12px", fontSize: 12,
            background: catFilter === c ? "var(--accentBg)" : "transparent",
            color: catFilter === c ? "var(--brand)" : "var(--textMuted)",
            border: "1px solid " + (catFilter === c ? "var(--brand)" : "var(--cardBorder)"),
          }}>{c}</button>
        ))}
        <div style={{ position: "relative", minWidth: 180, flex: 1, maxWidth: 300, marginLeft: "auto" }}>
          <span className="material-symbols-outlined" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 18, color: "var(--textMuted)" }}>search</span>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search metrics..."
            style={{ ...IS, paddingLeft: 34, fontSize: 13, padding: "6px 12px 6px 34px" }} />
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
          No metric definitions yet. {canManage ? "Add one above or seed standard metrics." : ""}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {filtered.map((d) => (
            <div key={d._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ color: "var(--text)", fontSize: 13 }}>{d.name}</strong>
                <span style={{ fontSize: 11, padding: "1px 6px", borderRadius: 8, background: "var(--accentBg)", color: "var(--brand)" }}>{d.category}</span>
                {d.isStandard && <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 8, background: "#10b98118", color: "#10b981", fontWeight: 600 }}>Standard</span>}
              </div>
              <div style={{ fontSize: 12, color: "var(--textMuted)", display: "flex", gap: 12 }}>
                <span>{d.unit ?? ""}</span>
                <span>{d.frequency}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* ── Ingests ─────────────────────────────────────────────────────────────── */

function IngestsTab({ ingests, portfolio, ventureFilter, setVentureFilter, statusFilter, setStatusFilter, canManage, busy, setBusy, approveIngest, rejectIngest, createIngest }) {
  const filtered = useMemo(() => {
    if (!ingests) return [];
    if (statusFilter === "all") return ingests;
    return ingests.filter((i) => i.status === statusFilter);
  }, [ingests, statusFilter]);

  return (
    <>
      {/* Filters */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
        {portfolio.length > 0 && (
          <div>
            <select value={ventureFilter} onChange={(e) => setVentureFilter(e.target.value)} style={{ ...IS, fontSize: 13, padding: "6px 12px" }}>
              <option value="">All companies</option>
              {portfolio.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
          </div>
        )}
        {["all", "pending", "parsing", "review", "approved", "rejected"].map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)} style={{
            ...btn(false, false, true), padding: "4px 12px", fontSize: 12,
            background: statusFilter === s ? "var(--accentBg)" : "transparent",
            color: statusFilter === s ? (s === "all" ? "var(--brand)" : statusColor(s)) : "var(--textMuted)",
            border: "1px solid " + (statusFilter === s ? (s === "all" ? "var(--brand)" : statusColor(s)) : "var(--cardBorder)"),
          }}>{s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}</button>
        ))}
      </div>

      <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 12 }}>{filtered.length} ingest{filtered.length !== 1 ? "s" : ""}</div>

      {filtered.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
          No data ingests{statusFilter !== "all" ? ` with status "${statusFilter}"` : ""}. Upload documents or submit data to get started.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((ing) => (
            <div key={ing._id} style={{ ...cardSm }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
                  <span style={{
                    fontSize: 11, padding: "2px 8px", borderRadius: 10, fontWeight: 600,
                    background: statusColor(ing.status) + "18", color: statusColor(ing.status),
                  }}>{ing.status}</span>
                  <span style={{ fontSize: 13, color: "var(--text)" }}>{ing.fileName ?? ing.source}</span>
                  {ing.metricsExtracted != null && (
                    <span style={{ fontSize: 12, color: "#10b981", fontWeight: 600 }}>{ing.metricsExtracted} metrics</span>
                  )}
                </div>
                {canManage && ing.status === "review" && (
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button onClick={() => guard(approveIngest({ id: ing._id }))} disabled={busy} style={{ ...btn(), background: "#10b981", color: "#fff", fontSize: 12, padding: "6px 12px" }}>Approve</button>
                    <button onClick={() => guard(rejectIngest({ id: ing._id }))} disabled={busy} style={{ ...btn(false, true), fontSize: 12, padding: "6px 12px" }}>Reject</button>
                  </div>
                )}
              </div>
              <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 4 }}>
                {ing.createdAt ? timeAgo(ing.createdAt) : ""} &bull; Source: {ing.source}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* ── Collected data ──────────────────────────────────────────────────────── */

function CollectedTab({ collected, portfolio, ventureFilter, setVentureFilter, period, setPeriod, totalCollected, verifiedCount }) {
  return (
    <>
      {/* Filters */}
      <div style={{ display: "flex", gap: 12, marginBottom: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
        {portfolio.length > 0 && (
          <div>
            <label style={lbl}>Portfolio company</label>
            <select value={ventureFilter} onChange={(e) => setVentureFilter(e.target.value)} style={IS}>
              <option value="">Select company...</option>
              {portfolio.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label style={lbl}>Period</label>
          <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="2026-Q3" style={IS} />
        </div>
        {ventureFilter && (
          <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
            {totalCollected} metrics ({verifiedCount} verified)
          </div>
        )}
      </div>

      {!ventureFilter ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>table_chart</span>
          Select a portfolio company to view collected metrics.
        </div>
      ) : (!collected || collected.length === 0) ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
          No metrics collected for this company{period ? ` in ${period}` : ""}.
        </div>
      ) : (
        <div style={{ overflowX: "auto", ...card, padding: 0 }}>
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
            <thead>
              <tr style={{ fontSize: 11, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "1px" }}>
                <th style={{ textAlign: "left", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Period</th>
                <th style={{ textAlign: "left", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Metric</th>
                <th style={{ textAlign: "right", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Value</th>
                <th style={{ textAlign: "center", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Source</th>
                <th style={{ textAlign: "center", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Verified</th>
              </tr>
            </thead>
            <tbody>
              {collected.map((m) => (
                <tr key={m._id}>
                  <td style={{ padding: "10px 16px", color: "var(--text)", borderBottom: "1px solid var(--cardBorder)" }}>{m.period}</td>
                  <td style={{ padding: "10px 16px", color: "var(--text)", borderBottom: "1px solid var(--cardBorder)" }}>{m.definitionId}</td>
                  <td style={{ padding: "10px 16px", textAlign: "right", fontWeight: 600, color: "var(--text)", borderBottom: "1px solid var(--cardBorder)" }}>
                    {m.value != null ? m.value.toLocaleString() : m.textValue ?? "—"}
                  </td>
                  <td style={{ padding: "10px 16px", textAlign: "center", borderBottom: "1px solid var(--cardBorder)" }}>
                    {m.isAiExtracted ? (
                      <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, background: "#6366f118", color: "#6366f1", fontWeight: 600 }}>AI</span>
                    ) : (
                      <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, background: "var(--accentBg)", color: "var(--textMuted)" }}>Manual</span>
                    )}
                  </td>
                  <td style={{ padding: "10px 16px", textAlign: "center", borderBottom: "1px solid var(--cardBorder)" }}>
                    {m.humanVerified ? (
                      <span className="material-symbols-outlined" style={{ fontSize: 18, color: "#10b981" }}>verified</span>
                    ) : (
                      <span className="material-symbols-outlined" style={{ fontSize: 18, color: "var(--textMuted)" }}>pending</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ── Manual entry ────────────────────────────────────────────────────────── */

function ManualEntryTab({ portfolio, definitions, canManage, busy, setBusy, createIngest }) {
  const [ventureId, setVentureId] = useState("");
  const [entries, setEntries] = useState([{ metricKey: "", value: "", period: "" }]);

  const updateEntry = (idx, field, val) => {
    const updated = [...entries];
    updated[idx] = { ...updated[idx], [field]: val };
    setEntries(updated);
  };
  const addRow = () => setEntries([...entries, { metricKey: "", value: "", period: "" }]);
  const removeRow = (idx) => setEntries(entries.filter((_, i) => i !== idx));

  const handleSubmit = async () => {
    if (!ventureId || !entries.some((e) => e.metricKey && e.value)) return;
    setBusy(true);
    try {
      const rawData = entries.filter((e) => e.metricKey && e.value).map((e) => ({
        metricKey: e.metricKey,
        value: parseFloat(e.value) || 0,
        period: e.period || new Date().toISOString().slice(0, 7),
      }));
      await guard(createIngest({ ventureId, source: "manual", rawData }));
      toastSuccess("Manual data submitted for review");
      setEntries([{ metricKey: "", value: "", period: "" }]);
    } finally { setBusy(false); }
  };

  if (!canManage) {
    return (
      <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
        You need data collection management permissions to enter data manually.
      </div>
    );
  }

  return (
    <div style={{ ...card }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--brand)" }}>edit_note</span>
        <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text)" }}>Manual Metric Entry</span>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label style={lbl}>Portfolio Company</label>
        <select value={ventureId} onChange={(e) => setVentureId(e.target.value)} style={{ ...IS, maxWidth: 400 }}>
          <option value="">Select company...</option>
          {portfolio.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
        </select>
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 8, marginBottom: 8 }}>
          <span style={lbl}>Metric</span>
          <span style={lbl}>Value</span>
          <span style={lbl}>Period</span>
          <span style={{ ...lbl, width: 32 }}></span>
        </div>
        {entries.map((entry, idx) => (
          <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 8, marginBottom: 6 }}>
            <select value={entry.metricKey} onChange={(e) => updateEntry(idx, "metricKey", e.target.value)} style={{ ...IS, fontSize: 13, padding: "6px 10px" }}>
              <option value="">Select metric...</option>
              {(definitions ?? []).map((d) => <option key={d._id} value={d.key}>{d.name}</option>)}
            </select>
            <input value={entry.value} onChange={(e) => updateEntry(idx, "value", e.target.value)}
              placeholder="0" type="number" style={{ ...IS, fontSize: 13, padding: "6px 10px" }} />
            <input value={entry.period} onChange={(e) => updateEntry(idx, "period", e.target.value)}
              placeholder="2026-11" style={{ ...IS, fontSize: 13, padding: "6px 10px" }} />
            <button onClick={() => removeRow(idx)} disabled={entries.length <= 1} style={{ ...btn(false, false, true), padding: "4px 8px", border: "none" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16, color: "var(--textMuted)" }}>close</span>
            </button>
          </div>
        ))}
        <button onClick={addRow} style={{ ...btn(false, false, true), padding: "4px 12px", fontSize: 12, marginTop: 4 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 14, verticalAlign: "middle", marginRight: 4 }}>add</span>
          Add Row
        </button>
      </div>

      <button onClick={handleSubmit} disabled={busy || !ventureId || !entries.some((e) => e.metricKey && e.value)}
        style={{ ...btn(), background: "var(--brand)", color: "#fff", padding: "10px 20px" }}>
        <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>send</span>
        Submit for Review
      </button>
    </div>
  );
}
