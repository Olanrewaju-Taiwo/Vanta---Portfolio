/**
 * components/InvestmentCommitteeView.jsx
 *
 * Investment Committee — memo pipeline, member voting and decision recording.
 *
 * Workflow (per the Venture OS spec / EVO Policy):
 *   Analyst drafts memo → submits (optionally scheduling the IC meeting) →
 *   members vote (Approve / Reject / Abstain, one vote each, changeable until
 *   decided) → an editor records the decision. Recording a decision writes an
 *   audit row to Decisions, auto-generates Legal/Finance/onboarding tasks on
 *   approval, and fans out through the notification engine.
 *
 * Self-contained: queries memos and votes directly from Convex. Receives the
 * portfolio and diligence data as props for venture selection and the
 * diligence digest shown on each memo.
 *
 * Props:
 *   portfolio {Array}   — active portfolio (venture selector)
 *   diligence {Array}   — diligence rows (digest per memo)
 *   isEditor  {boolean} — may create memos / record decisions
 */

import React, { useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { fmt } from "../utils.js";
import { card, lbl, btn, IS } from "../styles.js";
import { RecordForm } from "./RecordManager.jsx";
import { guard } from "../toast.js";
import Pagination, { usePaginatedItems } from "./ui/Pagination.jsx";

const norm = (s) => (s || "").toLowerCase().trim();

const STATUS_CHIP = {
  Draft:       { bg: "var(--inputBg)",            text: "var(--textMuted)" },
  Submitted:   { bg: "rgba(127,119,221,0.14)",    text: "#7F77DD" },
  Scheduled:   { bg: "rgba(24,95,165,0.14)",      text: "#38bdf8" },
  Voting:      { bg: "var(--warningBg)",     text: "var(--warning)" },
  Approved:    { bg: "var(--successBg)",     text: "var(--success)" },
  Rejected:    { bg: "var(--dangerBg)",      text: "var(--danger)" },
  Conditional: { bg: "var(--warningBg)",     text: "var(--warning)" },
};

function Chip({ value }) {
  const c = STATUS_CHIP[value] || STATUS_CHIP.Draft;
  return (
    <span style={{ background: c.bg, color: c.text, fontSize: 10.5, fontWeight: 700, padding: "2px 10px", borderRadius: 12, whiteSpace: "nowrap" }}>
      {value || "Draft"}
    </span>
  );
}

// ── MEMO DETAIL ────────────────────────────────────────────────────────────────

/** Editable fields for an investment memo. */
const MEMO_FIELDS = [
  { key: "venture",         label: "Venture",        type: "text" },
  { key: "title",           label: "Title",          type: "text" },
  { key: "amountRequested", label: "Amount",         type: "money" },
  { key: "tranche",         label: "Tranche",        type: "text" },
  { key: "status",          label: "Status",         type: "select", options: ["Draft", "Submitted", "Scheduled", "Voting", "Approved", "Rejected", "Conditional"] },
  { key: "recommendation",  label: "Recommendation", type: "text" },
  // Typed dates, so a memo edited here still reaches the overdue view.
  { key: "meetingDateAt",   label: "Meeting date",   type: "date" },
  { key: "decisionDateAt",  label: "Decision date",  type: "date" },
  { key: "submittedBy",     label: "Submitted by",   type: "text" },
  { key: "summary",         label: "Summary",        type: "longtext" },
  { key: "conditions",      label: "Conditions",     type: "longtext" },
  { key: "minutes",         label: "Minutes",        type: "longtext" },
];

function MemoDetail({ memo, diligence, isEditor, isSuperAdmin, isMobile, onBack, onUpdateMemo, onDeleteMemo }) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const votes = useQuery(api.icMemos.votesFor, { memoId: memo._id }) ?? [];
  const castVoteMut = useMutation(api.icMemos.castVote);
  const submitMut   = useMutation(api.icMemos.submit);
  const decideMut   = useMutation(api.icMemos.decide);

  const [comment, setComment]       = useState("");
  const [meetingDate, setMeetingDate] = useState(memo.meetingDate || "");
  const [decision, setDecision]     = useState("Approved");
  const [conditions, setConditions] = useState("");
  const [minutes, setMinutes]       = useState("");
  const [voteMsg, setVoteMsg]       = useState("");

  const dd = diligence.filter((d) => norm(d.venture) === norm(memo.venture));
  const ddScored = dd.filter((d) => typeof d.score === "number" && d.score > 0);
  const ddOverall = ddScored.length ? ddScored.reduce((s, d) => s + d.score, 0) / ddScored.length : null;

  const tally = { Approve: 0, Reject: 0, Abstain: 0 };
  votes.forEach((v) => { tally[v.vote] = (tally[v.vote] || 0) + 1; });
  const decided = ["Approved", "Rejected", "Conditional"].includes(memo.status);

  const vote = async (choice) => {
    try {
      await castVoteMut({ memoId: memo._id, vote: choice, comment: comment || undefined });
      setVoteMsg(`✓ Vote recorded: ${choice}`);
      setComment("");
    } catch (e) { setVoteMsg(e.message); }
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <button style={btn(false, false, true)} onClick={onBack}>← All memos</button>
        {isEditor && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={btn(false, false, true)} onClick={() => setEditing((v) => !v)}>
              {editing ? "Close editor" : "Edit memo"}
            </button>
            {isSuperAdmin && (
              confirmDelete ? (
                <>
                  <span style={{ fontSize: 12.5, color: "var(--danger)", alignSelf: "center" }}>Delete this memo?</span>
                  <button style={{ ...btn(false), color: "var(--danger)", borderColor: "var(--danger)" }}
                          onClick={async () => { await onDeleteMemo?.(memo._id); setConfirmDelete(false); onBack(); }}>
                    Confirm
                  </button>
                  <button style={btn(false)} onClick={() => setConfirmDelete(false)}>Cancel</button>
                </>
              ) : (
                <button style={{ ...btn(false), color: "var(--danger)" }} onClick={() => setConfirmDelete(true)}>
                  Delete memo
                </button>
              )
            )}
          </div>
        )}
      </div>

      {editing && (
        <div style={{ ...card, marginBottom: 16 }}>
          <RecordForm
            embedded
            title={`Edit ${memo.title || "memo"}`}
            fields={MEMO_FIELDS}
            initial={memo}
            isMobile={isMobile}
            onCancel={() => setEditing(false)}
            onSave={async (payload) => { await onUpdateMemo?.(memo._id, payload); setEditing(false); }}
          />
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr)", gap: 16, alignItems: "start" }}>
        {/* ── Left: memo body ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: "var(--accent)", letterSpacing: "1px", textTransform: "uppercase", marginBottom: 6 }}>
                  Investment Memo · {memo.venture}
                </div>
                <div style={{ fontSize: 21, fontWeight: 900, letterSpacing: "-0.3px" }}>{memo.title || "Untitled memo"}</div>
              </div>
              <Chip value={memo.status} />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 12, margin: "18px 0" }}>
              {[
                ["Amount Requested", fmt(memo.amountRequested)],
                ["Tranche", memo.tranche || "—"],
                ["Meeting", memo.meetingDate || "Not scheduled"],
                ["Submitted By", memo.submittedBy || "—"],
              ].map(([l, v]) => (
                <div key={l} style={{ background: "var(--inputBg)", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ ...lbl, marginBottom: 3 }}>{l}</div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{v}</div>
                </div>
              ))}
            </div>

            <div style={{ ...lbl }}>Executive summary</div>
            <div style={{ fontSize: 13.5, lineHeight: 1.65, color: "var(--text)", marginBottom: 16, whiteSpace: "pre-wrap" }}>
              {memo.summary || "No summary provided."}
            </div>
            <div style={{ ...lbl }}>Recommendation</div>
            <div style={{ fontSize: 13.5, lineHeight: 1.65, color: "var(--text)", whiteSpace: "pre-wrap" }}>
              {memo.recommendation || "—"}
            </div>

            {decided && (
              <div style={{ marginTop: 18, background: "var(--inputBg)", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ ...lbl, marginBottom: 4 }}>Decision · {memo.decisionDate}</div>
                <div style={{ fontSize: 14, fontWeight: 800 }}>{memo.decision}</div>
                {memo.conditions && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 6 }}><strong>Conditions:</strong> {memo.conditions}</div>}
                {memo.minutes && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 6, whiteSpace: "pre-wrap" }}><strong>Minutes:</strong> {memo.minutes}</div>}
              </div>
            )}
          </div>

          {/* Diligence digest */}
          <div style={card}>
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 12 }}>
              Diligence Digest
              {ddOverall !== null && (
                <span style={{ marginLeft: 10, fontSize: 12, color: "var(--accent)", fontWeight: 800 }}>
                  {((ddOverall / 5) * 100).toFixed(0)}% overall
                </span>
              )}
            </div>
            {dd.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--textDim)" }}>No diligence records for this venture yet.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {dd.map((d) => (
                  <div key={d._id || d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, fontSize: 12.5, padding: "6px 0", borderBottom: "1px solid var(--cardBorder)" }}>
                    <span style={{ fontWeight: 700 }}>{d.domain}</span>
                    <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ color: d.riskRating === "Critical" || d.riskRating === "High" ? "var(--danger)" : "var(--textMuted)" }}>{d.riskRating || "Unrated"}</span>
                      <span style={{ fontWeight: 800 }}>{typeof d.score === "number" ? `${d.score}/5` : "—"}</span>
                      <span style={{ color: d.status === "Complete" ? "var(--success)" : "var(--textMuted)", fontSize: 11.5 }}>{d.status || "Not Started"}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Right: workflow ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Submit / schedule */}
          {!decided && isEditor && (memo.status === "Draft" || memo.status === "Submitted") && (
            <div style={card}>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>
                {memo.status === "Draft" ? "Submit to Committee" : "Schedule IC Meeting"}
              </div>
              <div style={{ ...lbl, marginBottom: 4 }}>Meeting date</div>
              <input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} style={{ ...IS, marginBottom: 10 }} />
              <button style={{ ...btn(true), width: "100%" }} onClick={() => submitMut({ memoId: memo._id, meetingDate: meetingDate || undefined })}>
                {meetingDate ? "Submit & Schedule" : "Submit to IC"}
              </button>
            </div>
          )}

          {/* Voting */}
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>Votes ({votes.length})</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 14 }}>
              {[["Approve", "var(--success)"], ["Reject", "var(--danger)"], ["Abstain", "var(--textMuted)"]].map(([k, c]) => (
                <div key={k} style={{ background: "var(--inputBg)", borderRadius: 10, padding: "10px 8px", textAlign: "center" }}>
                  <div style={{ fontSize: 20, fontWeight: 900, color: c }}>{tally[k] || 0}</div>
                  <div style={{ fontSize: 10, color: "var(--textMuted)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.6px" }}>{k}</div>
                </div>
              ))}
            </div>

            {!decided && isEditor && (
              <>
                <textarea placeholder="Vote comment (optional)…" value={comment} onChange={(e) => setComment(e.target.value)} style={{ ...IS, minHeight: 44, fontSize: 12.5, marginBottom: 8 }} />
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6, marginBottom: 8 }}>
                  <button style={{ ...btn(true), padding: "8px 6px", fontSize: 12.5 }} onClick={() => vote("Approve")}>Approve</button>
                  <button style={{ ...btn(false, true), padding: "8px 6px", fontSize: 12.5 }} onClick={() => vote("Reject")}>Reject</button>
                  <button style={{ ...btn(false, false, true), padding: "8px 6px", fontSize: 12.5 }} onClick={() => vote("Abstain")}>Abstain</button>
                </div>
                {voteMsg && <div style={{ fontSize: 12, color: voteMsg.startsWith("✓") ? "var(--success)" : "var(--danger)", marginBottom: 6 }}>{voteMsg}</div>}
              </>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 200, overflowY: "auto" }}>
              {votes.sort((a, b) => b.ts - a.ts).map((v) => (
                <div key={v._id} style={{ fontSize: 12, padding: "7px 10px", background: "var(--inputBg)", borderRadius: 8, lineHeight: 1.5 }}>
                  <strong style={{ color: v.vote === "Approve" ? "var(--success)" : v.vote === "Reject" ? "var(--danger)" : "var(--textMuted)" }}>{v.vote}</strong>
                  <span style={{ color: "var(--textMuted)" }}> — {v.voter}</span>
                  {v.comment && <div style={{ color: "var(--textMuted)", marginTop: 2 }}>{v.comment}</div>}
                </div>
              ))}
            </div>
          </div>

          {/* Decision */}
          {!decided && isEditor && (
            <div style={card}>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Record Decision</div>
              <select value={decision} onChange={(e) => setDecision(e.target.value)} style={{ ...IS, marginBottom: 8 }}>
                {["Approved", "Rejected", "Conditional"].map((d) => <option key={d}>{d}</option>)}
              </select>
              {decision === "Conditional" && (
                <textarea placeholder="Conditions…" value={conditions} onChange={(e) => setConditions(e.target.value)} style={{ ...IS, minHeight: 44, fontSize: 12.5, marginBottom: 8 }} />
              )}
              <textarea placeholder="Meeting minutes (optional)…" value={minutes} onChange={(e) => setMinutes(e.target.value)} style={{ ...IS, minHeight: 56, fontSize: 12.5, marginBottom: 10 }} />
              <button
                style={{ ...btn(true), width: "100%" }}
                onClick={() => decideMut({ memoId: memo._id, decision, conditions: conditions || undefined, minutes: minutes || undefined })}
              >
                Record {decision}
              </button>
              <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 8, lineHeight: 1.5 }}>
                Approval auto-generates Legal, Finance and onboarding tasks and notifies the team.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── MAIN VIEW ──────────────────────────────────────────────────────────────────

export default function InvestmentCommitteeView({ portfolio, diligence, isEditor, isSuperAdmin, isMobile }) {
  const memosRaw = useQuery(api.icMemos.list);
  const allVotes = useQuery(api.icMemos.allVotes) ?? [];
  const addMemoMut = useMutation(api.icMemos.add);
  const updateMemoMut = useMutation(api.icMemos.update);
  const removeMemoMut = useMutation(api.icMemos.remove);

  const memos = (memosRaw ?? []).map((m) => ({ ...m, id: m._id }));
  const [selectedId, setSelectedId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [memoSearch, setMemoSearch] = useState("");
  const [memoStatus, setMemoStatus] = useState("");
  const [memoSort, setMemoSort] = useState("recent");
  const [draft, setDraft] = useState({
    venture: "", title: "", amountRequested: 0, tranche: "Build Tranche (₦20–80m)",
    summary: "", recommendation: "", status: "Draft",
  });

  const voteCount = useMemo(() => {
    const m = {};
    for (const v of allVotes) m[v.memoId] = (m[v.memoId] || 0) + 1;
    return m;
  }, [allVotes]);

  const filteredMemos = memos
    .filter((memo) => !memoStatus || memo.status === memoStatus)
    .filter((memo) => !memoSearch.trim() || `${memo.venture} ${memo.title}`.toLowerCase().includes(memoSearch.trim().toLowerCase()))
    .sort((a, b) => memoSort === "amount"
      ? (b.amountRequested || 0) - (a.amountRequested || 0)
      : memoSort === "venture"
        ? (a.venture || "").localeCompare(b.venture || "")
        : b._creationTime - a._creationTime);
  const memoPagination = usePaginatedItems(filteredMemos, `${memoSearch}|${memoStatus}|${memoSort}`);
  const selected = memos.find((m) => m._id === selectedId);
  if (selected) {
    return (
      <MemoDetail
        memo={selected} diligence={diligence}
        isEditor={isEditor} isSuperAdmin={isSuperAdmin} isMobile={isMobile}
        onBack={() => setSelectedId(null)}
        onUpdateMemo={guard("Update memo", (id, fields) => updateMemoMut({ id, fields }), "Memo updated")}
        onDeleteMemo={guard("Delete memo", (id) => removeMemoMut({ id }), "Memo deleted")}
      />
    );
  }

  const inFlight = memos.filter((m) => !["Approved", "Rejected"].includes(m.status));
  const approved = memos.filter((m) => m.status === "Approved");
  const totalRequested = inFlight.reduce((s, m) => s + (m.amountRequested || 0), 0);

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Investment Committee</div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginTop: 4 }}>
            Memos, voting and decisions — the EVO Board gate for capital allocation
          </div>
        </div>
        {isEditor && (
          <button style={btn(true)} onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "+ New Memo"}</button>
        )}
      </div>

      {/* ── Stats ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 18 }}>
        {[
          ["In Committee", inFlight.length, "memos in flight"],
          ["Capital Requested", fmt(totalRequested), "across open memos"],
          ["Approved", approved.length, "all time"],
          ["Votes Cast", allVotes.length, "all memos"],
        ].map(([l, v, s]) => (
          <div key={l} style={{ ...card, padding: "14px 16px" }}>
            <div style={{ ...lbl, marginBottom: 4 }}>{l}</div>
            <div style={{ fontSize: 22, fontWeight: 900 }}>{v}</div>
            <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 2 }}>{s}</div>
          </div>
        ))}
      </div>

      {/* ── New memo form ── */}
      {adding && (
        <div style={{ ...card, marginBottom: 18 }}>
          <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 14 }}>Draft Investment Memo</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, marginBottom: 10 }}>
            <div>
              <div style={{ ...lbl, marginBottom: 4 }}>Venture</div>
              <select value={draft.venture} onChange={(e) => setDraft({ ...draft, venture: e.target.value })} style={IS}>
                <option value="">Select venture…</option>
                {portfolio.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <div style={{ ...lbl, marginBottom: 4 }}>Memo title</div>
              <input style={IS} placeholder="e.g. Scale Investment Memo" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </div>
            <div>
              <div style={{ ...lbl, marginBottom: 4 }}>Amount requested (₦)</div>
              <input style={IS} type="number" value={draft.amountRequested || ""} onChange={(e) => setDraft({ ...draft, amountRequested: parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <div style={{ ...lbl, marginBottom: 4 }}>Tranche</div>
              <select value={draft.tranche} onChange={(e) => setDraft({ ...draft, tranche: e.target.value })} style={IS}>
                {["Micro-Tranche (₦0–3m)", "Discovery Tranche (₦3–10m)", "Build Tranche (₦20–80m)", "Pilot Tranche (₦30–120m)", "Scale Tranche (Bespoke)"].map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <div style={{ ...lbl, marginBottom: 4 }}>Executive summary</div>
          <textarea style={{ ...IS, minHeight: 70, marginBottom: 10 }} value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
          <div style={{ ...lbl, marginBottom: 4 }}>Recommendation</div>
          <textarea style={{ ...IS, minHeight: 50, marginBottom: 14 }} value={draft.recommendation} onChange={(e) => setDraft({ ...draft, recommendation: e.target.value })} />
          <button
            style={btn(true)}
            onClick={async () => {
              if (!draft.venture || !draft.title) return;
              await addMemoMut({ item: draft });
              setAdding(false);
              setDraft({ venture: "", title: "", amountRequested: 0, tranche: "Build Tranche (₦20–80m)", summary: "", recommendation: "", status: "Draft" });
            }}
          >
            Save Draft
          </button>
        </div>
      )}

      {/* ── Memo table ── */}
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", gap: 8, padding: 12, flexWrap: "wrap", borderBottom: "1px solid var(--cardBorder)" }}>
          <input aria-label="Search investment memos" style={{ ...IS, maxWidth: 260 }} value={memoSearch} onChange={(e) => setMemoSearch(e.target.value)} placeholder="Search venture or memo…" />
          <select aria-label="Filter memos by status" style={{ ...IS, width: "auto" }} value={memoStatus} onChange={(e) => setMemoStatus(e.target.value)}>
            <option value="">All statuses</option>
            {["Draft", "In Review", "Approved", "Rejected"].map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
          <select aria-label="Sort investment memos" style={{ ...IS, width: "auto" }} value={memoSort} onChange={(e) => setMemoSort(e.target.value)}>
            <option value="recent">Newest first</option>
            <option value="venture">Venture A–Z</option>
            <option value="amount">Amount requested</option>
          </select>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--textMuted)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.8px" }}>
                <th style={{ padding: "12px 22px", fontWeight: 700 }}>Venture</th>
                <th style={{ padding: "12px 12px", fontWeight: 700 }}>Memo</th>
                <th style={{ padding: "12px 12px", fontWeight: 700 }}>Amount</th>
                <th style={{ padding: "12px 12px", fontWeight: 700 }}>Status</th>
                <th style={{ padding: "12px 12px", fontWeight: 700 }}>Meeting</th>
                <th style={{ padding: "12px 12px", fontWeight: 700 }}>Votes</th>
                <th style={{ padding: "12px 22px", fontWeight: 700, textAlign: "right" }} />
              </tr>
            </thead>
            <tbody>
              {memoPagination.visibleItems.map((m) => (
                <tr key={m._id} style={{ borderTop: "1px solid var(--cardBorder)", cursor: "pointer" }} onClick={() => setSelectedId(m._id)}>
                  <td style={{ padding: "12px 22px", fontWeight: 800 }}>{m.venture || "—"}</td>
                  <td style={{ padding: "12px 12px", color: "var(--textMuted)" }}>{m.title || "Untitled"}</td>
                  <td style={{ padding: "12px 12px", fontWeight: 700 }}>{fmt(m.amountRequested)}</td>
                  <td style={{ padding: "12px 12px" }}><Chip value={m.status} /></td>
                  <td style={{ padding: "12px 12px", color: "var(--textMuted)" }}>{m.meetingDate || "—"}</td>
                  <td style={{ padding: "12px 12px", fontWeight: 700 }}>{voteCount[m._id] || 0}</td>
                  <td style={{ padding: "12px 22px", textAlign: "right", color: "var(--accent)", fontWeight: 700, fontSize: 12 }}>Open →</td>
                </tr>
              ))}
              {memos.length === 0 && (
                <tr><td colSpan={7} style={{ padding: "26px 22px", color: "var(--textDim)", fontSize: 13 }}>
                  No memos yet. Draft the first investment memo to start the IC workflow.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div style={{ padding: "0 16px 12px" }}>
          <Pagination {...memoPagination} itemCount={filteredMemos.length} onPageChange={memoPagination.setPage} />
        </div>
      </div>
    </div>
  );
}
