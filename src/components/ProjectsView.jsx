/**
 * ProjectsView.jsx — Phase 4: Cross-portfolio project tracker (R-23).
 */

import React, { useState, useMemo } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { btn, card, cardSm, IS, lbl, statCard } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";

const STATUS_OPTIONS = ["open", "in_progress", "blocked", "done"];
const PRIORITY_OPTIONS = ["low", "medium", "high", "critical"];

const STATUS_COLOR = {
  open: { bg: "#dbeafe", color: "#1e40af" },
  in_progress: { bg: "#fef3c7", color: "#92400e" },
  blocked: { bg: "#fecaca", color: "#b91c1c" },
  done: { bg: "#dcfce7", color: "#166534" },
};

export default function ProjectsView({ portfolio, isMobile }) {
  const [filter, setFilter] = useState("all");
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: "", ventureId: "", description: "", owner: "", priority: "medium" });

  const tasks = useQuery(api.projectTasks.crossPortfolioView);
  const addTask = useMutation(api.projectTasks.add);
  const updateTask = useMutation(api.projectTasks.update);
  const removeTask = useMutation(api.projectTasks.remove);

  const filtered = useMemo(() => {
    if (!tasks) return [];
    if (filter === "all") return tasks;
    return tasks.filter((t) => t.status === filter);
  }, [tasks, filter]);

  const stats = useMemo(() => {
    if (!tasks) return { total: 0, open: 0, inProgress: 0, blocked: 0, done: 0 };
    return {
      total: tasks.length,
      open: tasks.filter((t) => t.status === "open").length,
      inProgress: tasks.filter((t) => t.status === "in_progress").length,
      blocked: tasks.filter((t) => t.status === "blocked").length,
      done: tasks.filter((t) => t.status === "done").length,
    };
  }, [tasks]);

  const handleAdd = async () => {
    if (!form.title.trim() || !form.ventureId) return;
    await guard(() => addTask({
      ventureId: form.ventureId,
      title: form.title.trim(),
      description: form.description || undefined,
      owner: form.owner || undefined,
      priority: form.priority || undefined,
    }));
    toastSuccess("Task created");
    setForm({ title: "", ventureId: "", description: "", owner: "", priority: "medium" });
    setShowAdd(false);
  };

  const cycleStatus = async (task) => {
    const idx = STATUS_OPTIONS.indexOf(task.status);
    const next = STATUS_OPTIONS[(idx + 1) % STATUS_OPTIONS.length];
    await guard(() => updateTask({ id: task._id, patch: { status: next } }));
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Projects</div>
        <button onClick={() => setShowAdd(!showAdd)} style={btn(true)} title="Add task">
          <span className="material-symbols-rounded" style={{ fontSize: 18, marginRight: 4 }}>add</span>
          New Task
        </button>
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 16 }}>
        Cross-portfolio project tasks with owners, dates and partner organisations
      </div>

      {/* Stats row */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
        <div style={statCard()}><div style={{ fontSize: 28, fontWeight: 800 }}>{stats.total}</div><div style={{ fontSize: 12, color: "var(--textMuted)" }}>Total</div></div>
        <div style={statCard()}><div style={{ fontSize: 28, fontWeight: 800, color: "#1e40af" }}>{stats.open}</div><div style={{ fontSize: 12, color: "var(--textMuted)" }}>Open</div></div>
        <div style={statCard()}><div style={{ fontSize: 28, fontWeight: 800, color: "#92400e" }}>{stats.inProgress}</div><div style={{ fontSize: 12, color: "var(--textMuted)" }}>In Progress</div></div>
        <div style={statCard()}><div style={{ fontSize: 28, fontWeight: 800, color: "#b91c1c" }}>{stats.blocked}</div><div style={{ fontSize: 12, color: "var(--textMuted)" }}>Blocked</div></div>
      </div>

      {/* Add form */}
      {showAdd && (
        <div style={{ ...card, marginBottom: 20 }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>New Project Task</div>
          <div style={{ display: "grid", gap: 10 }}>
            <div>
              <label style={lbl}>Venture *</label>
              <select value={form.ventureId} onChange={(e) => setForm({ ...form, ventureId: e.target.value })} style={IS}>
                <option value="">Select venture…</option>
                {(portfolio ?? []).map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Title *</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} style={IS} placeholder="Task title" />
            </div>
            <div>
              <label style={lbl}>Description</label>
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} style={{ ...IS, minHeight: 60 }} placeholder="Details…" />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label style={lbl}>Owner</label>
                <input value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} style={IS} placeholder="Name" />
              </div>
              <div style={{ flex: 1 }}>
                <label style={lbl}>Priority</label>
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} style={IS}>
                  {PRIORITY_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button onClick={() => setShowAdd(false)} style={btn()}>Cancel</button>
              <button onClick={handleAdd} style={btn(true)} disabled={!form.title.trim() || !form.ventureId}>Create</button>
            </div>
          </div>
        </div>
      )}

      {/* Filter strip */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, overflowX: "auto" }}>
        {["all", ...STATUS_OPTIONS].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            style={{
              ...btn(),
              background: filter === s ? "var(--accent)" : "transparent",
              color: filter === s ? "#fff" : "var(--text)",
              fontWeight: filter === s ? 700 : 500,
              fontSize: 13, padding: "5px 12px", borderRadius: 8,
              border: filter === s ? "none" : "1px solid var(--border)",
              textTransform: "capitalize",
            }}
          >
            {s === "in_progress" ? "In Progress" : s}
          </button>
        ))}
      </div>

      {/* Task list */}
      {!tasks && <div style={{ color: "var(--textMuted)", padding: 20 }}>Loading…</div>}
      {tasks && filtered.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px 0", color: "var(--textMuted)" }}>
          <span className="material-symbols-rounded" style={{ fontSize: 36, display: "block", marginBottom: 8 }}>assignment</span>
          No {filter === "all" ? "" : filter} tasks yet.
        </div>
      )}
      <div style={{ display: "grid", gap: 8 }}>
        {filtered.map((t) => {
          const sc = STATUS_COLOR[t.status] || STATUS_COLOR.open;
          return (
            <div key={t._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{t.title}</span>
                  <span style={{ fontSize: 11, color: "var(--textMuted)", background: "var(--inputBg)", padding: "1px 8px", borderRadius: 10 }}>
                    {t.ventureName}
                  </span>
                  {t.priority && t.priority !== "medium" && (
                    <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 10, background: t.priority === "critical" ? "#fecaca" : t.priority === "high" ? "#fef3c7" : "#dbeafe", color: t.priority === "critical" ? "#b91c1c" : t.priority === "high" ? "#92400e" : "#1e40af", textTransform: "uppercase" }}>
                      {t.priority}
                    </span>
                  )}
                </div>
                {t.owner && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>{t.owner}</div>}
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                <button
                  onClick={() => cycleStatus(t)}
                  style={{ ...btn(), background: sc.bg, color: sc.color, fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20, border: "none", textTransform: "capitalize", cursor: "pointer" }}
                  title="Click to cycle status"
                >
                  {t.status === "in_progress" ? "In Progress" : t.status}
                </button>
                <button onClick={() => guard(() => removeTask({ id: t._id }))} style={{ ...btn(), padding: "4px 6px", fontSize: 14, lineHeight: 1 }} title="Delete">
                  <span className="material-symbols-rounded" style={{ fontSize: 16 }}>delete</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
