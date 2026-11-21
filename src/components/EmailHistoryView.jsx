/**
 * components/EmailHistoryView.jsx
 *
 * Every email Vanta has sent, in one searchable, filterable list: broadcasts,
 * the onboarding announcement, automation-triggered mail, and invitations —
 * which live in a separate table with its own accepted/revoked lifecycle and
 * would otherwise be invisible here. convex/emailHistory.ts merges both
 * server-side so "all email sent" actually means all of it.
 *
 * Search and the two filters are server-side args, not a client-side
 * .filter() over an already-fetched list — the merged table only grows, and
 * a history view is exactly the kind of screen that gets opened looking for
 * one specific email out of thousands.
 */

import React, { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";

const SOURCE_LABELS = {
  broadcast: "Broadcast",
  onboarding: "Onboarding",
  invitation: "Invitation",
  calendar: "Calendar Invite",
  report: "Reports",
  automation: "Automation",
};

const OUTCOME_STYLE = {
  Sent:    { color: "var(--success)", bg: "var(--successBg)" },
  Failed:  { color: "var(--danger)",  bg: "var(--dangerBg)"  },
  Pending: { color: "var(--warning)", bg: "var(--warningBg)" },
};

function fmtDate(ts) {
  return new Date(ts).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export default function EmailHistoryView({ isMobile }) {
  const [searchInput, setSearchInput] = useState("");
  const [search,      setSearch]      = useState("");
  const [source,      setSource]      = useState("");
  const [outcome,     setOutcome]     = useState("");
  const [expanded,    setExpanded]    = useState(null); // row id with error detail open
  const [sort,        setSort]        = useState("newest");

  // Debounce the search box — typing shouldn't fire a query per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const result = useQuery(api.emailHistory.list, {
    search: search || undefined,
    source: source || undefined,
    outcome: outcome || undefined,
    limit: 300,
  });

  const rows = (result?.rows ?? []).slice().sort((a, b) => sort === "oldest" ? a.ts - b.ts : b.ts - a.ts);
  const pagination = usePaginatedItems(rows, `${search}|${source}|${outcome}|${sort}`);
  const visibleRows = pagination.visibleItems;
  const loading = result === undefined;

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Email History</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        Every email sent from Vanta — broadcasts, onboarding, invitations and automation-triggered mail.
        {result && ` ${result.totalOverall} sent in total.`}
      </div>

      {/* ── Search + filters ── */}
      <div style={{ ...card, marginBottom: 16, padding: "14px 16px" }}>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2fr 1fr 1fr", gap: 10 }}>
          <div>
            <div style={lbl}>Search</div>
            <input
              style={IS}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Recipient address or subject…"
            />
          </div>
          <div>
            <div style={lbl}>Source</div>
            <select style={{ ...IS, cursor: "pointer" }} value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">All sources</option>
              {Object.entries(SOURCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div>
            <div style={lbl}>Outcome</div>
            <select style={{ ...IS, cursor: "pointer" }} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              <option value="">Any outcome</option>
              <option value="Sent">Sent</option>
              <option value="Failed">Failed</option>
              <option value="Pending">Pending</option>
            </select>
          </div>
          <div>
            <div style={lbl}>Sort</div>
            <select style={{ ...IS, cursor: "pointer" }} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>
        {(search || source || outcome) && (
          <button
            type="button"
            style={{ ...btn(false, false, true), marginTop: 10, padding: "5px 12px", fontSize: 12 }}
            onClick={() => { setSearchInput(""); setSearch(""); setSource(""); setOutcome(""); }}
          >
            Clear filters
          </button>
        )}
      </div>

      {/* ── Results ── */}
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 13, fontWeight: 700, display: "flex", justifyContent: "space-between" }}>
          <span>Results</span>
          {result && (
            <span style={{ fontWeight: 500, color: "var(--textMuted)" }}>
              {result.totalMatched} match{result.totalMatched === 1 ? "" : "es"}
              {result.totalMatched > rows.length ? ` · latest ${rows.length} matches loaded` : ""}
            </span>
          )}
        </div>

        {loading ? (
          <div style={{ padding: "40px 20px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>Loading…</div>
        ) : rows.length === 0 ? (
          <div style={{ padding: "40px 20px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
            {search || source || outcome ? "Nothing matches these filters." : "No email has been sent from Vanta yet."}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                  <th style={{ padding: "9px 16px", fontWeight: 700 }}>To</th>
                  <th style={{ padding: "9px 16px", fontWeight: 700 }}>Subject</th>
                  {!isMobile && <th style={{ padding: "9px 16px", fontWeight: 700 }}>Source</th>}
                  <th style={{ padding: "9px 16px", fontWeight: 700 }}>Outcome</th>
                  {!isMobile && <th style={{ padding: "9px 16px", fontWeight: 700 }}>Sent</th>}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r) => {
                  const os = OUTCOME_STYLE[r.outcome] ?? OUTCOME_STYLE.Pending;
                  const open = expanded === r.id;
                  return (
                    <React.Fragment key={r.id}>
                      <tr
                        style={{ borderTop: "1px solid var(--cardBorder)", cursor: r.error ? "pointer" : "default" }}
                        onClick={() => r.error && setExpanded(open ? null : r.id)}
                        title={r.error ? "Click to see the error" : undefined}
                      >
                        <td style={{ padding: "10px 16px", fontWeight: 600, whiteSpace: "nowrap" }}>{r.to || "—"}</td>
                        <td style={{ padding: "10px 16px", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subject}</td>
                        {!isMobile && (
                          <td style={{ padding: "10px 16px", color: "var(--textMuted)" }}>{SOURCE_LABELS[r.source] ?? r.source}</td>
                        )}
                        <td style={{ padding: "10px 16px" }}>
                          <span style={{
                            fontSize: 10.5, fontWeight: 700, padding: "2px 10px", borderRadius: 12,
                            background: os.bg, color: os.color, whiteSpace: "nowrap",
                          }}>
                            {r.outcome}{r.error ? " ⓘ" : ""}
                          </span>
                        </td>
                        {!isMobile && (
                          <td style={{ padding: "10px 16px", color: "var(--textMuted)", whiteSpace: "nowrap" }}>{fmtDate(r.ts)}</td>
                        )}
                      </tr>
                      {open && r.error && (
                        <tr>
                          <td colSpan={isMobile ? 3 : 5} style={{ padding: "0 16px 12px", background: "var(--dangerBg)" }}>
                            <div style={{ fontSize: 12, color: "var(--danger)", padding: "8px 10px", lineHeight: 1.6 }}>
                              {r.error}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
            <div style={{ padding: "0 16px 12px" }}>
              <Pagination {...pagination} itemCount={rows.length} onPageChange={pagination.setPage} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
