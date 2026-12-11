/**
 * components/reporting/ui.jsx — shared pieces of the Reporting hub.
 *
 * Visual language from the PortCo Reporting Hub design (Stitch): hairline
 * bordered cards, ink primary buttons, pill status badges, uppercase table
 * headers, tabular numerals. Colours come from Vanta's theme variables so
 * light and dark both work.
 *
 * One expand/collapse (Disclosure), one overflow menu (MoreMenu), one status
 * badge (ReportStatus): every tab discloses secondary controls the same way.
 */
import React, { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { guard } from "../../toast.js";
import StatusChip from "../StatusChip.jsx";
import { periodLabel } from "../../../convex/reportPacksLib.ts";

export { periodLabel };

// ── Styles ──────────────────────────────────────────────────────────────────

export const hubCard = { background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 8 };

const baseBtn = {
  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, height: 36, padding: "0 14px",
  borderRadius: 6, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
  transition: "background 0.15s ease, opacity 0.15s ease",
};
export const primaryBtn = { ...baseBtn, background: "var(--text)", color: "var(--bg)", border: "1px solid var(--text)" };
export const secondaryBtn = { ...baseBtn, background: "var(--card)", color: "var(--text)", border: "1px solid var(--cardBorder)" };
export const ghostBtn = { ...baseBtn, background: "transparent", color: "var(--textMuted)", border: "1px solid transparent", padding: "0 10px" };

export const th = {
  textAlign: "left", padding: "10px 16px", fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase",
  color: "var(--textMuted)", background: "var(--inputBg)", borderBottom: "1px solid var(--cardBorder)", whiteSpace: "nowrap",
};
export const td = { padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 14, color: "var(--text)", verticalAlign: "middle" };
export const num = { fontVariantNumeric: "tabular-nums", textAlign: "right" };
export const eyebrow = { fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--textMuted)" };

export function Button({ kind = "secondary", icon, children, style, ...rest }) {
  const s = kind === "primary" ? primaryBtn : kind === "ghost" ? ghostBtn : secondaryBtn;
  return (
    <button type="button" {...rest} style={{ ...s, ...(rest.disabled ? { opacity: 0.45, cursor: "default" } : null), ...style }}>
      {icon && <Icon name={icon} size={17} />}{children}
    </button>
  );
}

export const Icon = ({ name, size = 18, style, fill = false }) => (
  <span className="material-symbols-outlined" aria-hidden="true"
    style={{ fontSize: size, lineHeight: 1, verticalAlign: "middle", fontVariationSettings: fill ? "'FILL' 1" : undefined, ...style }}>
    {name}
  </span>
);

// ── Periods ─────────────────────────────────────────────────────────────────

/** "YYYY-MM" for the month before `now` — the period a cycle reports on. */
export function previousPeriod(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function shiftPeriod(period, delta) {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** ‹ Nov 2026 › cycle pill. */
export function PeriodStepper({ period, onChange }) {
  const iconBtn = { background: "none", border: "none", cursor: "pointer", color: "var(--textMuted)", padding: 2, display: "inline-flex" };
  return (
    <div data-testid="period-stepper" title="Reporting period"
      style={{ display: "inline-flex", alignItems: "center", gap: 2, border: "1px solid var(--cardBorder)", background: "var(--card)", borderRadius: 999, height: 32, padding: "0 6px" }}>
      <button type="button" aria-label="Previous month" style={iconBtn} onClick={() => onChange(shiftPeriod(period, -1))}><Icon name="chevron_left" /></button>
      <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", minWidth: 70, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{periodLabel(period)}</span>
      <button type="button" aria-label="Next month" style={iconBtn} onClick={() => onChange(shiftPeriod(period, 1))}><Icon name="chevron_right" /></button>
    </div>
  );
}

// ── Status ──────────────────────────────────────────────────────────────────

/**
 * The one status the user needs: the item's own state where it is final or
 * sent, otherwise where its approval stands.
 */
export function reportStatus(item, approval) {
  if (!item) return "none";
  if (item.status === "sent" || approval?.status === "sent") return "sent";
  if (item.status === "final") return "final";
  const a = approval && !Array.isArray(approval) ? approval : null;
  if (!a) return "draft";
  return a.status === "in_review" ? "pending" : a.status;
}

const STATUS_LABEL = {
  none: ["Not started", "neutral"], draft: ["Draft", "neutral"], pending: ["Pending approval", "warning"],
  in_review: ["Pending approval", "warning"],
  approved: ["Approved", "success"], scheduled: ["Scheduled", "success"], sent: ["Sent", "success"],
  final: ["Final", "success"], rejected: ["Rejected", "danger"],
};

export function ReportStatus({ status }) {
  const [label, tone] = STATUS_LABEL[status] ?? [status, "neutral"];
  return <span data-testid="report-status"><StatusChip status={status} label={label} tone={tone} /></span>;
}

export const STATUS_DOT = {
  none: "var(--textDim)", draft: "var(--textMuted)", pending: "var(--warning)", in_review: "var(--warning)", rejected: "var(--danger)",
  approved: "var(--success)", scheduled: "var(--success)", sent: "var(--success)", final: "var(--success)",
};

// ── Disclosure / menu / chips ───────────────────────────────────────────────

/** The single expand/collapse used across the hub: same icon, same motion. */
export function Disclosure({ icon, label, hint, defaultOpen = false, open: openProp, onToggle, children, testId, flush = false }) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const [mounted, setMounted] = useState(open);
  useEffect(() => { if (open) setMounted(true); }, [open]);
  const toggle = () => { onToggle ? onToggle(!open) : setOpenState(!open); };
  return (
    <div data-testid={testId} style={{ ...hubCard, overflow: "hidden" }}>
      <button type="button" aria-expanded={open} onClick={toggle}
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", color: "var(--text)", textAlign: "left" }}>
        <Icon name={icon} style={{ color: "var(--textMuted)" }} />
        <span style={{ fontWeight: 600, fontSize: 14 }}>{label}</span>
        {hint && <span style={{ fontSize: 12, color: "var(--textMuted)" }}>{hint}</span>}
        <span style={{ flex: 1 }} />
        <Icon name="expand_more" style={{ color: "var(--textMuted)", transition: "transform 0.25s ease", transform: open ? "rotate(180deg)" : "none" }} />
      </button>
      <div style={{ display: "grid", gridTemplateRows: open ? "1fr" : "0fr", transition: "grid-template-rows 0.28s ease" }}>
        <div style={{ overflow: "hidden", minHeight: 0 }}>
          <div style={{ padding: flush ? 0 : "4px 16px 16px", borderTop: "1px solid var(--cardBorder)" }}>{mounted && children}</div>
        </div>
      </div>
    </div>
  );
}

/** "…" overflow menu. items: {icon, label, onClick, disabled, danger, hidden} */
export function MoreMenu({ items, label = "More actions" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = items.filter((i) => !i.hidden);
  if (!shown.length) return null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        style={{ ...secondaryBtn, width: 36, padding: 0 }}>
        <Icon name="more_horiz" />
      </button>
      {open && (
        <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 300, minWidth: 230, ...hubCard,
          boxShadow: "0 10px 25px -5px rgba(15,23,42,0.12), 0 4px 10px -2px rgba(15,23,42,0.06)", padding: 4 }}>
          {shown.map((i) => (
            <button key={i.label} type="button" role="menuitem" disabled={i.disabled}
              onClick={() => { setOpen(false); i.onClick?.(); }}
              style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, padding: "9px 10px", borderRadius: 6, border: "none", background: "none", fontFamily: "inherit", fontSize: 13, textAlign: "left",
                cursor: i.disabled ? "default" : "pointer", opacity: i.disabled ? 0.45 : 1, color: i.danger ? "var(--danger)" : "var(--text)" }}
              onMouseEnter={(e) => { if (!i.disabled) e.currentTarget.style.background = "var(--inputBg)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "none"; }}>
              <Icon name={i.icon} size={17} style={{ color: i.danger ? "var(--danger)" : "var(--textMuted)" }} /> {i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Segmented control (tabs inside a page). options: {id, label, icon?, count?} */
export function Segmented({ options, value, onChange, testId, ariaLabel }) {
  return (
    <div role="tablist" aria-label={ariaLabel} data-testid={testId}
      style={{ display: "inline-flex", padding: 3, gap: 2, background: "var(--inputBg)", border: "1px solid var(--cardBorder)", borderRadius: 8 }}>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button key={o.id} type="button" role="tab" aria-selected={active} onClick={() => onChange(o.id)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 30, padding: "0 14px", borderRadius: 6, border: "none", fontFamily: "inherit", fontSize: 13, cursor: "pointer",
              fontWeight: active ? 700 : 500, background: active ? "var(--card)" : "transparent", color: active ? "var(--text)" : "var(--textMuted)",
              boxShadow: active ? "0 1px 2px rgba(15,23,42,0.08)" : "none", transition: "all 0.15s ease" }}>
            {o.icon && <Icon name={o.icon} size={16} />}{o.label}
            {o.count != null && <span style={{ fontSize: 11, color: "var(--textMuted)", fontVariantNumeric: "tabular-nums" }}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Pill chip used for picking LPs / companies / filters. */
export function Chip({ active, onClick, children, dot, title, count }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} title={title}
      style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 30, padding: "0 12px", borderRadius: 999, fontFamily: "inherit", fontSize: 13, cursor: "pointer",
        border: `1px solid ${active ? "var(--text)" : "var(--cardBorder)"}`, background: active ? "var(--text)" : "var(--card)", color: active ? "var(--bg)" : "var(--text)",
        fontWeight: active ? 600 : 500, transition: "all 0.15s ease" }}>
      {dot && <span style={{ width: 7, height: 7, borderRadius: 99, background: dot }} />}
      {children}
      {count != null && <span style={{ opacity: 0.7, fontVariantNumeric: "tabular-nums" }}>{count}</span>}
    </button>
  );
}

/** Small outlined tag (sections, report types). */
export const Tag = ({ children }) => (
  <span style={{ display: "inline-block", fontSize: 12, padding: "2px 8px", borderRadius: 4, border: "1px solid var(--cardBorder)", color: "var(--text)", background: "var(--card)", whiteSpace: "nowrap" }}>{children}</span>
);

/** Empty state: one icon, one line, one action. */
export function Empty({ icon, text, hint, action }) {
  return (
    <div data-testid="reporting-empty" style={{ ...hubCard, padding: "40px 20px", display: "grid", justifyItems: "center", gap: 12, textAlign: "center" }}>
      <Icon name={icon} size={32} style={{ color: "var(--textDim)" }} />
      <div style={{ fontSize: 14, color: "var(--textMuted)" }}>{text}</div>
      {hint && <div style={{ fontSize: 13, color: "var(--textDim)", maxWidth: 420, marginTop: -4 }}>{hint}</div>}
      {action}
    </div>
  );
}

/** Toolbar row: left content, spacer, right content. */
export function Toolbar({ left, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      {left}
      <span style={{ flex: 1 }} />
      {right}
    </div>
  );
}

/** KPI card: label, big tabular number, one supporting line. */
export function Kpi({ label, value, sub, icon, badge, onClick }) {
  const Tag2 = onClick ? "button" : "div";
  return (
    <Tag2 type={onClick ? "button" : undefined} onClick={onClick}
      style={{ ...hubCard, padding: "18px 20px", display: "grid", gap: 6, textAlign: "left", fontFamily: "inherit", color: "var(--text)", cursor: onClick ? "pointer" : "default", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 13, color: "var(--textMuted)" }}>{label}</span>
        <span style={{ flex: 1 }} />
        {badge}
        {icon && <Icon name={icon} size={18} style={{ color: "var(--textMuted)" }} />}
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums", lineHeight: 1.15 }}>{value}</div>
      {sub && <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>{sub}</div>}
    </Tag2>
  );
}

// ── Approval as one button ──────────────────────────────────────────────────

/**
 * The next approval step as one button: Submit → Approve. Rejecting, the
 * approver chain, history and scheduling live in the full panel behind a
 * Disclosure.
 */
/** Slide-over for a per-user report's team. Pure UI: the parent passes the
 *  owner, collaborators and the add/remove handlers for its report type. */
export function ReportTeamDrawer({ owner, collaborators = [], canManage, onAdd, onRemove, onClose }) {
  const [email, setEmail] = useState("");
  const add = guard("Invite collaborator", async () => {
    const e = email.trim().toLowerCase();
    if (!e) return;
    await onAdd(e);
    setEmail("");
  }, "Invited");
  const inputStyle = { flex: 1, height: 36, borderRadius: 8, border: "1px solid var(--cardBorder)", background: "var(--inputBg)", color: "var(--text)", padding: "0 12px", fontSize: 13, fontFamily: "inherit" };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 60, display: "flex", justifyContent: "flex-end" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "min(440px, 94vw)", height: "100%", background: "var(--card)", borderLeft: "1px solid var(--cardBorder)", overflow: "auto", padding: 18, display: "grid", gap: 14, alignContent: "start" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Icon name="group" size={18} />
          <span style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", flex: 1 }}>Team</span>
          <Button kind="ghost" icon="close" onClick={onClose} />
        </div>
        <p style={{ fontSize: 12.5, color: "var(--textMuted)", margin: 0 }}>This report is private to its owner. Invite colleagues to view and edit it — your approver can already see it once it's submitted.</p>
        <div>
          <div style={eyebrow}>Owner</div>
          <div style={{ fontSize: 13, color: "var(--text)", marginTop: 4 }}>{owner || "—"}</div>
        </div>
        <div>
          <div style={eyebrow}>Collaborators</div>
          {collaborators.length === 0 && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 4 }}>No collaborators yet.</div>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            {collaborators.map((e) => (
              <span key={e} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 6px 4px 10px", borderRadius: 14, background: "var(--inputBg)", border: "1px solid var(--cardBorder)", fontSize: 12.5, color: "var(--text)" }}>
                {e}
                {canManage && <button type="button" onClick={() => onRemove(e)} title="Remove" style={{ border: "none", background: "none", cursor: "pointer", color: "var(--textMuted)", display: "flex", padding: 0 }}><Icon name="close" size={14} /></button>}
              </span>
            ))}
          </div>
        </div>
        {canManage && (
          <div style={{ display: "flex", gap: 8 }}>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@trium.ng"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} style={inputStyle} />
            <Button kind="primary" icon="person_add" onClick={add}>Invite</Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function useApprovalStep({ subjectType, subjectId, title, approval, canManage }) {
  const create = useMutation(api.approvals.create);
  const submit = useMutation(api.approvals.submit);
  const decide = useMutation(api.approvals.decide);
  const a = approval && !Array.isArray(approval) ? approval : null;
  if (!subjectId || approval === undefined) return null;
  if (!a || a.status === "draft" || a.status === "rejected") {
    if (!canManage) return null;
    return {
      icon: "send", label: a?.status === "rejected" ? "Resubmit" : "Submit for approval",
      run: guard("Submit for approval", async () => {
        const id = a?._id ?? await create({ subjectType, subjectId: String(subjectId), title });
        await submit({ approvalId: id });
      }, "Submitted for approval"),
    };
  }
  if (a.status === "in_review" && a.awaitingMe) {
    return { icon: "check_circle", label: "Approve", run: guard("Approve", () => decide({ approvalId: a._id, decision: "approve" }), "Approved") };
  }
  if (a.status === "in_review") {
    return { icon: "hourglass_top", label: "Awaiting approver", disabled: true, title: `Waiting on ${a.currentApprover === "*" ? "any approver" : a.currentApprover}` };
  }
  return null;
}
