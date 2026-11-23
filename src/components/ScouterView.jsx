/**
 * ScouterView.jsx — Vanta Intelligence Radar
 *
 * Two-layer scouting pipeline for Trium Limited.
 * Layer 1: Scrape curated sources → articles/signals, classified by route.
 * Layer 2: Screen articles → preliminary viability-assessed venture ideas.
 */

import React, { useState, useMemo } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { roleHasPermission } from "../../convex/permissionCatalog";
import { btn, card, cardSm, IS, lbl, statCard } from "../styles.js";
import { guard, toastSuccess } from "../toast.js";
import StatusChip from "./StatusChip.jsx";

/* ── Constants ───────────────────────────────────────────────────────────── */

const TABS = [
  { id: "dashboard",   label: "Dashboard",          icon: "dashboard" },
  { id: "emerging",    label: "Emerging Tech",       icon: "bolt" },
  { id: "regulatory",  label: "Nigerian Regulatory", icon: "gavel" },
  { id: "global",      label: "Global Signals",      icon: "public" },
  { id: "ideas",       label: "Screened Ideas",      icon: "lightbulb" },
  { id: "duplicates",  label: "Duplicates",          icon: "content_copy" },
  { id: "emails",      label: "Email Queue",         icon: "mail" },
  { id: "runs",        label: "Run History",         icon: "history" },
  { id: "archive",     label: "Archive",             icon: "inventory_2" },
  { id: "sources",     label: "Sources",             icon: "rss_feed" },
];

const ROUTE_FOR_TAB = { emerging: "emerging_tech", regulatory: "nigerian_regulatory", global: "global" };

const TIME_FILTERS = [
  { id: "all", label: "All Time" }, { id: "24h", label: "24 hours" },
  { id: "7d", label: "7 days" }, { id: "30d", label: "30 days" },
];

const SECTOR_OPTIONS = [
  "Fintech", "Healthtech", "Agritech", "Edtech", "Logistics", "Energy",
  "AI/ML", "SaaS", "E-commerce", "InsurTech", "GovTech", "RegTech", "Other",
];

const ROUTE_OPTIONS = [
  { id: "", label: "All Routes" },
  { id: "emerging_tech", label: "Emerging Tech" },
  { id: "nigerian_regulatory", label: "Nigerian Regulatory" },
  { id: "global", label: "Global Signals" },
];

const PAGE_SIZE = 10;

/* ── Helpers ──────────────────────────────────────────────────────────────── */

const prelimColor = (s) => ({
  passed: "#10b981", failed: "#ef4444", pending: "#f59e0b", promoted: "#6366f1",
}[s] ?? "var(--textMuted)");

const queueLabel = (s) => ({
  scouter_queue: "In Queue", moved_to_assessment: "Moved", dismissed: "Dismissed",
}[s] ?? s);

const routeLabel = (r) => ({
  emerging_tech: "Emerging Tech", nigerian_regulatory: "Nigerian Regulatory", global: "Global Signals",
}[r] ?? "");

const routeColor = (r) => ({
  emerging_tech: "#3b82f6", nigerian_regulatory: "#ef4444", global: "#10b981",
}[r] ?? "var(--textMuted)");

function timeAgo(ts) {
  if (!ts) return "";
  const d = Date.now() - ts;
  if (d < 60_000) return "just now";
  if (d < 3_600_000) return Math.floor(d / 60_000) + "m ago";
  if (d < 86_400_000) return Math.floor(d / 3_600_000) + "h ago";
  return Math.floor(d / 86_400_000) + "d ago";
}

function withinTime(ts, filter) {
  if (filter === "all" || !ts) return true;
  const ms = { "24h": 86_400_000, "7d": 604_800_000, "30d": 2_592_000_000 }[filter] ?? Infinity;
  return Date.now() - ts < ms;
}

const dd = {
  ...IS, width: "auto", padding: "7px 30px 7px 12px", fontSize: 13,
  appearance: "none", WebkitAppearance: "none",
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M3 5l3 3 3-3' fill='none' stroke='%23999' stroke-width='1.5'/%3E%3C/svg%3E")`,
  backgroundRepeat: "no-repeat", backgroundPosition: "right 10px center",
  cursor: "pointer", minWidth: 130,
};

/* ── Pagination ──────────────────────────────────────────────────────────── */

function Paginator({ page, setPage, totalItems, pageSize = PAGE_SIZE }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;
  const start = page * pageSize + 1;
  const end = Math.min((page + 1) * pageSize, totalItems);
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 20, padding: "12px 0" }}>
      <button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0}
        style={{ ...btn(false, false, true), padding: "6px 14px", fontSize: 12 }}>
        <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "middle" }}>chevron_left</span> Previous
      </button>
      <span style={{ fontSize: 13, color: "var(--textMuted)" }}>
        {start}&ndash;{end} of {totalItems}
      </span>
      <button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1}
        style={{ ...btn(false, false, true), padding: "6px 14px", fontSize: 12 }}>
        Next <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "middle" }}>chevron_right</span>
      </button>
    </div>
  );
}

/* ── Sub-tab bar ─────────────────────────────────────────────────────────── */

function SubTabs({ tabs, active, onChange }) {
  return (
    <div style={{ display: "flex", gap: 0, marginBottom: 20, borderBottom: "1px solid var(--cardBorder)" }}>
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} style={{
          ...btn(false, false, true), background: "transparent", border: "none",
          borderBottom: active === t.id ? `2px solid ${t.color || "var(--brand)"}` : "2px solid transparent",
          color: active === t.id ? (t.color || "var(--brand)") : "var(--textMuted)",
          fontWeight: active === t.id ? 600 : 400, padding: "10px 20px",
          borderRadius: 0, fontSize: 13, display: "flex", alignItems: "center", gap: 6,
        }}>
          <span className="material-symbols-outlined" style={{ fontSize: 16, color: active === t.id ? (t.color || "var(--brand)") : "var(--textMuted)" }}>{t.icon}</span>
          {t.label}
          {t.count != null && (
            <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 8, background: active === t.id ? (t.color || "var(--brand)") : "var(--cardBorder)", color: active === t.id ? "#fff" : "var(--textMuted)", minWidth: 18, textAlign: "center" }}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ── Main component ──────────────────────────────────────────────────────── */

export default function ScouterView({ isMobile = false }) {
  const [tab, setTab] = useState("dashboard");
  const [timeFilter, setTimeFilter] = useState("all");
  const [sectorFilter, setSectorFilter] = useState(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [scoutPrompt, setScoutPrompt] = useState("");
  const [selectedIdea, setSelectedIdea] = useState(null);
  const [compareIdea, setCompareIdea] = useState(null);

  const me = useQuery(api.userRoles.getCurrentRole);
  const canManage = roleHasPermission(me?.role, me?.permissions, "scouter.manage", me?.isAssessor);

  const artStats = useQuery(api.scouter.articleStats);
  const ideaStatsQ = useQuery(api.scouter.ideaStats);
  const sourceCount = useQuery(api.scouter.sourceCount);
  const runs = useQuery(api.scouter.listRuns, {});

  const routeKey = ROUTE_FOR_TAB[tab];
  const isArticleTab = !!routeKey;
  const isArchiveTab = tab === "archive";

  const articles = useQuery(
    api.scouter.listArticles,
    isArticleTab ? { route: routeKey, status: "active", sector: sectorFilter ?? undefined } :
    isArchiveTab ? { status: "archived", sector: sectorFilter ?? undefined } : "skip"
  );
  const queue = useQuery(api.scouter.listQueue, tab === "ideas" ? {} : "skip");
  const sources = useQuery(api.scouter.listSources, tab === "sources" ? {} : "skip");
  const duplicates = useQuery(api.scouter.listDuplicates, tab === "duplicates" ? {} : "skip");
  const emailQueue = useQuery(api.scouter.listEmailQueue, tab === "emails" ? {} : "skip");

  const startScout = useAction(api.scouter.startScout);
  const startBothGroups = useAction(api.scouter.startBothGroups);
  const screenArticles = useAction(api.scouter.screenArticles);
  const moveToAssessment = useMutation(api.scouter.moveToAssessment);
  const dismissIdea = useMutation(api.scouter.dismissIdea);
  const promoteIdea = useMutation(api.scouter.promoteIdea);
  const clearDuplicate = useMutation(api.scouter.clearDuplicate);
  const archiveArticle = useMutation(api.scouter.archiveArticle);
  const addSource = useMutation(api.scouter.addSource);
  const toggleSource = useMutation(api.scouter.toggleSource);
  const removeSource = useMutation(api.scouter.removeSource);
  const seedSourcesMut = useMutation(api.scouter.seedSources);
  const sendDigest = useAction(api.scouter.sendDigestEmail);
  const previewDigest = useAction(api.scouter.previewDigestEmail);
  const [previewHtml, setPreviewHtml] = useState(null);

  const filteredArticles = useMemo(() => {
    if (!articles) return [];
    let r = articles;
    if (timeFilter !== "all") r = r.filter((a) => withinTime(a.scrapedAt, timeFilter));
    if (search) { const q = search.toLowerCase(); r = r.filter((a) => a.title?.toLowerCase().includes(q) || a.summary?.toLowerCase().includes(q) || a.sourceName?.toLowerCase().includes(q)); }
    return r;
  }, [articles, timeFilter, search]);

  const filteredIdeas = useMemo(() => {
    if (!queue) return [];
    let r = queue;
    if (timeFilter !== "all") r = r.filter((i) => withinTime(i.createdAt, timeFilter));
    if (search) { const q = search.toLowerCase(); r = r.filter((i) => i.ideaName?.toLowerCase().includes(q) || i.description?.toLowerCase().includes(q)); }
    return r;
  }, [queue, timeFilter, search]);

  const act = async (fn, msg) => { setBusy(true); try { await guard(fn); if (msg) toastSuccess(msg); } finally { setBusy(false); } };

  const pad = isMobile ? 12 : 24;

  return (
    <div style={{ padding: pad, maxWidth: 1200 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 28, color: "var(--brand)" }}>radar</span>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--text)" }}>Intelligence Radar</h2>
            <p style={{ margin: 0, fontSize: 12, color: "var(--textMuted)" }}>24/7 autonomous web intelligence for Trium&rsquo;s venture pipeline</p>
          </div>
        </div>
        {canManage && (
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => act(startBothGroups({}), "Scraping all routes")} disabled={busy} style={{ ...btn(), background: "var(--brand)", color: "#fff", padding: "8px 16px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "middle", marginRight: 4 }}>download</span>
              Scrape All
            </button>
            <button onClick={() => act(screenArticles({ prompt: scoutPrompt || undefined }), "Screening articles")} disabled={busy} style={{ ...btn(true), padding: "8px 16px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "middle", marginRight: 4 }}>auto_awesome</span>
              Screen Articles
            </button>
          </div>
        )}
      </div>

      {/* Tab strip */}
      <div style={{ display: "flex", gap: 2, marginBottom: 24, overflowX: "auto", borderBottom: "1px solid var(--cardBorder)" }}>
        {TABS.map((t) => {
          const count = t.id === "emerging" ? artStats?.emerging : t.id === "regulatory" ? artStats?.regulatory
            : t.id === "global" ? artStats?.global : t.id === "ideas" ? ideaStatsQ?.total
            : t.id === "sources" ? sourceCount?.total : t.id === "runs" ? (runs?.length ?? null)
            : t.id === "duplicates" ? (duplicates?.length ?? null) : t.id === "dashboard" ? artStats?.total : null;
          return (
            <button key={t.id} onClick={() => { setTab(t.id); setSearch(""); setSectorFilter(null); setTimeFilter("all"); }} style={{
              ...btn(false, false, true), background: "transparent", border: "none",
              borderBottom: tab === t.id ? "2px solid var(--brand)" : "2px solid transparent",
              color: tab === t.id ? "var(--brand)" : "var(--textMuted)",
              fontWeight: tab === t.id ? 600 : 400, padding: isMobile ? "8px 10px" : "10px 14px",
              borderRadius: 0, fontSize: 13, whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 5,
            }}>
              <span className="material-symbols-outlined" style={{ fontSize: 17 }}>{t.icon}</span>
              {!isMobile && t.label}
              {count != null && count > 0 && (
                <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 8, background: tab === t.id ? "var(--brand)" : "var(--cardBorder)", color: tab === t.id ? "#fff" : "var(--textMuted)", minWidth: 18, textAlign: "center" }}>{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {tab === "dashboard" && <DashboardTab artStats={artStats} ideaStats={ideaStatsQ} sourceCount={sourceCount} runs={runs} canManage={canManage} busy={busy} scoutPrompt={scoutPrompt} setScoutPrompt={setScoutPrompt} setTab={setTab} onScreen={() => act(screenArticles({ prompt: scoutPrompt || undefined }), "Screening")} />}

      {(isArticleTab || isArchiveTab) && (
        <ArticlesPanel articles={filteredArticles} isArchive={isArchiveTab}
          timeFilter={timeFilter} setTimeFilter={setTimeFilter}
          sectorFilter={sectorFilter} setSectorFilter={setSectorFilter}
          search={search} setSearch={setSearch}
          canManage={canManage} busy={busy}
          onArchive={(id) => act(archiveArticle({ id }), "Archived")}
          onScrapeRoute={(g) => act(startScout({ group: g }), "Scraping " + g.replace(/_/g, " "))}
          routeKey={routeKey} />
      )}

      {tab === "ideas" && (
        <IdeasPanel ideas={filteredIdeas} timeFilter={timeFilter} setTimeFilter={setTimeFilter}
          search={search} setSearch={setSearch}
          canManage={canManage} busy={busy}
          onMove={(id) => act(moveToAssessment({ id }), "Moved to Assessment")}
          onDismiss={(id) => act(dismissIdea({ id }), "Dismissed")}
          onPromote={(id) => act(promoteIdea({ id }), "Promoted")}
          onSelectIdea={setSelectedIdea} ideaStats={ideaStatsQ} />
      )}

      {tab === "duplicates" && (
        <DuplicatesPanel duplicates={duplicates} canManage={canManage} busy={busy}
          onClearDuplicate={(id) => act(clearDuplicate({ id }), "Duplicate flag removed")}
          onDismiss={(id) => act(dismissIdea({ id }), "Dismissed")}
          onSelectIdea={setSelectedIdea} onCompare={setCompareIdea} />
      )}

      {tab === "emails" && <EmailQueuePanel emailQueue={emailQueue} onSelectIdea={setSelectedIdea} canManage={canManage} busy={busy} onSendDigest={() => act(sendDigest({}), "Digest email sent")} onPreview={async () => { setBusy(true); try { const r = await previewDigest({}); setPreviewHtml(r.html); } catch (e) { alert(e.message || "Preview failed"); } finally { setBusy(false); } }} />}

      {tab === "runs" && <RunsPanel runs={runs} />}

      {tab === "sources" && (
        <SourcesPanel sources={sources} sourceCount={sourceCount} canManage={canManage}
          addSource={addSource} toggleSource={toggleSource} removeSource={removeSource}
          seedSources={seedSourcesMut} />
      )}

      {/* Idea detail side panel */}
      {selectedIdea && (
        <IdeaDetailModal idea={selectedIdea} onClose={() => setSelectedIdea(null)}
          canManage={canManage} busy={busy}
          onMove={(id) => act(moveToAssessment({ id }), "Moved")}
          onDismiss={(id) => act(dismissIdea({ id }), "Dismissed")}
          onPromote={(id) => act(promoteIdea({ id }), "Promoted")} />
      )}

      {/* Compare side panel */}
      {compareIdea && <CompareModal idea={compareIdea} onClose={() => setCompareIdea(null)} />}

      {/* Email preview modal */}
      {previewHtml && (
        <div onClick={() => setPreviewHtml(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 700, maxHeight: "90vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 24px 64px rgba(0,0,0,.25)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 24px", borderBottom: "1px solid #eee" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 20, color: "#F97316" }}>preview</span>
                <strong style={{ fontSize: 15 }}>Email Preview</strong>
              </div>
              <button onClick={() => setPreviewHtml(null)} style={{ ...btn(false, false, true), padding: "4px 8px" }}>
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
              </button>
            </div>
            <iframe srcDoc={previewHtml} title="Email Preview" style={{ flex: 1, border: "none", minHeight: 500 }} sandbox="" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Dashboard ───────────────────────────────────────────────────────────── */

function DashboardTab({ artStats, ideaStats, sourceCount, runs, canManage, busy, scoutPrompt, setScoutPrompt, setTab, onScreen }) {
  const lastRun = runs?.[0];
  const totalRuns = runs?.length ?? 0;
  const doneRuns = runs?.filter((r) => r.status === "done").length ?? 0;
  const failedRuns = runs?.filter((r) => r.status === "failed").length ?? 0;
  const totalArticlesScraped = runs?.reduce((s, r) => s + (r.articlesFound ?? 0), 0) ?? 0;
  const totalIdeasGenerated = runs?.reduce((s, r) => s + (r.ideasFound ?? 0), 0) ?? 0;

  return (
    <>
      {/* Stat cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: 12, marginBottom: 28 }}>
        {[
          { label: "Active Feeds", value: sourceCount?.enabled ?? 0, icon: "rss_feed", color: "var(--brand)" },
          { label: "Articles (24h)", value: artStats?.ingested24h ?? 0, icon: "article", color: "#3b82f6" },
          { label: "Total Articles", value: artStats?.total ?? 0, icon: "library_books", color: "#8b5cf6" },
          { label: "Ideas Surfaced", value: ideaStats?.total ?? 0, icon: "lightbulb", color: "#f59e0b" },
          { label: "Ideas Passed", value: ideaStats?.passed ?? 0, icon: "check_circle", color: "#10b981" },
          { label: "In Queue", value: ideaStats?.inQueue ?? 0, icon: "hourglass_top", color: "#6366f1" },
        ].map((s) => (
          <div key={s.label} style={statCard()}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 20, color: s.color }}>{s.icon}</span>
              <span style={{ fontSize: 11, color: "var(--textMuted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>{s.label}</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: "var(--text)" }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Route breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 28 }}>
        {[
          { label: "Emerging Tech", articles: artStats?.emerging ?? 0, ideas: ideaStats?.emergingIdeas ?? 0, icon: "bolt", color: "#3b82f6", tab: "emerging" },
          { label: "Nigerian Regulatory", articles: artStats?.regulatory ?? 0, ideas: ideaStats?.regulatoryIdeas ?? 0, icon: "gavel", color: "#ef4444", tab: "regulatory" },
          { label: "Global Signals", articles: artStats?.global ?? 0, ideas: ideaStats?.globalIdeas ?? 0, icon: "public", color: "#10b981", tab: "global" },
        ].map((r) => (
          <button key={r.label} onClick={() => setTab(r.tab)} style={{ ...statCard(), cursor: "pointer", border: "none", textAlign: "left", width: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 22, color: r.color }}>{r.icon}</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{r.label}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
              <div>
                <div style={{ fontSize: 24, fontWeight: 700, color: r.color }}>{r.articles}</div>
                <div style={{ fontSize: 12, color: "var(--textMuted)" }}>articles</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 20, fontWeight: 700, color: "var(--text)" }}>{r.ideas}</div>
                <div style={{ fontSize: 12, color: "var(--textMuted)" }}>ideas</div>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Pipeline status */}
      <div style={{ ...card, marginBottom: 28, border: "1px solid var(--brand)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#10b981", boxShadow: "0 0 8px #10b98180" }} />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>Autonomous Scouting Active</div>
              <div style={{ fontSize: 12, color: "var(--textMuted)" }}>Scrapes every 4h &middot; Screens every 6h &middot; Auto-archives after 30d</div>
            </div>
          </div>
          <span style={{ fontSize: 11, padding: "4px 10px", borderRadius: 10, background: "#10b98118", color: "#10b981", fontWeight: 600 }}>Scrape &rarr; Summarize &rarr; Assess &rarr; Notify</span>
        </div>
      </div>

      {/* Activity summary — redesigned */}
      <div style={{ ...card, marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--brand)" }}>monitoring</span>
            <span style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>Pipeline Performance</span>
          </div>
          {lastRun && (
            <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Last run: {timeAgo(lastRun.startedAt)}</span>
          )}
        </div>

        {/* Key metrics row */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 1, background: "var(--cardBorder)", borderRadius: 10, overflow: "hidden", marginBottom: 20 }}>
          {[
            { label: "Total Runs", value: totalRuns, sub: `${doneRuns} successful, ${failedRuns} failed` },
            { label: "Articles Scraped", value: totalArticlesScraped, sub: `${artStats?.ingested24h ?? 0} in last 24h` },
            { label: "Ideas Generated", value: totalIdeasGenerated, sub: `${ideaStats?.passed ?? 0} passed viability` },
            { label: "Conversion Rate", value: totalArticlesScraped > 0 ? Math.round((totalIdeasGenerated / totalArticlesScraped) * 100) + "%" : "—", sub: "Articles to ideas" },
          ].map((m) => (
            <div key={m.label} style={{ padding: 16, background: "var(--card)", textAlign: "center" }}>
              <div style={{ fontSize: 24, fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>{m.value}</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.3px", marginBottom: 2 }}>{m.label}</div>
              <div style={{ fontSize: 11, color: "var(--textMuted)" }}>{m.sub}</div>
            </div>
          ))}
        </div>

        {/* Status rows */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <div style={{ padding: 16, background: "var(--inputBg)", borderRadius: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.3px", marginBottom: 10 }}>Viability Assessment</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                { label: "Passed", value: ideaStats?.passed ?? 0, color: "#10b981" },
                { label: "Failed", value: ideaStats?.failed ?? 0, color: "#ef4444" },
                { label: "Pending", value: ideaStats?.pending ?? 0, color: "#f59e0b" },
                { label: "Promoted", value: ideaStats?.promoted ?? 0, color: "#6366f1" },
              ].map((r) => (
                <div key={r.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: r.color }} />
                    <span style={{ fontSize: 13, color: "var(--text)" }}>{r.label}</span>
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: r.color }}>{r.value}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ padding: 16, background: "var(--inputBg)", borderRadius: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.3px", marginBottom: 10 }}>Notifications</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, color: "var(--text)" }}>Emails sent</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: "#10b981" }}>{ideaStats?.notified ?? 0}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, color: "var(--text)" }}>Pending delivery</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: "#f59e0b" }}>{ideaStats?.pendingNotification ?? 0}</span>
              </div>
            </div>
            <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 6 }}>
              <button onClick={() => setTab("emails")} style={{ ...btn(false, false, true), padding: "6px 12px", fontSize: 12, textAlign: "left", display: "flex", alignItems: "center", gap: 6 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 14 }}>mail</span> View Email Queue
              </button>
              <button onClick={() => setTab("runs")} style={{ ...btn(false, false, true), padding: "6px 12px", fontSize: 12, textAlign: "left", display: "flex", alignItems: "center", gap: 6 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 14 }}>history</span> View Run History
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Manual screening */}
      {canManage && (
        <div style={{ ...card }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--brand)" }}>auto_awesome</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>Manual AI Screening</span>
            <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, background: "var(--accentBg)", color: "var(--textMuted)" }}>Also runs automatically every 6h</span>
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label style={lbl}>Focus area (optional)</label>
              <input value={scoutPrompt} onChange={(e) => setScoutPrompt(e.target.value)}
                placeholder="e.g. Find agritech opportunities leveraging satellite data in West Africa..."
                style={{ ...IS, width: "100%" }} />
            </div>
            <button onClick={onScreen} disabled={busy} style={{ ...btn(true), padding: "10px 20px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, verticalAlign: "middle", marginRight: 6 }}>psychology</span>
              Screen Articles into Ideas
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/* ── Articles panel ──────────────────────────────────────────────────────── */

function ArticlesPanel({ articles, isArchive, timeFilter, setTimeFilter, sectorFilter, setSectorFilter, search, setSearch, canManage, busy, onArchive, onScrapeRoute, routeKey }) {
  const [expanded, setExpanded] = useState(null);
  const [page, setPage] = useState(0);

  const paged = articles.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 20, alignItems: "center" }}>
        <select value={timeFilter} onChange={(e) => { setTimeFilter(e.target.value); setPage(0); }} style={dd}>
          {TIME_FILTERS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <select value={sectorFilter ?? ""} onChange={(e) => { setSectorFilter(e.target.value || null); setPage(0); }} style={dd}>
          <option value="">All Sectors</option>
          {SECTOR_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <div style={{ position: "relative", minWidth: 200, flex: 1, maxWidth: 320 }}>
          <span className="material-symbols-outlined" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 18, color: "var(--textMuted)" }}>search</span>
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Search articles..."
            style={{ ...IS, paddingLeft: 34, fontSize: 13, padding: "7px 12px 7px 34px" }} />
        </div>
        {canManage && routeKey && (
          <button onClick={() => onScrapeRoute(routeKey)} disabled={busy} style={{ ...btn(), background: "var(--brand)", color: "#fff", padding: "8px 14px", fontSize: 12, marginLeft: "auto" }}>
            <span className="material-symbols-outlined" style={{ fontSize: 14, verticalAlign: "middle", marginRight: 4 }}>download</span>
            Scrape This Route
          </button>
        )}
      </div>

      <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 14 }}>{articles.length} article{articles.length !== 1 ? "s" : ""}{isArchive ? " in archive" : ""}</div>

      {paged.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 48 }}>
          {isArchive ? "No archived articles." : "No articles yet. Run a scrape to ingest signals from this route."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {paged.map((a) => (
            <div key={a._id} style={{ ...cardSm, cursor: "pointer" }} onClick={() => setExpanded(expanded === a._id ? null : a._id)}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--text)", fontSize: 14 }}>{a.title}</strong>
                    {a.sector && <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 10, background: "var(--accentBg)", color: "var(--brand)", fontWeight: 600 }}>{a.sector}</span>}
                    {a.evaluated === false && <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 10, background: "#f59e0b18", color: "#f59e0b", fontWeight: 600 }}>Awaiting AI analysis</span>}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 6 }}>{a.sourceName} &bull; {timeAgo(a.scrapedAt)}{a.tags?.length > 0 && <> &bull; {a.tags.join(", ")}</>}</div>
                  {a.evaluated !== false && <p style={{ fontSize: 13, color: "var(--text)", margin: 0, lineHeight: 1.5 }}>{expanded === a._id ? a.summary : (a.summary?.slice(0, 180) + (a.summary?.length > 180 ? "..." : ""))}</p>}
                </div>
                <span className="material-symbols-outlined" style={{ fontSize: 18, color: "var(--textMuted)", transform: expanded === a._id ? "rotate(180deg)" : "none", transition: "transform 0.15s", flexShrink: 0, marginTop: 2 }}>expand_more</span>
              </div>
              {expanded === a._id && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--cardBorder)" }}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                    <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12, textDecoration: "none", color: "var(--brand)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>open_in_new</span> View Source
                    </a>
                    {canManage && !isArchive && <button onClick={(e) => { e.stopPropagation(); onArchive(a._id); }} disabled={busy} style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12, color: "var(--textMuted)" }}>Archive</button>}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Paginator page={page} setPage={setPage} totalItems={articles.length} />
    </>
  );
}

/* ── Screened Ideas panel ────────────────────────────────────────────────── */

function IdeasPanel({ ideas, timeFilter, setTimeFilter, search, setSearch, canManage, busy, onMove, onDismiss, onPromote, onSelectIdea, ideaStats }) {
  const [routeFilter, setRouteFilter] = useState("");
  const [statusTab, setStatusTab] = useState("passed");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    if (!routeFilter) return ideas;
    return ideas.filter((i) => i.route === routeFilter);
  }, [ideas, routeFilter]);

  const passed = filtered.filter((i) => i.prelimStatus === "passed" || i.prelimStatus === "promoted");
  const failed = filtered.filter((i) => i.prelimStatus === "failed");
  const pending = filtered.filter((i) => i.prelimStatus === "pending");

  const statusTabs = [
    { id: "passed", label: "Passed", icon: "check_circle", color: "#10b981", count: passed.length },
    { id: "failed", label: "Failed", icon: "cancel", color: "#ef4444", count: failed.length },
    { id: "pending", label: "Pending Assessment", icon: "hourglass_top", color: "#f59e0b", count: pending.length },
  ];

  const currentItems = statusTab === "passed" ? passed : statusTab === "failed" ? failed : pending;
  const paged = currentItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <>
      {/* Toolbar */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 20, alignItems: "center" }}>
        <select value={timeFilter} onChange={(e) => { setTimeFilter(e.target.value); setPage(0); }} style={dd}>
          {TIME_FILTERS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <select value={routeFilter} onChange={(e) => { setRouteFilter(e.target.value); setPage(0); }} style={dd}>
          {ROUTE_OPTIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <div style={{ position: "relative", minWidth: 200, flex: 1, maxWidth: 320, marginLeft: "auto" }}>
          <span className="material-symbols-outlined" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 18, color: "var(--textMuted)" }}>search</span>
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Search ideas..."
            style={{ ...IS, paddingLeft: 34, fontSize: 13, padding: "7px 12px 7px 34px" }} />
        </div>
      </div>

      {/* Status sub-tabs */}
      <SubTabs tabs={statusTabs} active={statusTab} onChange={(id) => { setStatusTab(id); setPage(0); }} />

      {/* Ideas list */}
      {paged.length === 0 ? (
        <div style={{ padding: "32px 16px", textAlign: "center", color: "var(--textMuted)", fontSize: 13, background: "var(--inputBg)", borderRadius: 12 }}>
          No {statusTab} ideas{routeFilter ? ` for ${routeLabel(routeFilter)}` : ""}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {paged.map((idea) => (
            <IdeaCard key={idea._id} idea={idea} canManage={canManage} busy={busy}
              onMove={onMove} onDismiss={onDismiss} onPromote={onPromote} onSelect={() => onSelectIdea(idea)} />
          ))}
        </div>
      )}

      <Paginator page={page} setPage={setPage} totalItems={currentItems.length} />
    </>
  );
}

/* ── Idea card ───────────────────────────────────────────────────────────── */

function IdeaCard({ idea, canManage, busy, onMove, onDismiss, onPromote, onSelect }) {
  return (
    <div style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
          <strong style={{ color: "var(--text)", fontSize: 15 }}>{idea.ideaName}</strong>
          {idea.prelimGrade && (
            <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 10px", borderRadius: 8, background: prelimColor(idea.prelimStatus) + "18", color: prelimColor(idea.prelimStatus) }}>
              {idea.prelimGrade} ({idea.prelimScore})
            </span>
          )}
          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, background: "var(--inputBg)", color: "var(--textMuted)" }}>{idea.category}</span>
          {idea.route && <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 8, background: routeColor(idea.route) + "18", color: routeColor(idea.route), fontWeight: 600 }}>{routeLabel(idea.route)}</span>}
        </div>
        <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 8 }}>
          {queueLabel(idea.queueStatus)} &bull; {timeAgo(idea.createdAt)}
          {idea.notifiedAdmin && <> &bull; <span style={{ color: "#3b82f6" }}>Admin notified</span></>}
          {idea.duplicateOf && <> &bull; <span style={{ color: "#f59e0b", fontWeight: 600 }}>Potential duplicate: {idea.duplicateOf}</span></>}
        </div>
        {idea.prelimRationale && (
          <p style={{ fontSize: 13, color: "var(--textMuted)", margin: "0 0 10px", lineHeight: 1.5, fontStyle: "italic" }}>
            {idea.prelimRationale.slice(0, 150)}{idea.prelimRationale.length > 150 ? "..." : ""}
          </p>
        )}
        <button onClick={onSelect} style={{ ...btn(false, false, true), padding: "5px 14px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4, color: "var(--brand)" }}>
          <span className="material-symbols-outlined" style={{ fontSize: 14 }}>visibility</span> View Idea Entry
        </button>
      </div>
      {canManage && idea.queueStatus === "scouter_queue" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
          <button onClick={() => onMove(idea._id)} disabled={busy} style={{ ...btn(), background: "#10b981", color: "#fff", fontSize: 12, padding: "6px 12px" }}>Move to Assessment</button>
          {idea.prelimStatus === "failed" && <button onClick={() => onPromote(idea._id)} disabled={busy} style={{ ...btn(), background: "#6366f1", color: "#fff", fontSize: 12, padding: "6px 12px" }}>Promote</button>}
          <button onClick={() => onDismiss(idea._id)} disabled={busy} style={{ ...btn(false, true), fontSize: 12, padding: "6px 12px" }}>Dismiss</button>
        </div>
      )}
    </div>
  );
}

/* ── Idea detail modal ───────────────────────────────────────────────────── */

function IdeaDetailModal({ idea, onClose, canManage, busy, onMove, onDismiss, onPromote }) {
  const fields = [
    { label: "Description", value: idea.description },
    { label: "Problem", value: idea.problem },
    { label: "Solution", value: idea.solution },
    { label: "Target Customer", value: idea.targetCustomer },
    { label: "Go-to-Market", value: idea.goToMarket },
    { label: "Monetization", value: idea.monetization },
    { label: "Similar Exists", value: idea.similarExists },
  ].filter((f) => f.value);

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.4)", backdropFilter: "blur(2px)" }} />
      <div style={{ position: "relative", width: "min(620px, 100vw)", height: "100%", background: "var(--bg)", boxShadow: "-4px 0 24px rgba(0,0,0,0.15)", overflowY: "auto", padding: "28px 32px" }}>
        <button onClick={onClose} style={{ position: "sticky", top: 0, float: "right", zIndex: 1, ...btn(false, false, true), padding: 6, borderRadius: "50%", background: "var(--inputBg)", border: "1px solid var(--cardBorder)" }}>
          <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--textMuted)" }}>close</span>
        </button>

        <div style={{ marginBottom: 28 }}>
          <h2 style={{ margin: "0 0 10px", fontSize: 20, fontWeight: 700, color: "var(--text)", paddingRight: 40 }}>{idea.ideaName}</h2>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 12px", borderRadius: 10, background: prelimColor(idea.prelimStatus) + "18", color: prelimColor(idea.prelimStatus) }}>{idea.prelimStatus}{idea.prelimGrade ? ` — ${idea.prelimGrade}` : ""}</span>
            {idea.prelimScore != null && <span style={{ fontSize: 14, fontWeight: 700, color: prelimColor(idea.prelimStatus) }}>{idea.prelimScore}/100</span>}
            <span style={{ fontSize: 12, padding: "3px 10px", borderRadius: 8, background: "var(--inputBg)", color: "var(--textMuted)" }}>{idea.category}</span>
            {idea.route && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, background: routeColor(idea.route) + "18", color: routeColor(idea.route), fontWeight: 600 }}>{routeLabel(idea.route)}</span>}
          </div>
          <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
            {queueLabel(idea.queueStatus)} &bull; Created {timeAgo(idea.createdAt)}
            {idea.notifiedAdmin && <> &bull; <span style={{ color: "#3b82f6" }}>Admin notified</span></>}
            {idea.duplicateOf && <span style={{ color: "#f59e0b", fontWeight: 600 }}> &bull; Potential duplicate: {idea.duplicateOf} ({Math.round((idea.duplicateScore ?? 0) * 100)}%)</span>}
          </div>
        </div>

        {/* Entry fields */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, color: "var(--brand)" }}>description</span>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "var(--text)" }}>Idea Entry</h3>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {fields.map((f) => (
              <div key={f.label}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 4 }}>{f.label}</div>
                <div style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.6, padding: "10px 14px", background: "var(--inputBg)", borderRadius: 10 }}>{f.value}</div>
              </div>
            ))}
          </div>
          {idea.valueDrivers?.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>Value Drivers</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {idea.valueDrivers.map((v, i) => <span key={i} style={{ fontSize: 12, padding: "4px 12px", borderRadius: 10, background: "var(--accentBg)", color: "var(--brand)", fontWeight: 600 }}>{v}</span>)}
              </div>
            </div>
          )}
          {idea.sourceUrls?.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>Sources</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {idea.sourceUrls.map((u, i) => <a key={i} href={u} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: "var(--brand)", wordBreak: "break-all" }}>{u}</a>)}
              </div>
            </div>
          )}
        </div>

        {/* Preliminary viability assessment */}
        {(idea.prelimRationale || idea.prelimCriteria?.length > 0) && (
          <div style={{ marginBottom: 28 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, color: "#6366f1" }}>psychology</span>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "var(--text)" }}>Preliminary Viability Assessment</h3>
            </div>
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 16 }}>
              General viability check for the Nigerian market. This is not the full Vanta assessment conducted by assessors.
            </div>
            {idea.prelimRationale && (
              <div style={{ padding: 16, background: "var(--inputBg)", borderRadius: 12, marginBottom: 16 }}>
                <p style={{ margin: 0, fontSize: 14, color: "var(--text)", lineHeight: 1.6 }}>{idea.prelimRationale}</p>
              </div>
            )}
            {idea.prelimCriteria?.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
                {idea.prelimCriteria.map((c, i) => (
                  <div key={i} style={{ padding: 14, background: "var(--inputBg)", borderRadius: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text)", textTransform: "capitalize" }}>{c.key?.replace(/_/g, " ")}</span>
                      <span style={{ fontSize: 13, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: (c.score >= 12 ? "#10b981" : c.score >= 8 ? "#f59e0b" : "#ef4444") + "18", color: c.score >= 12 ? "#10b981" : c.score >= 8 ? "#f59e0b" : "#ef4444" }}>{c.score}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--textMuted)", lineHeight: 1.5 }}>{c.reason}</div>
                  </div>
                ))}
              </div>
            )}
            {idea.prelimAssessedAt && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 10 }}>Assessed {timeAgo(idea.prelimAssessedAt)}</div>}
          </div>
        )}

        {canManage && idea.queueStatus === "scouter_queue" && (
          <div style={{ display: "flex", gap: 10, paddingTop: 20, borderTop: "1px solid var(--cardBorder)" }}>
            <button onClick={() => { onMove(idea._id); onClose(); }} disabled={busy} style={{ ...btn(), background: "#10b981", color: "#fff", padding: "10px 20px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16, verticalAlign: "middle", marginRight: 4 }}>forward</span> Move to Assessment
            </button>
            {idea.prelimStatus === "failed" && <button onClick={() => { onPromote(idea._id); onClose(); }} disabled={busy} style={{ ...btn(), background: "#6366f1", color: "#fff", padding: "10px 20px" }}>Promote</button>}
            <button onClick={() => { onDismiss(idea._id); onClose(); }} disabled={busy} style={{ ...btn(false, true), padding: "10px 20px" }}>Dismiss</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Duplicates panel ────────────────────────────────────────────────────── */

function DuplicatesPanel({ duplicates, canManage, busy, onClearDuplicate, onDismiss, onSelectIdea, onCompare }) {
  const [page, setPage] = useState(0);
  const [checkingId, setCheckingId] = useState(null);

  const items = duplicates ?? [];
  const paged = items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <>
      <div style={{ ...card, marginBottom: 20, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>Duplicate Detection</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
            Ideas flagged as potential duplicates of existing portfolio ventures or other scouted ideas. Review each to confirm or dismiss the flag.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 24, fontWeight: 700, color: "#f59e0b" }}>{items.length}</span>
          <span style={{ fontSize: 13, color: "var(--textMuted)" }}>flagged</span>
        </div>
      </div>

      {items.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 48 }}>No duplicate flags found. The pipeline checks new ideas against the portfolio and idea bank automatically.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {paged.map((idea) => (
            <div key={idea._id} style={{ ...cardSm }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 18, color: "#f59e0b" }}>content_copy</span>
                    <strong style={{ color: "var(--text)", fontSize: 15 }}>{idea.ideaName}</strong>
                    {idea.prelimGrade && <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 10px", borderRadius: 8, background: prelimColor(idea.prelimStatus) + "18", color: prelimColor(idea.prelimStatus) }}>{idea.prelimGrade} ({idea.prelimScore})</span>}
                  </div>
                  <div style={{ fontSize: 13, color: "#f59e0b", fontWeight: 600, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>warning</span>
                    Potential duplicate of: {idea.duplicateOf}
                    {idea.duplicateScore != null && <span style={{ fontSize: 12, color: "var(--textMuted)", fontWeight: 400 }}>({Math.round(idea.duplicateScore * 100)}% similarity)</span>}
                  </div>
                  {idea.prelimRationale && <p style={{ fontSize: 13, color: "var(--textMuted)", margin: "0 0 10px", lineHeight: 1.5, fontStyle: "italic" }}>{idea.prelimRationale.slice(0, 150)}{idea.prelimRationale.length > 150 ? "..." : ""}</p>}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button onClick={() => onSelectIdea(idea)} style={{ ...btn(false, false, true), padding: "5px 14px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4, color: "var(--brand)" }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>visibility</span> View Idea Entry
                    </button>
                    <button onClick={() => onCompare(idea)} style={{ ...btn(false, false, true), padding: "5px 14px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4, color: "#f59e0b" }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>compare_arrows</span> Compare with Duplicate
                    </button>
                  </div>
                </div>
                {canManage && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
                    <button onClick={() => onClearDuplicate(idea._id)} disabled={busy} style={{ ...btn(), background: "#10b981", color: "#fff", fontSize: 12, padding: "6px 12px" }}>Not a Duplicate</button>
                    <button onClick={() => onDismiss(idea._id)} disabled={busy} style={{ ...btn(false, true), fontSize: 12, padding: "6px 12px" }}>Dismiss Idea</button>
                  </div>
                )}
              </div>

              {/* Manual check section */}
              {checkingId === idea._id ? (
                <ManualDuplicateCheck ideaId={idea._id} ideaName={idea.ideaName} onClose={() => setCheckingId(null)} onSelectIdea={onSelectIdea} />
              ) : (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--cardBorder)" }}>
                  <button onClick={() => setCheckingId(idea._id)} style={{ ...btn(false, false, true), padding: "5px 14px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4, color: "var(--textMuted)" }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 14 }}>manage_search</span> Run Manual Duplicate Check
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Paginator page={page} setPage={setPage} totalItems={items.length} />
    </>
  );
}

function ManualDuplicateCheck({ ideaId, ideaName, onClose, onSelectIdea }) {
  const matches = useQuery(api.scouter.manualDuplicateCheck, { ideaId });

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--cardBorder)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 16, color: "var(--brand)" }}>manage_search</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text)" }}>Duplicate Check Results</span>
        </div>
        <button onClick={onClose} style={{ ...btn(false, false, true), padding: "3px 8px", fontSize: 11 }}>Close</button>
      </div>
      {!matches ? (
        <div style={{ padding: 16, textAlign: "center", color: "var(--textMuted)", fontSize: 12 }}>Checking against portfolio and idea bank...</div>
      ) : matches.length === 0 ? (
        <div style={{ padding: 16, textAlign: "center", color: "#10b981", fontSize: 12 }}>No similar ideas found in the portfolio or idea bank.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {matches.slice(0, 10).map((m, i) => (
            <div key={i} style={{ padding: "10px 14px", background: "var(--inputBg)", borderRadius: 8, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                  <strong style={{ fontSize: 13, color: "var(--text)" }}>{m.name}</strong>
                  <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 6, background: m.type === "initiative" ? "#6366f118" : "#3b82f618", color: m.type === "initiative" ? "#6366f1" : "#3b82f6", fontWeight: 600 }}>
                    {m.type === "initiative" ? "Portfolio" : "Scouted Idea"}
                  </span>
                  {m.sector && <span style={{ fontSize: 10, color: "var(--textMuted)" }}>{m.sector}</span>}
                </div>
                <div style={{ fontSize: 12, color: "var(--textMuted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.description}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: m.score > 0.5 ? "#ef4444" : m.score > 0.3 ? "#f59e0b" : "#10b981" }}>{Math.round(m.score * 100)}%</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Compare modal ───────────────────────────────────────────────────────── */

function CompareModal({ idea, onClose }) {
  const matchData = useQuery(api.scouter.getInitiative, idea.duplicateOf ? { name: idea.duplicateOf } : "skip");

  const ideaFields = [
    { label: "Name", a: idea.ideaName, b: matchData?.name },
    { label: "Description", a: idea.description, b: matchData?.description },
    { label: "Problem", a: idea.problem, b: (matchData)?.problem },
    { label: "Solution", a: idea.solution, b: (matchData)?.solution },
    { label: "Target Customer", a: idea.targetCustomer, b: (matchData)?.targetCustomer },
    { label: "Go-to-Market", a: idea.goToMarket, b: (matchData)?.goToMarket },
    { label: "Sector", a: idea.category, b: matchData?.sector },
  ];

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.4)", backdropFilter: "blur(2px)" }} />
      <div style={{ position: "relative", width: "min(900px, 100vw)", height: "100%", background: "var(--bg)", boxShadow: "-4px 0 24px rgba(0,0,0,0.15)", overflowY: "auto", padding: "28px 32px" }}>
        <button onClick={onClose} style={{ position: "sticky", top: 0, float: "right", zIndex: 1, ...btn(false, false, true), padding: 6, borderRadius: "50%", background: "var(--inputBg)", border: "1px solid var(--cardBorder)" }}>
          <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--textMuted)" }}>close</span>
        </button>

        <h2 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 700, color: "var(--text)", paddingRight: 40 }}>Side-by-Side Comparison</h2>
        <p style={{ margin: "0 0 24px", fontSize: 13, color: "var(--textMuted)" }}>Compare the scouted idea with the potential duplicate in the portfolio.</p>

        {!matchData && idea.duplicateOf ? (
          <div style={{ padding: 32, textAlign: "center", color: "var(--textMuted)" }}>Loading portfolio match...</div>
        ) : !matchData ? (
          <div style={{ padding: 32, textAlign: "center", color: "var(--textMuted)" }}>No portfolio match found for &ldquo;{idea.duplicateOf}&rdquo;</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            {/* Header row */}
            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr 1fr", gap: 0, marginBottom: 2 }}>
              <div style={{ padding: "10px 14px", background: "var(--inputBg)", fontWeight: 700, fontSize: 12, color: "var(--textMuted)", textTransform: "uppercase", borderRadius: "8px 0 0 0" }}>Field</div>
              <div style={{ padding: "10px 14px", background: "#3b82f610", fontWeight: 700, fontSize: 12, color: "#3b82f6" }}>Scouted Idea</div>
              <div style={{ padding: "10px 14px", background: "#6366f110", fontWeight: 700, fontSize: 12, color: "#6366f1", borderRadius: "0 8px 0 0" }}>Portfolio Match</div>
            </div>
            {ideaFields.map((f, i) => (
              <div key={f.label} style={{ display: "grid", gridTemplateColumns: "140px 1fr 1fr", gap: 0, borderTop: "1px solid var(--cardBorder)" }}>
                <div style={{ padding: "12px 14px", background: "var(--inputBg)", fontSize: 12, fontWeight: 600, color: "var(--textMuted)", borderRadius: i === ideaFields.length - 1 ? "0 0 0 8px" : 0 }}>{f.label}</div>
                <div style={{ padding: "12px 14px", fontSize: 13, color: "var(--text)", lineHeight: 1.5 }}>{f.a || <span style={{ color: "var(--textMuted)", fontStyle: "italic" }}>Not specified</span>}</div>
                <div style={{ padding: "12px 14px", fontSize: 13, color: "var(--text)", lineHeight: 1.5, borderRadius: i === ideaFields.length - 1 ? "0 0 8px 0" : 0 }}>{f.b || <span style={{ color: "var(--textMuted)", fontStyle: "italic" }}>Not specified</span>}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Email Queue panel ───────────────────────────────────────────────────── */

function EmailQueuePanel({ emailQueue, onSelectIdea, canManage, busy, onSendDigest, onPreview }) {
  const [subTab, setSubTab] = useState("pending");
  const [page, setPage] = useState(0);

  const sent = emailQueue?.sent ?? [];
  const pending = emailQueue?.pending ?? [];

  const subTabs = [
    { id: "pending", label: "Pending Delivery", icon: "schedule_send", color: "#f59e0b", count: pending.length },
    { id: "sent", label: "Sent", icon: "mark_email_read", color: "#10b981", count: sent.length },
  ];

  const items = subTab === "pending" ? pending : sent;
  const paged = items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <>
      <div style={{ ...card, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 22, color: "var(--brand)" }}>mail</span>
            <span style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>Email Notification Queue</span>
          </div>
          {canManage && pending.length > 0 && (
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={onPreview} disabled={busy} style={{ ...btn(false, false, true), padding: "8px 16px", fontSize: 13, display: "flex", alignItems: "center", gap: 6, border: "1px solid var(--cardBorder)" }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>preview</span>
                Preview Email
              </button>
              <button onClick={onSendDigest} disabled={busy} style={{ ...btn(true), padding: "8px 20px", fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>send</span>
                Send Digest
              </button>
            </div>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6 }}>
          Bundles up to 5 pending ideas into a single newsletter-style digest email sent to the Digital Incubation team. The digest explains how each idea was scouted, the source articles, sector context, and a detailed breakdown of each idea with its viability assessment.
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, padding: "8px 12px", background: "var(--cardBg)", borderRadius: 8, border: "1px solid var(--cardBorder)" }}>
          <span className="material-symbols-outlined" style={{ fontSize: 16, color: "var(--textMuted)" }}>info</span>
          <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
            Recipient: <strong style={{ color: "var(--text)" }}>digital-incubation@trium.ng</strong> &bull; Provider: SendGrid &bull; {pending.length} viable venture initiative{pending.length !== 1 ? "s have" : " has"} been identified by Vanta Scouter
          </span>
        </div>
      </div>

      <SubTabs tabs={subTabs} active={subTab} onChange={(id) => { setSubTab(id); setPage(0); }} />

      {paged.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 48 }}>
          {subTab === "pending" ? "No pending notifications." : "No notifications sent yet."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {paged.map((idea) => (
            <div key={idea._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 18, color: subTab === "sent" ? "#10b981" : "#f59e0b" }}>
                  {subTab === "sent" ? "mark_email_read" : "schedule_send"}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                    <strong style={{ fontSize: 13, color: "var(--text)" }}>{idea.ideaName}</strong>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: prelimColor(idea.prelimStatus) + "18", color: prelimColor(idea.prelimStatus) }}>{idea.prelimStatus}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{idea.category} &bull; {timeAgo(idea.createdAt)}</div>
                </div>
              </div>
              <button onClick={() => onSelectIdea(idea)} style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12, color: "var(--brand)" }}>
                <span className="material-symbols-outlined" style={{ fontSize: 14 }}>visibility</span> View
              </button>
            </div>
          ))}
        </div>
      )}
      <Paginator page={page} setPage={setPage} totalItems={items.length} />
    </>
  );
}

/* ── Run History panel ───────────────────────────────────────────────────── */

function RunsPanel({ runs }) {
  const [page, setPage] = useState(0);
  const items = runs ?? [];
  const paged = items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <>
      <div style={{ ...card, marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--brand)" }}>info</span>
          <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text)" }}>How the Pipeline Works</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
          {[
            { step: "1", title: "Scrape", desc: "Firecrawl visits each source URL and extracts the latest content. Runs every 4 hours or on demand.", icon: "download", color: "#3b82f6" },
            { step: "2", title: "Summarize", desc: "Claude reads each article and generates a structured summary with sector tags and key signals.", icon: "auto_awesome", color: "#8b5cf6" },
            { step: "3", title: "Assess", desc: "Articles are screened for viability in Nigeria against Trium's 7-criteria framework. Ideas scoring 66+ pass as venture candidates.", icon: "psychology", color: "#f59e0b" },
            { step: "4", title: "Notify", desc: "Assessed ideas trigger email alerts to the admin with the preliminary assessment and a link to review in Vanta.", icon: "mail", color: "#10b981" },
          ].map((s) => (
            <div key={s.step} style={{ padding: 16, background: "var(--inputBg)", borderRadius: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <span style={{ width: 24, height: 24, borderRadius: "50%", background: s.color + "20", color: s.color, fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{s.step}</span>
                <span className="material-symbols-outlined" style={{ fontSize: 18, color: s.color }}>{s.icon}</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{s.title}</span>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: "var(--textMuted)", lineHeight: 1.5 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--text)" }}>history</span>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "var(--text)" }}>Run History</h3>
        <span style={{ fontSize: 12, color: "var(--textMuted)" }}>({items.length} runs)</span>
      </div>

      {paged.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 48 }}>No runs yet.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {paged.map((run) => (
            <div key={run._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
                <StatusChip status={run.status} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{run.group ? run.group.replace(/_/g, " ") : run.prompt ? run.prompt.slice(0, 60) : "General scan"}</div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>
                    {run.startedAt ? `Started ${timeAgo(run.startedAt)}` : "Queued"}
                    {run.finishedAt && run.startedAt && <> &bull; {Math.round((run.finishedAt - run.startedAt) / 1000)}s</>}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexShrink: 0 }}>
                {run.articlesFound != null && <span style={{ fontSize: 12, color: "#3b82f6", fontWeight: 600 }}>{run.articlesFound} articles</span>}
                {run.ideasFound != null && <span style={{ fontSize: 12, color: "#10b981", fontWeight: 600 }}>{run.ideasFound} ideas</span>}
                {run.error && <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 8, background: "#ef444418", color: "#ef4444", fontWeight: 600 }} title={run.error}>Error</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Paginator page={page} setPage={setPage} totalItems={items.length} />
    </>
  );
}

/* ── Sources panel ───────────────────────────────────────────────────────── */

function SourcesPanel({ sources, sourceCount, canManage, addSource, toggleSource, removeSource, seedSources }) {
  const [name, setName] = useState(""); const [url, setUrl] = useState("");
  const [category, setCategory] = useState("General"); const [region, setRegion] = useState("");
  const [route, setRoute] = useState(""); const [busy, setBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [routeFilter, setRouteFilter] = useState("all");
  const [sourceSearch, setSourceSearch] = useState(""); const [page, setPage] = useState(0);

  const handleAdd = async () => {
    if (!name || !url) return;
    setBusy(true);
    try { await guard(addSource({ name, url, category, region: region || undefined, route: route || undefined })); toastSuccess("Source added"); setName(""); setUrl(""); setCategory("General"); setRegion(""); setRoute(""); } finally { setBusy(false); }
  };
  const handleSeed = async () => {
    setSeeding(true);
    try { const r = await guard(seedSources({})); toastSuccess(`Seeded ${r.added} sources`); } finally { setSeeding(false); }
  };

  const filtered = useMemo(() => {
    if (!sources) return [];
    let r = sources;
    if (routeFilter !== "all") r = r.filter((s) => s.route === routeFilter);
    if (sourceSearch) { const q = sourceSearch.toLowerCase(); r = r.filter((s) => s.name?.toLowerCase().includes(q) || s.url?.toLowerCase().includes(q)); }
    return r;
  }, [sources, routeFilter, sourceSearch]);

  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <>
      <div style={{ ...card, marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
          <div><span style={{ fontSize: 28, fontWeight: 700, color: "var(--brand)" }}>{sourceCount?.total ?? 0}</span><span style={{ fontSize: 13, color: "var(--textMuted)", marginLeft: 6 }}>total</span></div>
          <div><span style={{ fontSize: 28, fontWeight: 700, color: "#10b981" }}>{sourceCount?.enabled ?? 0}</span><span style={{ fontSize: 13, color: "var(--textMuted)", marginLeft: 6 }}>enabled</span></div>
        </div>
        {canManage && (sourceCount?.total ?? 0) < 50 && (
          <button onClick={handleSeed} disabled={seeding} style={{ ...btn(), background: "#6366f1", color: "#fff", padding: "10px 16px" }}>
            {seeding ? "Seeding..." : "Seed 70+ Curated Sources"}
          </button>
        )}
      </div>

      {canManage && (
        <div style={{ ...card, marginBottom: 24 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>Add Source</div>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div><label style={lbl}>Name</label><input value={name} onChange={(e) => setName(e.target.value)} style={IS} placeholder="TechCrunch Africa" /></div>
            <div style={{ flex: 1, minWidth: 200 }}><label style={lbl}>URL</label><input value={url} onChange={(e) => setUrl(e.target.value)} style={{ ...IS, width: "100%" }} placeholder="https://..." /></div>
            <div><label style={lbl}>Category</label><input value={category} onChange={(e) => setCategory(e.target.value)} style={IS} /></div>
            <div><label style={lbl}>Region</label><input value={region} onChange={(e) => setRegion(e.target.value)} style={IS} placeholder="e.g. Africa" /></div>
            <div>
              <label style={lbl}>Route</label>
              <select value={route} onChange={(e) => setRoute(e.target.value)} style={IS}>
                <option value="">Auto-detect</option>
                <option value="emerging_tech">Emerging Tech</option>
                <option value="nigerian_regulatory">Nigerian Regulatory</option>
                <option value="global">Global</option>
              </select>
            </div>
            <button onClick={handleAdd} disabled={busy || !name || !url} style={{ ...btn(), background: "var(--brand)", color: "#fff", padding: "10px 16px" }}>Add</button>
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginBottom: 20, alignItems: "center", flexWrap: "wrap" }}>
        <select value={routeFilter} onChange={(e) => { setRouteFilter(e.target.value); setPage(0); }} style={dd}>
          <option value="all">All Routes</option>
          <option value="emerging_tech">Emerging Tech</option>
          <option value="nigerian_regulatory">Nigerian Regulatory</option>
          <option value="global">Global</option>
        </select>
        <div style={{ position: "relative", minWidth: 200, flex: 1, maxWidth: 300, marginLeft: "auto" }}>
          <span className="material-symbols-outlined" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 18, color: "var(--textMuted)" }}>search</span>
          <input value={sourceSearch} onChange={(e) => { setSourceSearch(e.target.value); setPage(0); }} placeholder="Search sources..." style={{ ...IS, paddingLeft: 34, fontSize: 13, padding: "7px 12px 7px 34px" }} />
        </div>
      </div>

      <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 14 }}>{filtered.length} source{filtered.length !== 1 ? "s" : ""}</div>

      {paged.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--textMuted)", padding: 48 }}>
          {sources?.length === 0 ? 'No sources configured.' : "No sources match the current filter."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {paged.map((s) => (
            <div key={s._id} style={{ ...cardSm, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                  <strong style={{ color: "var(--text)", fontSize: 13 }}>{s.name}</strong>
                  <span style={{ fontSize: 11, color: "var(--textMuted)" }}>{s.category}</span>
                  {s.route && <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 8, background: routeColor(s.route) + "18", color: routeColor(s.route), fontWeight: 600 }}>{s.route.replace(/_/g, " ")}</span>}
                  {s.region && <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 8, background: "var(--accentBg)", color: "var(--brand)" }}>{s.region}</span>}
                </div>
                <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: "var(--brand)", wordBreak: "break-all" }}>{s.url}</a>
                {s.lastScraped && <span style={{ fontSize: 11, color: "var(--textMuted)", marginLeft: 8 }}>Last scraped: {timeAgo(s.lastScraped)}</span>}
              </div>
              {canManage && (
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button onClick={() => toggleSource({ id: s._id, enabled: !s.enabled })} style={{ ...btn(false, false, true), padding: "5px 10px", fontSize: 11, color: s.enabled ? "#10b981" : "var(--textMuted)", border: "1px solid " + (s.enabled ? "#10b981" : "var(--cardBorder)") }}>{s.enabled ? "Enabled" : "Disabled"}</button>
                  <button onClick={() => removeSource({ id: s._id })} style={{ ...btn(false, true), fontSize: 11, padding: "5px 10px" }}>Remove</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Paginator page={page} setPage={setPage} totalItems={filtered.length} />
    </>
  );
}
