/**
 * components/BenchmarksView.jsx — benchmark datasets, metrics, and scan jobs.
 * Compares portfolio companies against aggregated startup data sourced from
 * the internet via web research and Firecrawl.
 */

import React, { useState, useMemo } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { roleHasPermission } from "../../convex/permissionCatalog";
import { btn, card, cardSm, IS, lbl, statCard } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";

const TABS = [
  { id: "overview", label: "Overview",  icon: "dashboard" },
  { id: "datasets", label: "Datasets",  icon: "dataset" },
  { id: "metrics",  label: "Metrics",   icon: "analytics" },
  { id: "jobs",     label: "Scan Jobs", icon: "search" },
];

const SECTORS = ["All", "Fintech", "Healthtech", "Agritech", "Edtech", "Logistics", "Energy", "SaaS", "AI/ML", "E-commerce", "CleanTech", "InsurTech"];

function fmtVal(v) { return v != null ? v.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "—"; }

const statusColor = (s) => ({
  pending: "#f59e0b", running: "#6366f1", completed: "#10b981", failed: "#ef4444",
}[s] ?? "var(--textMuted)");

export default function BenchmarksView({ portfolio = [], isMobile = false }) {
  const [tab, setTab] = useState("overview");
  const [selectedDs, setSelectedDs] = useState(null);
  const [sectors, setSectors] = useState("");
  const [sectorFilter, setSectorFilter] = useState("All");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  const me = useQuery(api.userRoles.getCurrentRole);
  const canManage = roleHasPermission(me?.role, me?.permissions, "benchmarks.manage", me?.isAssessor);

  const datasets = useQuery(api.benchmarksEngine.listDatasets, {});
  const metrics = useQuery(api.benchmarksEngine.listMetrics, selectedDs ? { datasetId: selectedDs } : "skip");
  const jobs = useQuery(api.benchmarksEngine.listJobs, {});

  const startScan = useAction(api.benchmarksEngine.startBenchmarkScan);
  const scanStdMetrics = useAction(api.benchmarksEngine.scanStandardMetrics);

  const filteredDatasets = useMemo(() => {
    if (!datasets) return [];
    let result = datasets;
    if (sectorFilter !== "All") result = result.filter((d) => d.sector === sectorFilter);
    if (search) {
      const q = search.toLowerCase();
      result = result.filter((d) => d.name.toLowerCase().includes(q) || d.sector?.toLowerCase().includes(q));
    }
    return result;
  }, [datasets, sectorFilter, search]);

  const handleScan = async () => {
    setBusy(true);
    try {
      const sectorList = sectors.split(",").map((s) => s.trim()).filter(Boolean);
      await guard(startScan({ sectors: sectorList.length ? sectorList : undefined }));
      toastSuccess("Benchmark scan started");
      setSectors("");
    } finally { setBusy(false); }
  };

  const handleStdMetrics = async () => {
    setBusy(true);
    try {
      const sectorList = sectors.split(",").map((s) => s.trim()).filter(Boolean);
      await guard(scanStdMetrics({ sectors: sectorList.length ? sectorList : undefined }));
      toastSuccess("StandardMetrics.io scan started");
    } finally { setBusy(false); }
  };

  const pad = isMobile ? 12 : 24;
  const datasetCount = datasets?.length ?? 0;
  const metricCount = datasets?.reduce((a, d) => a + (d.metricCount ?? 0), 0) ?? 0;
  const completedJobs = jobs?.filter((j) => j.status === "completed").length ?? 0;
  const runningJobs = jobs?.filter((j) => j.status === "running" || j.status === "pending").length ?? 0;
  const sectorSet = useMemo(() => [...new Set((datasets ?? []).map((d) => d.sector).filter(Boolean))], [datasets]);

  return (
    <div style={{ padding: pad, maxWidth: 1200 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 28, color: "var(--brand)" }}>leaderboard</span>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--text)" }}>Benchmarks</h2>
            <p style={{ margin: 0, fontSize: 12, color: "var(--textMuted)" }}>Market data comparison via web research and StandardMetrics</p>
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
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 24 }}>
            {[
              { label: "Datasets", value: datasetCount, icon: "dataset", color: "var(--brand)" },
              { label: "Sectors", value: sectorSet.length, icon: "category", color: "#6366f1" },
              { label: "Completed Scans", value: completedJobs, icon: "check_circle", color: "#10b981" },
              { label: "Running", value: runningJobs, icon: "pending", color: "#f59e0b" },
            ].map((s) => (
              <div key={s.label} style={statCard()}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18, color: s.color }}>{s.icon}</span>
                  <span style={{ fontSize: 11, color: "var(--textMuted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>{s.label}</span>
                </div>
                <div style={{ fontSize: 24, fontWeight: 700, color: "var(--text)" }}>{s.value}</div>
              </div>
            ))}
          </div>

          {/* Quick actions */}
          {canManage && (
            <div style={{ ...card, marginBottom: 24 }}>
              <h3 style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>Run a Benchmark Scan</h3>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label style={lbl}>Sectors (optional, comma-separated)</label>
                  <input value={sectors} onChange={(e) => setSectors(e.target.value)}
                    placeholder="e.g. Fintech, Healthtech" style={{ ...IS, width: "100%" }} />
                </div>
                <button onClick={handleScan} disabled={busy} style={{ ...btn(), background: "var(--brand)", color: "#fff", padding: "10px 16px" }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>search</span>
                  General Scan
                </button>
                <button onClick={handleStdMetrics} disabled={busy} style={{ ...btn(), background: "#6366f1", color: "#fff", border: "none", padding: "10px 16px" }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>leaderboard</span>
                  StandardMetrics.io
                </button>
              </div>
            </div>
          )}

          {/* Recent datasets */}
          {datasetCount > 0 && (
            <>
              <h3 style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 10 }}>Recent Datasets</h3>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
                {(datasets ?? []).slice(0, 6).map((ds) => (
                  <div key={ds._id} onClick={() => { setSelectedDs(ds._id); setTab("metrics"); }}
                    style={{ ...cardSm, cursor: "pointer", transition: "border-color 0.15s" }}
                    onMouseEnter={(e) => e.currentTarget.style.borderColor = "var(--brand)"}
                    onMouseLeave={(e) => e.currentTarget.style.borderColor = "var(--cardBorder)"}>
                    <strong style={{ fontSize: 14, color: "var(--text)" }}>{ds.name}</strong>
                    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                      {ds.sector && <span style={{ fontSize: 11, padding: "1px 8px", borderRadius: 10, background: "var(--accentBg)", color: "var(--brand)" }}>{ds.sector}</span>}
                      {ds.stage && <span style={{ fontSize: 11, padding: "1px 8px", borderRadius: 10, background: "var(--accentBg)", color: "var(--textMuted)" }}>{ds.stage}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {/* Datasets tab */}
      {tab === "datasets" && (
        <>
          {/* Filters */}
          <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
            {SECTORS.map((s) => (
              <button key={s} onClick={() => setSectorFilter(s)} style={{
                ...btn(false, false, true), padding: "4px 12px", fontSize: 12,
                background: sectorFilter === s ? "var(--accentBg)" : "transparent",
                color: sectorFilter === s ? "var(--brand)" : "var(--textMuted)",
                border: "1px solid " + (sectorFilter === s ? "var(--brand)" : "var(--cardBorder)"),
              }}>{s}</button>
            ))}
            <div style={{ position: "relative", minWidth: 180, flex: 1, maxWidth: 300, marginLeft: "auto" }}>
              <span className="material-symbols-outlined" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 18, color: "var(--textMuted)" }}>search</span>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search datasets..."
                style={{ ...IS, paddingLeft: 34, fontSize: 13, padding: "6px 12px 6px 34px" }} />
            </div>
          </div>

          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 12 }}>{filteredDatasets.length} datasets</div>

          {filteredDatasets.length === 0 ? (
            <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>dataset</span>
              {datasetCount === 0 ? "No benchmark datasets yet. Run a scan from the Overview tab." : "No datasets match the current filters."}
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(300px, 1fr))", gap: 12 }}>
              {filteredDatasets.map((ds) => (
                <div key={ds._id} onClick={() => { setSelectedDs(ds._id); setTab("metrics"); }}
                  style={{ ...card, cursor: "pointer", transition: "border-color 0.15s" }}
                  onMouseEnter={(e) => e.currentTarget.style.borderColor = "var(--brand)"}
                  onMouseLeave={(e) => e.currentTarget.style.borderColor = "var(--cardBorder)"}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <div>
                      <strong style={{ color: "var(--text)", fontSize: 15 }}>{ds.name}</strong>
                      {ds.description && <p style={{ fontSize: 12, color: "var(--textMuted)", margin: "4px 0 0" }}>{ds.description}</p>}
                    </div>
                    <div style={{ textAlign: "right", fontSize: 12, color: "var(--textMuted)" }}>
                      {ds.companyCount != null && <div>{ds.companyCount} companies</div>}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                    {ds.sector && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: "var(--accentBg)", color: "var(--brand)", fontWeight: 600 }}>{ds.sector}</span>}
                    {ds.stage && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: "var(--accentBg)", color: "var(--textMuted)" }}>{ds.stage}</span>}
                    {ds.region && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: "var(--accentBg)", color: "var(--textMuted)" }}>{ds.region}</span>}
                  </div>
                  {ds.lastUpdated && (
                    <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 8 }}>
                      Updated {new Date(ds.lastUpdated).toLocaleDateString()}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Metrics tab */}
      {tab === "metrics" && (
        <>
          {!selectedDs ? (
            <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>analytics</span>
              Select a dataset from the Datasets tab to view its metrics.
            </div>
          ) : (!metrics || metrics.length === 0) ? (
            <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
              No metrics in this dataset.
            </div>
          ) : (
            <div style={{ overflowX: "auto", ...card, padding: 0 }}>
              <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
                <thead>
                  <tr style={{ fontSize: 11, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "1px" }}>
                    <th style={{ textAlign: "left", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Metric</th>
                    <th style={{ textAlign: "right", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>P25</th>
                    <th style={{ textAlign: "right", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontWeight: 700 }}>Median</th>
                    <th style={{ textAlign: "right", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>P75</th>
                    <th style={{ textAlign: "right", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Mean</th>
                    <th style={{ textAlign: "right", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Sample</th>
                    <th style={{ textAlign: "left", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Unit</th>
                    <th style={{ textAlign: "left", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)" }}>Period</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.map((m) => (
                    <tr key={m._id}>
                      <td style={{ padding: "10px 16px", fontWeight: 600, color: "var(--text)", borderBottom: "1px solid var(--cardBorder)" }}>{m.metricName}</td>
                      <td style={{ padding: "10px 16px", textAlign: "right", color: "var(--textMuted)", borderBottom: "1px solid var(--cardBorder)" }}>{fmtVal(m.p25)}</td>
                      <td style={{ padding: "10px 16px", textAlign: "right", fontWeight: 700, color: "var(--brand)", borderBottom: "1px solid var(--cardBorder)" }}>{fmtVal(m.median)}</td>
                      <td style={{ padding: "10px 16px", textAlign: "right", color: "var(--textMuted)", borderBottom: "1px solid var(--cardBorder)" }}>{fmtVal(m.p75)}</td>
                      <td style={{ padding: "10px 16px", textAlign: "right", color: "var(--textMuted)", borderBottom: "1px solid var(--cardBorder)" }}>{fmtVal(m.mean)}</td>
                      <td style={{ padding: "10px 16px", textAlign: "right", color: "var(--textMuted)", borderBottom: "1px solid var(--cardBorder)" }}>{m.sampleSize ?? "—"}</td>
                      <td style={{ padding: "10px 16px", color: "var(--textMuted)", borderBottom: "1px solid var(--cardBorder)" }}>{m.unit ?? "—"}</td>
                      <td style={{ padding: "10px 16px", color: "var(--textMuted)", borderBottom: "1px solid var(--cardBorder)" }}>{m.period ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {selectedDs && (
            <button onClick={() => { setSelectedDs(null); setTab("datasets"); }}
              style={{ ...btn(false, false, true), marginTop: 12 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "middle", marginRight: 4 }}>arrow_back</span>
              Back to Datasets
            </button>
          )}
        </>
      )}

      {/* Scan Jobs tab */}
      {tab === "jobs" && (
        <>
          {canManage && (
            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>Start a New Scan</div>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <label style={lbl}>Sectors (optional)</label>
                  <input value={sectors} onChange={(e) => setSectors(e.target.value)}
                    placeholder="e.g. Fintech, Healthtech" style={{ ...IS, width: "100%" }} />
                </div>
                <button onClick={handleScan} disabled={busy} style={{ ...btn(), background: "var(--brand)", color: "#fff", padding: "10px 16px" }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>search</span>
                  General Scan
                </button>
                <button onClick={handleStdMetrics} disabled={busy} style={{ ...btn(), background: "#6366f1", color: "#fff", border: "none", padding: "10px 16px" }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>leaderboard</span>
                  StandardMetrics.io
                </button>
              </div>
            </div>
          )}

          <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 12 }}>{jobs?.length ?? 0} scan jobs</div>

          {(!jobs || jobs.length === 0) ? (
            <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>search</span>
              No scan jobs yet. {canManage ? "Start one above." : ""}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {jobs.map((job) => (
                <div key={job._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
                    <span style={{
                      fontSize: 11, padding: "2px 8px", borderRadius: 10, fontWeight: 600,
                      background: statusColor(job.status) + "18", color: statusColor(job.status),
                    }}>{job.status}</span>
                    <span style={{ fontSize: 13, color: "var(--text)" }}>
                      {job.type === "scan" ? "Full scan" : job.type === "standardmetrics" ? "StandardMetrics.io" : "Refresh"}
                    </span>
                    {job.sectors?.length > 0 && (
                      <span style={{ fontSize: 12, color: "var(--textMuted)" }}>— {job.sectors.join(", ")}</span>
                    )}
                    {job.resultsCount != null && (
                      <span style={{ fontSize: 12, color: "#10b981", fontWeight: 600 }}>{job.resultsCount} results</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", flexShrink: 0 }}>
                    {job.startedAt ? new Date(job.startedAt).toLocaleString() : "—"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
