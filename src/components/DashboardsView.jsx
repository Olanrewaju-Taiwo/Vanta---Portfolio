/**
 * components/DashboardsView.jsx — embedded BI dashboards with configurable
 * widgets (charts, tables, KPIs, text). Admins create dashboards and place
 * widgets on a grid; viewers see the finished layouts.
 */

import React, { useState, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { roleHasPermission } from "../../convex/permissionCatalog";
import { btn, card, cardSm, IS, lbl, statCard } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";

const WIDGET_ICONS = { chart: "bar_chart", table: "table_chart", kpi: "speed", text: "text_fields" };
const WIDGET_TYPES = [
  { id: "kpi",   label: "KPI",   icon: "speed" },
  { id: "chart", label: "Chart", icon: "bar_chart" },
  { id: "table", label: "Table", icon: "table_chart" },
  { id: "text",  label: "Text",  icon: "text_fields" },
];

const TEMPLATES = [
  {
    name: "Portfolio Overview",
    description: "High-level KPIs across the portfolio",
    icon: "overview",
    widgets: [
      { type: "kpi", title: "Total Revenue", config: { metricKey: "monthly_revenue", aggregate: "sum" } },
      { type: "kpi", title: "Average Burn", config: { metricKey: "monthly_burn", aggregate: "avg" } },
      { type: "kpi", title: "Portfolio Runway", config: { metricKey: "runway_months", aggregate: "min" } },
      { type: "kpi", title: "Total Customers", config: { metricKey: "customer_count", aggregate: "sum" } },
      { type: "kpi", title: "Avg Churn Rate", config: { metricKey: "churn_rate", aggregate: "avg", format: "percent" } },
      { type: "kpi", title: "Avg Gross Margin", config: { metricKey: "gross_margin", aggregate: "avg", format: "percent" } },
    ],
  },
  {
    name: "Unit Economics",
    description: "CAC, LTV, and growth metrics for each company",
    icon: "calculate",
    widgets: [
      { type: "kpi", title: "Avg CAC", config: { metricKey: "cac", aggregate: "avg" } },
      { type: "kpi", title: "Avg LTV", config: { metricKey: "ltv", aggregate: "avg" } },
      { type: "kpi", title: "LTV:CAC Ratio", config: { metricKey: "ltv_cac_ratio", aggregate: "avg" } },
      { type: "kpi", title: "MRR", config: { metricKey: "mrr", aggregate: "sum" } },
      { type: "kpi", title: "ARR", config: { metricKey: "arr", aggregate: "sum" } },
      { type: "kpi", title: "Avg Churn", config: { metricKey: "churn_rate", aggregate: "avg", format: "percent" } },
    ],
  },
];

const KPI_COLORS = ["#f97316", "#6366f1", "#10b981", "#3b82f6", "#ec4899", "#8b5cf6", "#14b8a6", "#f59e0b"];

function formatKpiValue(value, config) {
  if (value == null) return "—";
  if (config?.format === "percent") return (value * 100).toFixed(1) + "%";
  if (Math.abs(value) >= 1_000_000) return (value / 1_000_000).toFixed(1) + "M";
  if (Math.abs(value) >= 1_000) return (value / 1_000).toFixed(1) + "K";
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

export default function DashboardsView({ portfolio = [], isMobile = false }) {
  const [selectedDb, setSelectedDb] = useState(null);
  const [newName, setNewName] = useState("");
  const [newWidgetType, setNewWidgetType] = useState("kpi");
  const [newWidgetTitle, setNewWidgetTitle] = useState("");
  const [newWidgetMetric, setNewWidgetMetric] = useState("");
  const [busy, setBusy] = useState(false);

  const me = useQuery(api.userRoles.getCurrentRole);
  const canManage = roleHasPermission(me?.role, me?.permissions, "bi.manage", me?.isAssessor);

  const dashboards = useQuery(api.biDashboards.listDashboards, {});
  const dashboard = useQuery(api.biDashboards.getDashboard, selectedDb ? { id: selectedDb } : "skip");
  const widgets = useQuery(api.biDashboards.listWidgets, selectedDb ? { dashboardId: selectedDb } : "skip");
  const definitions = useQuery(api.dataCollection.listDefinitions, {});

  const createDash = useMutation(api.biDashboards.createDashboard);
  const deleteDash = useMutation(api.biDashboards.deleteDashboard);
  const createWidget = useMutation(api.biDashboards.createWidget);
  const deleteWidget = useMutation(api.biDashboards.deleteWidget);

  const handleCreateDash = async () => {
    if (!newName) return;
    setBusy(true);
    try {
      const id = await guard(createDash({ name: newName }));
      toastSuccess("Dashboard created");
      setNewName("");
      setSelectedDb(id);
    } finally { setBusy(false); }
  };

  const handleDeleteDash = async (id) => {
    setBusy(true);
    try {
      await guard(deleteDash({ id }));
      toastSuccess("Dashboard deleted");
      if (selectedDb === id) setSelectedDb(null);
    } finally { setBusy(false); }
  };

  const handleAddWidget = async () => {
    if (!newWidgetTitle || !selectedDb) return;
    setBusy(true);
    try {
      const existing = widgets?.length ?? 0;
      await guard(createWidget({
        dashboardId: selectedDb,
        type: newWidgetType,
        title: newWidgetTitle,
        config: newWidgetMetric ? { metricKey: newWidgetMetric } : {},
        position: { x: (existing % 3) * 4, y: Math.floor(existing / 3) * 4, w: 4, h: 4 },
      }));
      toastSuccess("Widget added");
      setNewWidgetTitle("");
      setNewWidgetMetric("");
    } finally { setBusy(false); }
  };

  const handleTemplate = async (tmpl) => {
    setBusy(true);
    try {
      const id = await guard(createDash({ name: tmpl.name, description: tmpl.description }));
      for (let i = 0; i < tmpl.widgets.length; i++) {
        const w = tmpl.widgets[i];
        await guard(createWidget({
          dashboardId: id,
          type: w.type,
          title: w.title,
          config: w.config ?? {},
          position: { x: (i % 3) * 4, y: Math.floor(i / 3) * 4, w: 4, h: 4 },
        }));
      }
      toastSuccess(`"${tmpl.name}" dashboard created with ${tmpl.widgets.length} widgets`);
      setSelectedDb(id);
    } finally { setBusy(false); }
  };

  const pad = isMobile ? 12 : 24;

  // Dashboard list view
  if (!selectedDb) {
    return (
      <div style={{ padding: pad, maxWidth: 1200 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 28, color: "var(--brand)" }}>space_dashboard</span>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--text)" }}>Dashboards</h2>
            <p style={{ margin: 0, fontSize: 12, color: "var(--textMuted)" }}>Custom dashboards with KPIs, charts and data tables</p>
          </div>
        </div>

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12, marginBottom: 24 }}>
          {[
            { label: "Dashboards", value: dashboards?.length ?? 0, icon: "space_dashboard", color: "var(--brand)" },
            { label: "Total Widgets", value: 0, icon: "widgets", color: "#6366f1" },
          ].map((s) => (
            <div key={s.label} style={statCard()}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 18, color: s.color }}>{s.icon}</span>
                <span style={{ fontSize: 11, color: "var(--textMuted)", fontWeight: 600, textTransform: "uppercase" }}>{s.label}</span>
              </div>
              <div style={{ fontSize: 24, fontWeight: 700, color: "var(--text)" }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Templates */}
        {canManage && (
          <div style={{ marginBottom: 24 }}>
            <h3 style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 10 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>auto_fix_high</span>
              Quick Start Templates
            </h3>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
              {TEMPLATES.map((tmpl) => (
                <div key={tmpl.name} style={{ ...cardSm, cursor: "pointer", transition: "border-color 0.15s" }}
                  onClick={() => handleTemplate(tmpl)}
                  onMouseEnter={(e) => e.currentTarget.style.borderColor = "var(--brand)"}
                  onMouseLeave={(e) => e.currentTarget.style.borderColor = "var(--cardBorder)"}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--brand)" }}>{tmpl.icon}</span>
                    <strong style={{ fontSize: 14, color: "var(--text)" }}>{tmpl.name}</strong>
                  </div>
                  <p style={{ fontSize: 12, color: "var(--textMuted)", margin: 0, marginBottom: 6 }}>{tmpl.description}</p>
                  <span style={{ fontSize: 11, color: "var(--brand)" }}>{tmpl.widgets.length} widgets</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Create custom */}
        {canManage && (
          <div style={{ ...card, marginBottom: 24, display: "flex", gap: 12, alignItems: "flex-end" }}>
            <div style={{ flex: 1 }}>
              <label style={lbl}>Custom Dashboard</label>
              <input value={newName} onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Q4 Review" style={{ ...IS, width: "100%" }} />
            </div>
            <button onClick={handleCreateDash} disabled={busy || !newName} style={{ ...btn(true), padding: "10px 20px" }}>Create</button>
          </div>
        )}

        {/* Existing dashboards */}
        {(!dashboards || dashboards.length === 0) ? (
          <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>space_dashboard</span>
            No dashboards yet.{canManage ? " Use a template or create a custom one." : ""}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
            {dashboards.map((db) => (
              <div key={db._id} onClick={() => setSelectedDb(db._id)}
                style={{ ...card, cursor: "pointer", transition: "border-color 0.15s" }}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = "var(--brand)"}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = "var(--cardBorder)"}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 22, color: "var(--brand)" }}>space_dashboard</span>
                    <div>
                      <strong style={{ color: "var(--text)", fontSize: 15 }}>{db.name}</strong>
                      {db.description && <p style={{ fontSize: 12, color: "var(--textMuted)", margin: "2px 0 0" }}>{db.description}</p>}
                    </div>
                  </div>
                  {db.isDefault && (
                    <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 10, background: "var(--accentBg)", color: "var(--brand)", fontWeight: 600 }}>Default</span>
                  )}
                </div>
                <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 8 }}>
                  Updated {new Date(db.updatedAt).toLocaleDateString()}
                </div>
                {canManage && (
                  <button onClick={(e) => { e.stopPropagation(); handleDeleteDash(db._id); }}
                    style={{ ...btn(false, true), marginTop: 8, fontSize: 11, padding: "4px 10px" }}>Delete</button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Dashboard detail view with widget grid
  return (
    <div style={{ padding: pad, maxWidth: 1200 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button onClick={() => setSelectedDb(null)} style={{ ...btn(false, false, true), padding: "4px 10px" }}>
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span>
        </button>
        <span className="material-symbols-outlined" style={{ fontSize: 24, color: "var(--brand)" }}>space_dashboard</span>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--text)" }}>
          {dashboard?.name ?? "Dashboard"}
        </h2>
      </div>

      {/* Add widget form */}
      {canManage && (
        <div style={{ ...card, marginBottom: 20, display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div>
            <label style={lbl}>Title</label>
            <input value={newWidgetTitle} onChange={(e) => setNewWidgetTitle(e.target.value)}
              placeholder="Total Revenue" style={IS} />
          </div>
          <div>
            <label style={lbl}>Type</label>
            <select value={newWidgetType} onChange={(e) => setNewWidgetType(e.target.value)} style={IS}>
              {WIDGET_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          {newWidgetType === "kpi" && definitions?.length > 0 && (
            <div>
              <label style={lbl}>Metric</label>
              <select value={newWidgetMetric} onChange={(e) => setNewWidgetMetric(e.target.value)} style={IS}>
                <option value="">None</option>
                {definitions.map((d) => <option key={d._id} value={d.key}>{d.name}</option>)}
              </select>
            </div>
          )}
          <button onClick={handleAddWidget} disabled={busy || !newWidgetTitle} style={btn(true)}>Add Widget</button>
        </div>
      )}

      {/* Widget grid */}
      {(!widgets || widgets.length === 0) ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 40 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>widgets</span>
          No widgets yet.{canManage ? " Add one above." : ""}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 16 }}>
          {widgets.map((w, idx) => (
            <WidgetCard key={w._id} widget={w} colorIdx={idx} canManage={canManage} deleteWidget={deleteWidget} />
          ))}
        </div>
      )}
    </div>
  );
}

function WidgetCard({ widget: w, colorIdx, canManage, deleteWidget }) {
  const color = KPI_COLORS[colorIdx % KPI_COLORS.length];

  return (
    <div style={{
      ...card, minHeight: 120, display: "flex", flexDirection: "column",
      gridColumn: `span ${Math.min(w.position?.w ? Math.ceil(w.position.w / 4) : 1, 3)}`,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 20, color }}>
            {WIDGET_ICONS[w.type] ?? "widgets"}
          </span>
          <strong style={{ fontSize: 13, color: "var(--text)" }}>{w.title}</strong>
        </div>
        {canManage && (
          <button onClick={() => guard(deleteWidget({ id: w._id }))}
            style={{ ...btn(false, false, true), padding: "2px 6px", border: "none" }}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
          </button>
        )}
      </div>

      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {w.type === "kpi" && (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 32, fontWeight: 700, color }}>
              {w.config?.value != null ? formatKpiValue(w.config.value, w.config) : "—"}
            </div>
            {w.config?.metricKey && (
              <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 4 }}>
                {w.config.metricKey.replace(/_/g, " ")}
                {w.config.aggregate ? ` (${w.config.aggregate})` : ""}
              </div>
            )}
            {w.config?.change != null && (
              <div style={{ fontSize: 12, fontWeight: 600, marginTop: 4, color: w.config.change >= 0 ? "#10b981" : "#ef4444" }}>
                {w.config.change >= 0 ? "+" : ""}{(w.config.change * 100).toFixed(1)}%
              </div>
            )}
          </div>
        )}
        {w.type === "chart" && (
          <div style={{ width: "100%", padding: "8px 0" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 80, justifyContent: "center" }}>
              {[40, 55, 35, 65, 50, 75, 60, 80].map((h, i) => (
                <div key={i} style={{
                  width: 20, height: `${h}%`, borderRadius: "4px 4px 0 0",
                  background: `${color}${i === 7 ? "" : "60"}`,
                  transition: "height 0.3s ease",
                }} />
              ))}
            </div>
            <div style={{ fontSize: 11, color: "var(--textMuted)", textAlign: "center", marginTop: 8 }}>
              {w.config?.dataSource ? `Source: ${w.config.dataSource}` : "Connect a data source to populate"}
            </div>
          </div>
        )}
        {w.type === "table" && (
          <div style={{ width: "100%", fontSize: 12, color: "var(--textMuted)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1, background: "var(--cardBorder)", borderRadius: 6, overflow: "hidden" }}>
              {["Metric", "Value", "Period"].map((h) => (
                <div key={h} style={{ padding: "8px 12px", fontWeight: 600, background: "var(--accentBg)", fontSize: 11, textTransform: "uppercase" }}>{h}</div>
              ))}
              {[1, 2, 3].map((r) => (
                <React.Fragment key={r}>
                  <div style={{ padding: "8px 12px", background: "var(--card)" }}>—</div>
                  <div style={{ padding: "8px 12px", background: "var(--card)" }}>—</div>
                  <div style={{ padding: "8px 12px", background: "var(--card)" }}>—</div>
                </React.Fragment>
              ))}
            </div>
            <div style={{ fontSize: 11, color: "var(--textMuted)", textAlign: "center", marginTop: 8 }}>
              {w.config?.dataSource ? `Source: ${w.config.dataSource}` : "Connect a data source to populate"}
            </div>
          </div>
        )}
        {w.type === "text" && (
          <div style={{ padding: "8px 0", width: "100%" }}>
            <div style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.6 }}>
              {w.config?.content ?? <span style={{ color: "var(--textMuted)", fontStyle: "italic" }}>Add text content in widget settings...</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
