/**
 * Home.jsx — Command Centre (entry page after login)
 * Design: Warm Paper / Charcoal soft-ambient bento · Orange accent · Lato
 *
 * Layout: greeting hero strip with live pulse sentence → count-up KPI row
 * with sparklines → bento grid of navigation cards (two featured
 * double-width cards with live previews + standard cards). The persistent
 * TopNav (rendered by App on every view, including here) carries the menu,
 * admin, theme and sign-out controls.
 */

import React, { useEffect, useState } from "react";
import { STAGES, STAGE_META } from "../constants.js";
import { fmt } from "../utils.js";

const O = "#F97316";

// ── HELPERS ────────────────────────────────────────────────────────────────────

function MIcon({ name, size = 20, fill = false, style }) {
  return (
    <span
      className="material-symbols-outlined"
      style={{ fontSize: size, fontVariationSettings: fill ? "'FILL' 1" : undefined, ...style }}
    >
      {name}
    </span>
  );
}

/** Animated count-up toward a numeric target (ease-out cubic). */
function useCountUp(target, duration = 900) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (typeof target !== "number" || !isFinite(target)) return;
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min((t - t0) / duration, 1);
      setVal(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return typeof target === "number" && isFinite(target) ? val : target;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** Decorative sparkline used in the KPI tiles. */
function Sparkline({ d }) {
  return (
    <svg width="60" height="24" viewBox="0 0 60 24" style={{ opacity: 0.55, flexShrink: 0 }}>
      <path d={d} fill="none" stroke={O} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ── KPI TILE ───────────────────────────────────────────────────────────────────
function KpiTile({ label, icon, value, display, accent, badge, spark, onClick, delay }) {
  const [hov, setHov] = useState(false);
  const counted = useCountUp(value);
  return (
    <div
      className="rise-in"
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        animationDelay: `${delay}ms`,
        background: "var(--card)",
        borderRadius: 16,
        padding: "18px 20px",
        boxShadow: hov ? "var(--cardShadowHover)" : "var(--cardShadow)",
        transform: hov ? "translateY(-4px)" : "translateY(0)",
        transition: "all 0.2s ease",
        cursor: onClick ? "pointer" : "default",
        minHeight: 118,
        display: "flex", flexDirection: "column", justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <span style={{
          fontSize: 10, fontWeight: 700, color: "var(--textMuted)",
          textTransform: "uppercase", letterSpacing: "1px",
        }}>{label}</span>
        <MIcon name={icon} size={19} style={{ color: accent || "var(--textDim)", opacity: 0.7 }} />
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
        <span className="font-display" style={{
          fontSize: 30, fontWeight: 800, lineHeight: 1,
          color: accent || "var(--text)",
        }}>
          {display ? display(counted) : counted}
        </span>
        {badge ? (
          <span style={{
            fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.5px",
            background: badge.bg, color: badge.color,
            borderRadius: 20, padding: "3px 9px", whiteSpace: "nowrap",
          }}>{badge.text}</span>
        ) : spark ? (
          <Sparkline d={spark} />
        ) : null}
      </div>
    </div>
  );
}

// ── NAV CARD (standard bento) ──────────────────────────────────────────────────
function NavCard({ item, onNav, delay }) {
  const [hov, setHov] = useState(false);
  const special = !!item.special;
  return (
    <div
      className="rise-in"
      onClick={() => onNav(item.id)}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        animationDelay: `${delay}ms`,
        background: special ? "var(--accentBg)" : "var(--card)",
        borderRadius: 16,
        padding: "18px 20px",
        boxShadow: hov ? "var(--cardShadowHover)" : "var(--cardShadowSm)",
        transform: hov ? "translateY(-4px)" : "translateY(0)",
        transition: "all 0.2s ease",
        cursor: "pointer",
        display: "flex", flexDirection: "column",
        minHeight: 128,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
        <div style={{
          width: 38, height: 38, borderRadius: "50%",
          background: special ? "var(--accent)" : (item.color || O) + "14",
          color: special ? "#fff" : item.color || O,
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <MIcon name={item.icon} size={19} fill={special} />
        </div>
        {item.badge > 0 ? (
          <span style={{
            fontSize: 10, fontWeight: 800, color: "#fff",
            background: item.color || O, borderRadius: 20, padding: "2px 9px",
          }}>{item.badge}</span>
        ) : (
          <MIcon name="arrow_forward" size={17} style={{
            color: item.color || O,
            opacity: hov ? 1 : 0,
            transform: hov ? "translateX(2px)" : "translateX(-2px)",
            transition: "all 0.2s ease",
          }} />
        )}
      </div>
      <div style={{
        fontSize: 14.5, fontWeight: 800, color: "var(--text)", marginBottom: 3,
        display: "flex", alignItems: "center", gap: 5,
      }}>
        {item.label}
        {special && <MIcon name="auto_awesome" size={13} style={{ color: O }} />}
      </div>
      <div style={{ fontSize: 11.5, color: "var(--textMuted)", lineHeight: 1.45 }}>{item.desc}</div>
    </div>
  );
}

// ── ROOT ───────────────────────────────────────────────────────────────────────
export default function Home({
  portfolio, bank, services, decisions, actions,
  investors, engagements, fundraising,
  isAdmin, isMobile, bp,
  onNav, onImportSheets, importingSheets, importMsg,
}) {
  const isTablet = bp === "tablet";

  // Live stats
  const totalDeployed    = portfolio.reduce((s, p) => s + (p.capitalDeployed || 0), 0);
  const isSunset         = (p) => (p.phase || "").toLowerCase() === "sunsetted";
  const activeList       = portfolio.filter((p) => !isSunset(p));
  const redList          = activeList.filter((p) => p.rag === "Red");
  const pendingAssess    = portfolio.filter((p) => p.assessmentStatus !== "assessed").length;
  const overdueActions   = (actions || []).filter((a) => a.status !== "Closed" && a.dueDate && new Date(a.dueDate) < new Date()).length;
  const pendingDecisions = (decisions || []).filter((d) => d.status === "Pending").length;

  const stageCounts = STAGES.map((s) => ({
    stage: s,
    meta: STAGE_META[s],
    count: portfolio.filter((p) => p.stage === s).length,
  })).filter((x) => x.count > 0);

  const smallCards = [
    { id: "bank_view",   icon: "lightbulb",   label: "Idea Bank",       desc: `${bank.length} concepts in the pipeline`,                 color: "#BA7517", badge: 0 },
    { id: "assess",      icon: "fact_check",  label: "TriumAssess",     desc: "Score and evaluate pending ideas",                        color: O,         badge: pendingAssess },
    { id: "financials",  icon: "account_balance_wallet", label: "Financials", desc: `${totalDeployed ? fmt(totalDeployed) : "—"} deployed to date`, color: "#1B6FC8", badge: 0 },
    { id: "mpr",         icon: "grid_view",   label: "Single View",     desc: "Boardroom presentation mode",                             color: "#12A67A", badge: 0 },
    { id: "ask",         icon: "smart_toy",   label: "AI Ask",          desc: "Ask questions about the portfolio",                       color: O,         badge: 0, special: true },
    { id: "investors",   icon: "groups",      label: "Investors",       desc: `${(investors || []).length} LPs and contacts`,            color: "#6B56E8", badge: 0 },
    { id: "intake",      icon: "add_circle",  label: "Idea Intake",     desc: "Submit a new venture idea",                               color: O,         badge: 0 },
    { id: "services",    icon: "handshake",   label: "Services",        desc: `${(services || []).length} client engagements`,           color: "#1B6FC8", badge: 0 },
    { id: "decisions",   icon: "flag",        label: "Decisions",       desc: "Open decisions and action items",                         color: "#1B6FC8", badge: pendingDecisions },
    { id: "report",      icon: "description", label: "Monthly Report",  desc: "Board-ready exports",                                     color: "#12A67A", badge: 0 },
    { id: "engagements", icon: "event",       label: "Engagements",     desc: `${(engagements || []).filter((e) => e.status === "Pending").length} pending meetings`, color: "#6B56E8", badge: 0 },
    { id: "fundraising", icon: "trending_up", label: "Fundraising",     desc: `${(fundraising || []).filter((f) => f.status === "Active").length} active raises`,     color: "#6B56E8", badge: 0 },
    ...(isAdmin ? [
      { id: "team",     icon: "admin_panel_settings", label: "Team Access",      desc: "Users and permissions",            color: "#64748B", badge: 0 },
      { id: "config",   icon: "settings",             label: "Display Settings", desc: "Stage labels, colors and UI text", color: "#64748B", badge: 0 },
      { id: "activity", icon: "monitoring",           label: "Activity",         desc: "Who's using Vanta and what they touch", color: "#64748B", badge: 0 },
      { id: "crm",      icon: "checklist",            label: "CRM Framework",    desc: "Platform evaluation scorecard",    color: "#64748B", badge: 0 },
    ] : []),
  ];

  const pad = isMobile ? "18px 16px 40px" : "26px 40px 56px";

  return (
    <div style={{ minHeight: "calc(100vh - 56px)", background: "var(--bg)", fontFamily: "'Lato',sans-serif" }}>
      <div style={{ maxWidth: 1360, margin: "0 auto", padding: pad }}>

        {/* ── Hero strip ── */}
        <div
          className="rise-in"
          style={{
            display: "flex", flexWrap: "wrap", gap: 16,
            alignItems: "flex-end", justifyContent: "space-between",
            paddingBottom: 22, marginBottom: 22,
            borderBottom: "1px solid var(--cardBorder)",
          }}
        >
          <div>
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: "var(--accentBg)", borderRadius: 20,
              padding: "4px 12px", marginBottom: 12,
            }}>
              <MIcon name="calendar_today" size={13} style={{ color: O }} />
              <span style={{ fontSize: 10, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "1.2px" }}>
                {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
              </span>
            </div>
            <h1 className="font-display" style={{
              fontSize: isMobile ? 30 : 42, fontWeight: 800,
              color: "var(--text)", margin: 0, lineHeight: 1.08,
            }}>
              {greeting()}, Trium
            </h1>
          </div>

          {/* Pulse sentence */}
          <div style={{
            background: "var(--card)", borderRadius: 14,
            boxShadow: "var(--cardShadowSm)",
            padding: "13px 18px",
            display: "flex", alignItems: "center", gap: 12,
            maxWidth: 460,
          }}>
            <span className="pulse-dot" style={{ background: redList.length > 0 ? "var(--red)" : "var(--green)" }} />
            <span style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5 }}>
              {redList.length > 0
                ? <><b style={{ color: "var(--red)" }}>{redList.length} red flag{redList.length > 1 ? "s" : ""}</b> need attention</>
                : <b style={{ color: "var(--green)" }}>Portfolio healthy</b>}
              {" · "}
              <b style={{ color: O }}>{pendingAssess} idea{pendingAssess === 1 ? "" : "s"}</b> awaiting assessment
              {overdueActions > 0 && <> · <b style={{ color: "var(--gold)" }}>{overdueActions} overdue action{overdueActions > 1 ? "s" : ""}</b></>}
            </span>
          </div>
        </div>

        {/* ── KPI row ── */}
        <div style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)",
          gap: 16, marginBottom: 24,
        }}>
          <KpiTile
            label="Total Initiatives" icon="cases" value={portfolio.length}
            spark="M0 20 Q 10 10, 20 15 T 40 5 T 60 2"
            onClick={() => onNav("dashboard")} delay={40}
          />
          <KpiTile
            label="Capital Deployed" icon="account_balance" value={totalDeployed}
            display={(v) => (totalDeployed ? fmt(v) : "—")}
            spark="M0 24 Q 15 15, 30 18 T 60 4"
            onClick={() => onNav("financials")} delay={80}
          />
          <KpiTile
            label="Red Flags" icon="warning" value={redList.length}
            accent={redList.length > 0 ? "var(--red)" : "var(--green)"}
            badge={redList.length > 0
              ? { text: "needs review", bg: "var(--redBg)", color: "var(--red)" }
              : { text: "all clear", bg: "var(--greenBg)", color: "var(--green)" }}
            onClick={() => onNav("risk")} delay={120}
          />
          <KpiTile
            label="Pending Assess" icon="rule" value={pendingAssess}
            accent={pendingAssess > 0 ? "var(--gold)" : undefined}
            badge={pendingAssess > 0 ? { text: "in queue", bg: "var(--goldBg)", color: "var(--gold)" } : undefined}
            spark={pendingAssess > 0 ? undefined : "M0 12 L 60 12"}
            onClick={() => onNav("assess")} delay={160}
          />
        </div>

        {/* ── Bento grid ── */}
        <div style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : isTablet ? "repeat(2,1fr)" : "repeat(4,1fr)",
          gap: 16,
        }}>

          {/* Featured: Portfolio (double width) */}
          <div
            className="rise-in"
            onClick={() => onNav("dashboard")}
            style={{
              animationDelay: "200ms",
              gridColumn: isMobile ? "auto" : "span 2",
              background: "var(--card)", borderRadius: 16,
              boxShadow: "var(--cardShadow)",
              padding: "20px 22px",
              cursor: "pointer",
              display: "flex", flexDirection: "column",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.boxShadow = "var(--cardShadowHover)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "var(--cardShadow)"; }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 38, height: 38, borderRadius: "50%",
                background: "var(--accentBg)", color: O,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}><MIcon name="workspaces" size={19} fill /></div>
              <span className="font-display" style={{ fontSize: 18, fontWeight: 800, color: "var(--text)" }}>Portfolio</span>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 18 }}>
              Active initiatives, latest updates and stage distribution.
            </div>

            <div style={{ marginTop: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, fontWeight: 700, color: "var(--textDim)", textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 7 }}>
                <span>Stage distribution</span>
                <span>{portfolio.length} total</span>
              </div>
              <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden", gap: 2, marginBottom: 8 }}>
                {stageCounts.map(({ stage, meta, count }) => (
                  <div
                    key={stage}
                    title={`${stage}: ${count}`}
                    style={{ width: `${(count / (portfolio.length || 1)) * 100}%`, background: meta.color, transition: "width 0.6s ease" }}
                  />
                ))}
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {stageCounts.map(({ stage, meta, count }) => (
                  <span key={stage} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, color: "var(--textMuted)" }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: meta.color }} />
                    {meta.short} <b style={{ color: "var(--text)" }}>{count}</b>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Featured: Risk Radar (double width) */}
          <div
            className="rise-in"
            onClick={() => onNav("risk")}
            style={{
              animationDelay: "240ms",
              gridColumn: isMobile ? "auto" : "span 2",
              background: "var(--card)", borderRadius: 16,
              boxShadow: "var(--cardShadow)",
              padding: "20px 22px",
              cursor: "pointer",
              display: "flex", flexDirection: "column",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.boxShadow = "var(--cardShadowHover)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "var(--cardShadow)"; }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 38, height: 38, borderRadius: "50%",
                  background: "var(--redBg)", color: "var(--red)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}><MIcon name="radar" size={19} fill /></div>
                <span className="font-display" style={{ fontSize: 18, fontWeight: 800, color: "var(--text)" }}>Risk Radar</span>
              </div>
              {(redList.length + overdueActions) > 0 && (
                <span style={{
                  fontSize: 10, fontWeight: 800, color: "#fff", background: "var(--red)",
                  borderRadius: 20, padding: "3px 10px", letterSpacing: "0.6px",
                }}>{redList.length + overdueActions} ALERTS</span>
              )}
            </div>

            {redList.length === 0 ? (
              <div style={{
                flex: 1, display: "flex", alignItems: "center", gap: 10,
                fontSize: 12.5, color: "var(--textMuted)",
              }}>
                <MIcon name="check_circle" size={20} style={{ color: "var(--green)" }} />
                No red-flag initiatives right now.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                {redList.slice(0, 2).map((p) => (
                  <div key={p.id} style={{
                    display: "flex", alignItems: "center", gap: 10,
                    background: "var(--redBg)", borderRadius: 12,
                    padding: "10px 13px",
                  }}>
                    <MIcon name="trending_down" size={17} style={{ color: "var(--red)" }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--textMuted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {p.ragDriver || p.nextStep || "Red RAG status"}
                      </div>
                    </div>
                  </div>
                ))}
                {redList.length > 2 && (
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--red)" }}>
                    +{redList.length - 2} more in Risk Radar →
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Standard nav cards */}
          {smallCards.map((item, i) => (
            <NavCard key={item.id} item={item} onNav={onNav} delay={280 + i * 35} />
          ))}
        </div>

        {/* ── Admin: data administration (deliberately subdued) ── */}
        {isAdmin && onImportSheets && (
          <div style={{
            marginTop: 28,
            border: "1.5px dashed var(--inputBorder)",
            borderRadius: 14,
            padding: "13px 18px",
            display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap",
            opacity: 0.85,
          }}>
            <MIcon name="database" size={18} style={{ color: "var(--textDim)", flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 240 }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.8px" }}>
                Data administration
              </div>
              <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 2, lineHeight: 1.5 }}>
                Re-import the portfolio from Google Sheets. This <b>replaces all initiative data</b> currently in Vanta.
              </div>
            </div>
            {importMsg && (
              <span style={{ fontSize: 11, color: importMsg.startsWith("✓") ? "var(--green)" : "var(--red)", maxWidth: 260 }}>
                {importMsg}
              </span>
            )}
            <button
              onClick={() => {
                const ok = window.confirm(
                  "⚠️ WARNING — Re-sync from Google Sheets\n\n" +
                  "This will REPLACE all portfolio data in Vanta with the current contents of the Google Sheet.\n\n" +
                  "Any edits made directly in Vanta since the last sync may be overwritten. This cannot be undone.\n\n" +
                  "Do you really want to continue?"
                );
                if (ok) onImportSheets();
              }}
              disabled={importingSheets}
              style={{
                background: "transparent",
                color: "var(--textMuted)",
                border: "1px solid var(--inputBorder)",
                borderRadius: 9, padding: "7px 16px",
                fontSize: 11.5, fontWeight: 700,
                cursor: importingSheets ? "default" : "pointer",
                fontFamily: "inherit",
                opacity: importingSheets ? 0.5 : 1,
                display: "inline-flex", alignItems: "center", gap: 6,
              }}
            >
              <MIcon name="sync" size={15} />
              {importingSheets ? "Syncing…" : "Re-sync from Sheets"}
            </button>
          </div>
        )}

        {/* ── Footer ── */}
        <div style={{
          marginTop: 40, paddingTop: 16,
          borderTop: "1px solid var(--cardBorder)",
          display: "flex", justifyContent: "space-between", alignItems: "center",
          flexWrap: "wrap", gap: 8,
        }}>
          <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "1px", color: "var(--textDim)", textTransform: "uppercase" }}>
            <span style={{ color: O }}>Vanta</span> · Trium Limited · {portfolio.length} initiatives
          </span>
          <span style={{ fontSize: 10.5, color: "var(--textDim)" }}>
            © {new Date().getFullYear()} Trium Limited · Confidential
          </span>
        </div>
      </div>
    </div>
  );
}
