/**
 * components/AssessmentHub.jsx
 *
 * TriumAssess — the full idea assessment centre.
 *
 * Three sub-views accessed via tabs:
 *   Queue  — list of ideas awaiting assessment; supports bulk XLSX upload
 *            and manual idea entry
 *   Assess — step-by-step scoring form: AI pre-score → human review →
 *            submit to Convex
 *   Log    — matrix of all completed assessments with per-assessor scores,
 *            filterable by score type and idea name; exportable to XLSX / CSV
 *
 * Assessment uses 7 weighted criteria totalling 100 points. The AI provides
 * a baseline score; the human assessor accepts, modifies, or overrides each
 * criterion before submitting a final adjudicated total.
 *
 * Props:
 *   portfolio    {Array}    — full portfolio array (used to build the queue)
 *   onUpdateIdea {function} — (id, changes, field, oldVal, newVal) => void
 *   dark         {boolean}  — true when dark theme is active
 *   isMobile     {boolean}  — true on narrow viewports
 *   canAssess    {boolean}  — allows the user to submit assessment scores
 */

import React, { useState, useEffect, useRef, useMemo } from "react";
import * as XLSX from "xlsx";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  countOutstandingForAssessor,
  getAssessableIdeas,
  getAssessedIdeaKeysForAssessor,
} from "../../convex/assessmentWorkload";
import { callClaude, parseJSON, authFetch } from "../utils.js";
import { parseIdeaExcel } from "../utils/ideaExcel.js";
import { submissionAnswerEntries } from "../utils/ideaDetails.js";
import { averageScoresByIdea, latestAssessmentRows } from "../utils/assessmentExport.js";
import { card, cardSm, IS, lbl, btn } from "../styles.js";
import StageBadge from "./ui/StageBadge.jsx";
import Pagination, { PAGE_SIZE, usePaginatedItems } from "./ui/Pagination.jsx";
import { confirmDialog, notifyDialog } from "./ui/DialogHost.jsx";
import { toastSuccess, toastError, friendlyError } from "../toast.js";
import { missingRationales, MIN_RATIONALE_LENGTH } from "../../convex/assessmentRationale";

// ── ASSESSMENT CRITERIA ────────────────────────────────────────────────────────

/**
 * The 7 weighted assessment criteria used in every idea evaluation.
 * Weights sum to 100 — scores within each criterion are capped at its weight.
 * `guide` contains the key considerations shown in the Assessment Guide drawer.
 */
const ASSESS_CRITERIA = [
  { key: "strategic_alignment",   label: "Strategic Alignment",   weight: 20, guide: [
    "Does this idea adhere to our ideation themes?",
    "Is the idea consistent with our long-term vision and goals?",
    "Does the idea fit into our strategy wheel, starting with our discriminating capabilities?",
  ]},
  { key: "customer_problem",      label: "Customer-Problem",      weight: 20, guide: [
    "Does the idea solve a real and specific problem that customers or partners face?",
    "Is the solution something customers would be willing to adopt and pay for?",
    "How well does the solution match the needs and expectations of the target audience?",
  ]},
  { key: "solution_fit",          label: "Solution Fit",          weight: 15, guide: [
    "Can this idea increase our customer base and help us launch in new markets?",
    "Is the estimated market size large enough to make this an attractive opportunity?",
    "Do we understand the market dynamics well enough to become a leading player?",
  ]},
  { key: "market_opportunity",    label: "Market Opportunity",    weight: 15, guide: [
    "What makes this idea unique versus existing competitors' offerings?",
    "Does this idea meaningfully improve processes, enhance or introduce new products?",
    "Can this idea make a significant impact in the market and in people's lives?",
  ]},
  { key: "differentiation",       label: "Differentiation",       weight: 10, guide: [
    "How can this idea continue to grow and remain relevant in the future?",
    "How strong / mature is the competition in this space?",
    "Can we entrench our position and defend against disruption / disintermediation?",
  ]},
  { key: "sustainable_advantage", label: "Sustainable Advantage", weight: 10, guide: [
    "Do we have the resources to bring the idea to life?",
    "Do we have or can we easily acquire the technology or expertise to make this idea work?",
    "Are there any obstacles that can impede successful implementation of the idea?",
  ]},
  { key: "feasibility",           label: "Feasibility",           weight: 10, guide: [
    "Can we build on this idea with additional features / capabilities / offerings?",
    "How easily can this idea expand into new markets / industries / customer segments?",
  ]},
];

// ── DRAFT AUTO-SAVE ─────────────────────────────────────────────────────────
const _draftKey = (ideaName, assessor) =>
  `vanta_draft_${(ideaName || "").trim().toLowerCase()}_${(assessor || "").trim().toLowerCase()}`;

function saveDraft(state) {
  try {
    if (!state?.idea?.name) return;
    localStorage.setItem(_draftKey(state.idea.name, state.assessorName), JSON.stringify({
      manualMode: state.manualMode,
      humanScores: state.humanScores,
      assessorName: state.assessorName,
      assessorRole: state.assessorRole || "",
      aiResult: state.aiResult,
      aiTotal: state.aiTotal,
      tldr: state.tldr,
      overallComments: state.overallComments || "",
      keyStrengths: state.keyStrengths || [],
      keyRisks: state.keyRisks || [],
      savedAt: Date.now(),
    }));
  } catch { /* localStorage unavailable */ }
}

function loadDraft(ideaName, assessor) {
  try {
    const raw = localStorage.getItem(_draftKey(ideaName, assessor));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function clearDraft(ideaName, assessor) {
  try { localStorage.removeItem(_draftKey(ideaName, assessor)); } catch {}
}

// ── GRADE HELPER ──��────────────────────────────────────────────────────────────

/**
 * Maps a numeric score (0–100) to a letter grade and descriptive label.
 *
 * @param {number} score
 * @returns {{ grade: string, label: string, color: string }}
 */
function getGrade(score) {
  // Every grade used to be the same orange, so a scoring scale whose entire
  // job is to rank rendered A* and D identically. Colour now tracks the
  // outcome the score leads to: pass, hold, decline. Tokens rather than
  // literals so both themes follow, and because the brand orange measures
  // 2.80:1 on white — a fill colour, not a type colour.
  if (score >= 86) return { grade: "A*", label: "Outstanding",     color: "var(--success)" };
  if (score >= 76) return { grade: "A",  label: "Excellent",       color: "var(--success)" };
  if (score >= 66) return { grade: "B",  label: "Good",            color: "var(--warning)" };
  if (score >= 57) return { grade: "C",  label: "Average",         color: "var(--warning)" };
  return               { grade: "D",  label: "Below Threshold", color: "var(--danger)" };
}

function canonicalAssessorName(raw) {
  const name = (raw || "").trim().replace(/\s+/g, " ");
  const key = name.toLowerCase();
  if (key === "elizabeth") return "Elizabeth Olagunju";
  if (key === "seyi ahmed" || key === "oluwaseyi ahmed") return "Oluwaseyi Ahmed";
  return name;
}

function SubmissionAnswer({ value }) {
  const url = value && typeof value === "object" && /^https?:\/\//i.test(String(value.url ?? ""))
    ? String(value.url).trim()
    : (typeof value === "string" && /^https?:\/\//i.test(value.trim()) ? value.trim() : "");
  const label = value && typeof value === "object" ? (value.text || value.url) : value;
  return url
    ? <a href={url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", overflowWrap: "anywhere" }}>{label || url}</a>
    : <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{String(label ?? "").trim() || "—"}</span>;
}

/**
 * Read a spreadsheet of *completed* assessments.
 *
 * Distinct from parseIdeaExcel above, which imports ideas that still need
 * assessing and hardcodes not_assessed. This one is for history: rows that
 * already carry a score, a grade and an outcome.
 *
 * Column matching is deterministic rather than AI-assisted. A legacy
 * assessment export has headers, and headers are a reliable signal — sending
 * every row to a model would cost money and latency to be less predictable
 * than a lookup table. Anything it cannot match is reported back rather than
 * silently dropped, so a mis-shaped file is visible before it is imported.
 */
function parseAssessmentExcel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });

        let headerIdx = -1;
        for (let i = 0; i < Math.min(8, rows.length); i++) {
          if (rows[i].filter((c) => String(c).trim()).length > 2) { headerIdx = i; break; }
        }
        if (headerIdx < 0) { reject(new Error("Could not find a header row in the first eight rows.")); return; }

        const headers = rows[headerIdx].map((h) => String(h).toLowerCase().trim());
        const col = (ps) => headers.findIndex((h) => h && ps.some((p) => h.includes(p)));

        const fm = {
          name:     col(["idea name", "idea's name", "initiative", "venture", "name of idea", "idea"]),
          assessor: col(["assessor", "assessed by", "reviewer", "evaluator"]),
          role:     col(["assessor role", "role"]),
          date:     col(["date", "assessed on", "period", "quarter", "month"]),
          sector:   col(["sector", "theme", "industry"]),
          node:     col(["idea node", "node"]),
          human:    col(["human total", "human score", "final score", "total score", "overall score", "score"]),
          ai:       col(["ai total", "ai score", "machine score"]),
          hGrade:   col(["human grade", "final grade", "grade"]),
          aGrade:   col(["ai grade"]),
          result:   col(["result", "outcome", "decision", "recommendation", "status"]),
          comments: col(["comment", "rationale", "summary", "notes", "justification"]),
          strengths: col(["strength", "pros"]),
          risks:    col(["risk", "weakness", "cons", "concern"]),
        };

        if (fm.name < 0) { reject(new Error("No column that looks like an idea name. Expected a header containing \"idea\", \"initiative\" or \"venture\".")); return; }
        if (fm.human < 0 && fm.ai < 0) { reject(new Error("No score column found. Expected a header containing \"score\", \"total\" or \"grade\".")); return; }

        const g = (row, k) => (fm[k] >= 0 ? String(row[fm[k]] ?? "").trim() : "");
        /**
         * A blank cell is not a zero.
         *
         * Number("") is 0 and Number.isFinite(0) is true, so a naive parse
         * turned every empty score into a scored zero — which reads as
         * "assessed and failed outright", a decisive result the source never
         * recorded. Requiring at least one digit keeps blanks as undefined so
         * the row is skipped and reported instead.
         */
        const num = (v) => {
          const cleaned = String(v ?? "").replace(/[^\d.-]/g, "").trim();
          if (!/\d/.test(cleaned)) return undefined;
          const n = Number(cleaned);
          return Number.isFinite(n) ? n : undefined;
        };
        // Strengths and risks are usually one cell holding several items.
        const split = (v) => v ? v.split(/[\n;•]|(?:,\s(?=[A-Z]))/).map((x) => x.trim()).filter(Boolean) : undefined;

        const normaliseResult = (v) => {
          const t = v.toLowerCase();
          if (!t) return undefined;
          if (/pass|approve|proceed|accept/.test(t)) return "passed";
          if (/reserve|hold|defer|park/.test(t))     return "reserved";
          if (/declin|reject|drop|fail/.test(t))     return "declined";
          return undefined;
        };

        const out = [];
        const skipped = [];
        for (const row of rows.slice(headerIdx + 1)) {
          const name = g(row, "name");
          if (name.length < 2) continue;
          const human = num(g(row, "human"));
          const ai    = num(g(row, "ai"));
          if (human === undefined && ai === undefined) { skipped.push(name); continue; }
          out.push({
            ideaName: name,
            assessorName: g(row, "assessor") || undefined,
            assessorRole: g(row, "role") || undefined,
            date:     g(row, "date") || undefined,
            sector:   g(row, "sector") || g(row, "node") || undefined,
            humanTotal: human, aiTotal: ai,
            humanGrade: g(row, "hGrade") || undefined,
            aiGrade:    g(row, "aGrade") || undefined,
            result:   normaliseResult(g(row, "result")),
            overallComments: g(row, "comments") || undefined,
            keyStrengths: split(g(row, "strengths")),
            keyRisks:     split(g(row, "risks")),
          });
        }

        if (!out.length) { reject(new Error("Found the headers but no rows carrying a score.")); return; }
        resolve({ rows: out, skipped, matched: Object.entries(fm).filter(([, i]) => i >= 0).map(([k]) => k) });
      } catch (err) { reject(err); }
    };
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsArrayBuffer(file);
  });
}

// ── COMPONENT ──────────────────────────────────────────────────────────────────

/**
 * Assessing an idea records the verdict. It does not move the idea.
 *
 * An earlier version promoted a passed idea straight into the portfolio, and
 * that was wrong for a reason the Idea Bank itself makes obvious: the bank has
 * a Passed lane. If passing moved the idea out, that lane could never hold
 * anything, and the board would show three outcomes out of four.
 *
 * Assessment and placement are two decisions by two people at two times. The
 * verdict lands here and shows on the board immediately; moving a passed idea
 * into the portfolio is a separate, deliberate act from the Idea Bank drawer.
 *
 * The phase mirrors the result so the lane resolves the same way whichever
 * field the board reads — normaliseResult falls back from assessmentResult to
 * phase, and leaving the two disagreeing is how an idea ends up filed under
 * one verdict while displaying another.
 */
export default function AssessmentHub({
  portfolio, dark, isMobile, isAdmin, isSuperAdmin = false, canAssess = false,
  canCompleteAssessment = false, canManageAssessment = false, canImport = false,
  canSyncMonday = false, canSendReminders = false, canViewAssessment = true,
}) {
  // ── Sub-view navigation ────────────────────────────────────────────────────
  const [subView, setSubView] = useState("queue");

  // ── Convex data ────────────────────────────────────────────────────────────
  // Declared before the queries that read them: the component body runs
  // top-down, so a useState below a useQuery that references it is a
  // temporal-dead-zone crash on first render, not a lint nit.
  const [logYear,    setLogYear]    = useState("All");
  const [logQuarter, setLogQuarter] = useState("All");
  const [importing,  setImporting]  = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [queueSearch, setQueueSearch] = useState("");
  const [queueView, setQueueView] = useState("released");

  const cvxAssessments    = useQuery(api.assessments.list, {
    year:    logYear    === "All" ? undefined : Number(logYear),
    quarter: logQuarter === "All" ? undefined : Number(logQuarter),
  });
  const cvxAssessmentsWithArchived = useQuery(api.assessments.list, {
    year:    logYear    === "All" ? undefined : Number(logYear),
    quarter: logQuarter === "All" ? undefined : Number(logQuarter),
    includeArchived: true,
  });
  const cvxAllAssessments = useQuery(api.assessments.list, {});
  const cvxAllWithArchived = useQuery(api.assessments.list, { includeArchived: true });
  const periodInfo        = useQuery(api.assessments.periods) ?? { years: [], byYear: {}, undated: 0, total: 0 };
  const importAssessments = useMutation(api.assessments.importBatch);
  const cvxUsers          = useQuery(api.userRoles.listAssessors, canViewAssessment ? {} : "skip");
  const cvxAllRoles       = useQuery(api.userRoles.list, (isAdmin || isSuperAdmin) ? {} : "skip");
  const currentMembership = useQuery(api.userRoles.getCurrentRole);
  const currentProfile    = useQuery(api.userProfiles.current);
  const cvxQueueItems     = useQuery(api.assessQueue.list) ?? [];
  const saveAssessmentMut    = useMutation(api.assessments.save);
  const archiveIdeaMut       = useMutation(api.assessments.archiveIdea);
  const unarchiveIdeaMut     = useMutation(api.assessments.unarchiveIdea);
  const uploadUrlMut         = useMutation(api.assessQueue.generateUploadUrl);
  const addFromIntakeMut     = useMutation(api.portfolio.addFromIntake);
  const pushToMondayAct      = useAction(api.mondayPush.pushEntry);
  const workloadAct          = useAction(api.assessmentReminders.workload);
  const sendRemindersAct     = useAction(api.assessmentReminders.send);
  const removeFromQueueMut   = useMutation(api.assessQueue.remove);
  const completeIdeaMut      = useMutation(api.assessments.completeIdea);
  const setIdeaSelectedMut   = useMutation(api.assessments.setSelected);
  const registerUploadedFileMut = useMutation(api.uploadedFiles.register);

  const assessments       = cvxAssessments ?? [];
  const allAssessments    = useMemo(() => cvxAllAssessments ?? [], [cvxAllAssessments]);
  const ideaComplete      = useMemo(() => {
    const map = {};
    [...portfolio, ...cvxQueueItems].forEach((item) => {
      if (item.assessmentComplete) map[item.name] = true;
    });
    return map;
  }, [portfolio, cvxQueueItems]);

  const cvxAssessorsFromRoles = useMemo(() => {
    const list = [];
    if (cvxUsers && Array.isArray(cvxUsers)) {
      list.push(...cvxUsers);
    }
    if (cvxAllRoles && Array.isArray(cvxAllRoles)) {
      cvxAllRoles.filter((u) => u.isAssessor).forEach((u) => {
        if (!list.some((existing) => existing.email?.toLowerCase() === u.email?.toLowerCase())) {
          list.push(u);
        }
      });
    }
    return list;
  }, [cvxUsers, cvxAllRoles]);

  const allAssessorNames  = useMemo(() => {
    const names = new Set();
    cvxAssessorsFromRoles.forEach((u) => {
      const n = canonicalAssessorName(u.name || u.email);
      if (n) names.add(n);
    });
    // Also include assessors from completed assessments
    allAssessments.forEach((a) => {
      const n = canonicalAssessorName(a.assessorName);
      if (n) names.add(n);
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [cvxAssessorsFromRoles, allAssessments]);

  // ── Queue state ────────────────────────────────────────────────────────────
  // Uploaded / manually-added ideas live in Convex (shared across all assessors)

  // Session assessor name — persisted so the filter survives page refresh
  const sessionAssessorName = canonicalAssessorName(currentMembership?.name || currentMembership?.email || "");

  // ── Assessment session state ───────────────────────────────────────────────
  const [assessing,       setAssessing]       = useState(null);
  const [aiLoading,       setAiLoading]       = useState(false);
  const [aiErr,           setAiErr]           = useState("");
  const [submitting,      setSubmitting]      = useState(false);
  const [submitOk,        setSubmitOk]        = useState("");

  // Admin shortcut: mark an idea as assessed without running the full flow
  const [completingIdea, setCompletingIdea] = useState(null);

  // Log tab state
  const [logSearch,    setLogSearch]    = useState("");
  const [logPage,      setLogPage]      = useState(0);
  const [logSort,      setLogSort]      = useState("recent");
  const [nodeFilter,   setNodeFilter]   = useState("All");
  const [logScoreType, setLogScoreType] = useState("human");

  // Export picker state
  const [showExportPicker, setShowExportPicker] = useState(false);
  const [exportSelected, setExportSelected] = useState(new Set());
  const [archiveSelecting, setArchiveSelecting] = useState(false);
  const [archiveSelected, setArchiveSelected] = useState(new Set());

  // Assessment guide drawer
  const [showGuide,   setShowGuide]   = useState(false);
  const [guideActive, setGuideActive] = useState(null);

  // Idea detail drawer
  const [showIdeaDetail, setShowIdeaDetail] = useState(false);
  const [expandedIdeaDetails, setExpandedIdeaDetails] = useState({});

  const openIdeaDetails = () => {
    setExpandedIdeaDetails({});
    setShowIdeaDetail(true);
  };

  // Manual idea entry form
  const [showManual, setShowManual] = useState(false);
  const [manual,     setManual]     = useState({
    name: "", sector: "", submitter: "", description: "", problem: "",
    solution: "", targetCustomer: "", goToMarket: "", monetization: "", similarSolutions: "",
  });

  const xlsxRef  = useRef();
  const importRef = useRef();
  const fileRef   = useRef();
  const [fileUploading, setFileUploading] = useState(false);
  const [pendingFile,  setPendingFile]  = useState(null);
  const [pushingId,    setPushingId]    = useState(null);
  const [origination,  setOrigination]  = useState("External");
  const [reminderData,   setReminderData]   = useState(null);
  const [reminderPicked, setReminderPicked] = useState([]);
  const [reminderNote,   setReminderNote]   = useState("");
  const [reminderBusy,   setReminderBusy]   = useState(false);
  const [methodFor,    setMethodFor]    = useState(null);
  const [customOrigination, setCustomOrigination] = useState("");

  // ── Derived queue ──────────────────────────────────────────────────────────
  // Portfolio ideas that haven't been fully assessed
  const portfolioQueue = portfolio.filter((p) => p.assessmentStatus !== "assessed");
  // Convex-queued uploaded ideas not already in the active portfolio
  const uploadQueue    = cvxQueueItems.filter(
    (q) => !portfolio.find((p) => (p.name || "").trim().toLowerCase() === (q.name || "").trim().toLowerCase())
  );
  const allQueue = [
    ...portfolioQueue.map((p) => ({ ...p, _source: "portfolio" })),
    ...uploadQueue.map((q) => ({ ...q, _source: "queue" })),
  ];

  // Ideas this assessor has already submitted (by name match)
  const myAssessedIdeas = getAssessedIdeaKeysForAssessor(
    { name: currentMembership?.name, email: currentMembership?.email },
    allAssessments,
  );

  // Queue filtered to show only ideas the current assessor hasn't yet scored
  const selectedQueue = allQueue.filter((q) => q.assessmentSelected === true);
  const myQueue = selectedQueue.filter((q) => !myAssessedIdeas.has((q.name || "").trim().toLowerCase()));

  // Released view shows only unassessed ideas; assessed ones appear in a
  // separate "Completed by you" section below the queue.
  const myCompletedQueue = selectedQueue.filter((q) => myAssessedIdeas.has((q.name || "").trim().toLowerCase()));
  const baseQueue = queueView === "all" ? allQueue : myQueue;

  /**
   * Idea nodes present in the queue, for the filter.
   *
   * Submissions arrive from several nodes and only some are ours to progress,
   * so this is the first cut a reviewer makes — before reading a single idea.
   * Built from what is actually in the queue rather than a fixed list, so a
   * new node appears the moment one submits.
   */
  /**
   * Channels already in use, plus the ones worth offering from the start.
   *
   * Read from the portfolio rather than hardcoded so the list reflects how
   * ideas have actually been arriving, and a channel someone adds once is
   * there for everyone next time.
   */
  const originationOptions = useMemo(() => {
    const seen = new Set(
      portfolio.map((p) => (p.origination || "").trim()).filter(Boolean),
    );
    for (const d of ["External", "Trium Internal", "Ecosystem Referral", "Partner", "Inbound Email"]) seen.add(d);
    return [...seen].sort((a, b) => (a === "External" ? -1 : b === "External" ? 1 : a.localeCompare(b)));
  }, [portfolio]);

  const queueNodes = useMemo(
    () => ["All", ...new Set(baseQueue.map((q) => (q.ideaNode || "").trim()).filter(Boolean))].sort(
      (a, b) => (a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b)),
    ),
    [baseQueue],
  );

  const nodeQueue = nodeFilter === "All"
    ? baseQueue
    : baseQueue.filter((q) => (q.ideaNode || "").trim() === nodeFilter);
  const normalizedQueueSearch = queueSearch.trim().toLowerCase();
  const displayQueue = nodeQueue.filter((idea) =>
    !normalizedQueueSearch || (idea.name || "").toLowerCase().includes(normalizedQueueSearch)
  );
  const queuePagination = usePaginatedItems(
    displayQueue,
    `${queueView}|${nodeFilter}|${normalizedQueueSearch}`,
  );
  useEffect(() => { setLogPage(0); }, [logSearch, logYear, logQuarter, logSort]);

  // Auto-save draft when assessor modifies scores/rationales
  useEffect(() => {
    if (!assessing?.aiResult && !assessing?.manualMode) return;
    const t = setTimeout(() => saveDraft(assessing), 800);
    return () => clearTimeout(t);
  }, [assessing?.humanScores, assessing?.overallComments, assessing?.assessorRole]);

  // Aggregate stats for the Queue tab header — always shows remaining for this assessor
  const qCount = queueView === "all" ? allQueue.length : myQueue.length;
  const logCount = assessments.length;
  const avgScore = logCount > 0
    ? Math.round(assessments.reduce((s, a) => s + a.humanTotal, 0) / logCount)
    : null;

  // ── Start assessment ──��────────────────────────────────────────────────────
  /**
   * Initialises the assessment session for the given idea.
   * Default human scores start at 50% of each criterion's maximum weight.
   */
  /**
   * Open an entry's own page without committing to a scoring method.
   *
   * The queue's job is to say what needs looking at; the entry's page is where
   * you read it and decide. Choosing manual or AI-assisted in the queue asked
   * "how will you score this?" before the idea had been read, and expanding a
   * row in place kept the reading squeezed into a list.
   *
   * It lands on the assessment page itself, which already carries Idea Details
   * and Assessment Guide as things you open when you want them. Scores start
   * blank rather than pre-filled, so nothing has been asserted about the idea
   * before a method is chosen.
   */
   const openEntryPage = (idea) => {
    const existing = allAssessments.find((a) =>
      (a.ideaName || "").trim().toLowerCase() === (idea.name || "").trim().toLowerCase()
      && canonicalAssessorName(a.assessorName).toLowerCase() === sessionAssessorName.toLowerCase()
    );
    if (existing) { editAssessment(existing); return; }
    const draft = loadDraft(idea.name, sessionAssessorName);
    if (draft?.aiResult) {
      setAssessing({ ...draft, idea });
      setAiErr("");
      setSubmitOk("");
      setSubView("assess");
      return;
    }
     setAssessing({
      idea, manualMode: false,
      humanScores: Object.fromEntries(
        ASSESS_CRITERIA.map((c) => [c.key, { score: 0, action: null, reason: "", rationale: "" }])
      ),
      assessorName: sessionAssessorName, assessorRole: currentProfile?.title || "",
      aiResult: null, aiTotal: 0, tldr: null,
      overallComments: "", keyStrengths: [], keyRisks: [],
    });
    setAiErr("");
    setSubmitOk("");
    setSubView("assess");
  };

  const startAssess = (idea) => {
    setAssessing({
      idea, manualMode: false,
      assessorName: sessionAssessorName, assessorRole: currentProfile?.title || "",
      aiResult: null, aiTotal: 0, tldr: null,
      humanScores: Object.fromEntries(
        ASSESS_CRITERIA.map((c) => [c.key, { score: (c.weight * 0.5) | 0, action: null, reason: "", rationale: "" }])
      ),
      overallComments: "", keyStrengths: [], keyRisks: [],
    });
    setAiErr("");
    setSubmitOk("");
    setSubView("assess");
  };

  const startManualAssess = (idea) => {
    setAssessing({
      idea, manualMode: true,
      assessorName: sessionAssessorName, assessorRole: currentProfile?.title || "",
      aiResult: null, aiTotal: 0, tldr: null,
      humanScores: Object.fromEntries(
        ASSESS_CRITERIA.map((c) => [c.key, { score: 0, action: "manual", reason: "", rationale: "" }])
      ),
      overallComments: "", keyStrengths: [], keyRisks: [],
    });
    setAiErr("");
    setSubmitOk("");
    setSubView("assess");
  };

  const editAssessment = (record) => {
    const idea = [...portfolio, ...cvxQueueItems].find(
      (p) => (p.name || "").trim().toLowerCase() === (record.ideaName || "").trim().toLowerCase()
    ) || { name: record.ideaName };
    const humanScores = {};
    ASSESS_CRITERIA.forEach((c) => {
      const cr = (record.criteria || {})[c.key] || {};
      humanScores[c.key] = {
        score: cr.humanScore ?? cr.aiScore ?? 0,
        action: cr.humanScore != null ? "manual" : null,
        reason: cr.reason || "",
        rationale: cr.rationale || "",
      };
    });
    // Reconstruct aiResult from saved criteria so the scoring UI renders
    // without requiring a fresh AI run.
    const savedAiResult = record.aiResult || (record.criteria ? {
      criteria: Object.fromEntries(
        ASSESS_CRITERIA.map((c) => {
          const cr = (record.criteria || {})[c.key] || {};
          return [c.key, { score: cr.aiScore ?? cr.humanScore ?? 0, rationale: cr.rationale || "" }];
        })
      ),
      overall_comments: record.overallComments || "",
      key_strengths: record.keyStrengths || [],
      key_risks: record.keyRisks || [],
    } : null);
    setAssessing({
      idea,
      manualMode: record.assessmentType === "manual",
      assessorName: record.assessorName || sessionAssessorName,
      assessorRole: record.assessorRole || currentProfile?.title || "",
      aiResult: savedAiResult,
      aiTotal: record.aiTotal || ASSESS_CRITERIA.reduce((s, c) => s + ((record.criteria || {})[c.key]?.aiScore ?? 0), 0),
      tldr: record.tldr || null,
      humanScores,
      overallComments: record.overallComments || "",
      keyStrengths: record.keyStrengths || [],
      keyRisks: record.keyRisks || [],
      editingKey: record.key,
    });
    setAiErr("");
    setSubmitOk("");
    setSubView("assess");
  };

  // ── Run AI pre-score ───────────────────────────────────────────────────────
  /**
   * Sends the idea context to Claude and populates the humanScores with the
   * AI-suggested scores (pre-loaded as "accepted" actions).
   */
  const runAI = async () => {
    if (!assessing) return;
    setAiLoading(true);
    setAiErr("");

    const { idea } = assessing;
    const ctx = [
      idea.description || idea.problem || "",
      idea.solution || "",
      idea.targetCustomer || "",
      idea.goToMarket || "",
      idea.monetization || idea.expectedRevenue || "",
      idea.similarSolutions || "",
      idea.additional || "",
    ].filter(Boolean).join("\n\n");

    const criteriaSchema = ASSESS_CRITERIA.map(
      (c) => `"${c.key}":{"score":"INT_0_${c.weight}","rationale":"STRING"}`
    ).join(",");
    const systemPrompt = `You are a strict African venture capital analyst evaluating business ideas for Trium Limited, a Nigerian venture studio. Penalise vagueness, hype, saturation, copy-paste Western models, and poor Nigeria/Africa realism.

Score across exactly ${ASSESS_CRITERIA.length} criteria. Each score must be an integer within the allowed range.

You MUST reply with ONLY a single valid JSON object. No markdown, no code fences, no comments, no extra text before or after the JSON. Every string value must use double quotes and must not contain unescaped newlines or special characters.

JSON schema:
{"criteria":{${criteriaSchema}},"overall_comments":"STRING","key_strengths":["STRING","STRING","STRING"],"key_risks":["STRING","STRING","STRING"],"tldr":{"problem":"STRING","solution":"STRING","customers":"STRING","go_to_market":"STRING","monetization":"STRING","competitors":"STRING"}}`;

    const prompt = `Idea Name: "${idea.name || "Unnamed"}"
Context:
${ctx.slice(0, 3500)}`;

    let rawText = "";
    try {
      let data;
      for (let attempt = 0; attempt < 2; attempt++) {
        const prefill = '{"criteria":{';
        rawText = prefill + await callClaude(prompt, 4096, {
          model: "claude-haiku-5-5",
          system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
          prefill,
        });
        try { data = parseJSON(rawText); break; } catch (parseErr) {
          if (attempt === 1) throw parseErr;
          console.warn("AI parse retry after:", parseErr.message, rawText?.slice(0, 200));
        }
      }
      const aiTotal = ASSESS_CRITERIA.reduce(
        (s, c) => s + (data.criteria?.[c.key]?.score || 0), 0
      );
      setAssessing((prev) => ({
        ...prev,
        aiResult: data,
        aiTotal,
        tldr: data.tldr || null,
        humanScores: Object.fromEntries(
          ASSESS_CRITERIA.map((c) => [
            c.key,
            {
              score:     data.criteria?.[c.key]?.score ?? 0,
              action:    "accepted",
              reason:    "",
              rationale: data.criteria?.[c.key]?.rationale || "",
            },
          ])
        ),
        overallComments: data.overall_comments || "",
        keyStrengths:    data.key_strengths || [],
        keyRisks:        data.key_risks || [],
      }));
      saveDraft({
        idea, manualMode: false,
        assessorName: assessing.assessorName, assessorRole: assessing.assessorRole || "",
        aiResult: data, aiTotal, tldr: data.tldr || null,
        humanScores: Object.fromEntries(
          ASSESS_CRITERIA.map((c) => [c.key, { score: data.criteria?.[c.key]?.score ?? 0, action: "accepted", reason: "", rationale: data.criteria?.[c.key]?.rationale || "" }])
        ),
        overallComments: data.overall_comments || "",
        keyStrengths: data.key_strengths || [],
        keyRisks: data.key_risks || [],
      });
    } catch (e) {
      console.error("AI raw response:", rawText?.slice(0, 500));
      setAiErr("AI scoring failed: " + e.message);
    }
    setAiLoading(false);
  };

  /**
   * Per-criterion entries as they will be saved, so the R-13 rationale check
   * (and its inline messages) judge exactly what the server will judge.
   */
  const criteriaForCheck = (a) => Object.fromEntries(
    ASSESS_CRITERIA.map((c) => [c.key, {
      label:     c.label,
      action:    a.humanScores[c.key]?.action || (a.manualMode ? "manual" : "accepted"),
      reason:    a.humanScores[c.key]?.reason || "",
      rationale: a.humanScores[c.key]?.rationale || "",
    }])
  );

  // ── Update a single human score field ─────────────────────────────────────
  const updScore = (key, field, value) =>
    setAssessing((prev) => ({
      ...prev,
      humanScores: {
        ...prev.humanScores,
        [key]: { ...prev.humanScores[key], [field]: value },
      },
    }));

  // ── Submit the completed assessment ───────────────────────────────────────
  /**
   * Builds the assessment record, saves it to Convex and /api/assess,
   * and updates the portfolio item's assessment status.
   */
  const submitAssessment = async () => {
    if (!assessing || !assessing.assessorName.trim()) return;
    if (!assessing.assessorRole?.trim()) {
      toastError("Role required", "Please enter your Role / Title before submitting.");
      return;
    }
    if (!assessing.manualMode && !assessing.aiResult) return;
    // R-13: every score needs a written comment. The button is disabled while
    // any is missing; this is the backstop, and the server checks again.
    const missing = missingRationales(criteriaForCheck(assessing));
    if (Object.keys(missing).length > 0) {
      toastError("Comments required", `Every score needs a written comment of at least ${MIN_RATIONALE_LENGTH} characters.`);
      return;
    }

    const { idea, manualMode, assessorRole, humanScores, aiTotal, overallComments, keyStrengths, keyRisks } = assessing;
    const humanTotal = ASSESS_CRITERIA.reduce((s, c) => s + (humanScores[c.key]?.score ?? 0), 0);

    const entry = {
      key:       assessing.editingKey || ("asmnt_" + Date.now()),
      ideaName:  idea.name,
      submitter: idea.submitter || idea.lead || "—",
      sector:    idea.sector || "—",
      assessorRole,
      date:      new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      aiTotal:    manualMode ? 0 : aiTotal,
      humanTotal,
      aiGrade:    manualMode ? "N/A" : getGrade(aiTotal).grade,
      humanGrade: getGrade(humanTotal).grade,
      assessmentType: manualMode ? "manual" : "ai_assisted",
      overallComments: overallComments || "",
      keyStrengths:    keyStrengths || [],
      keyRisks:        keyRisks || [],
      criteria: Object.fromEntries(
        ASSESS_CRITERIA.map((c) => [
          c.key,
          {
            label:      c.label,
            weight:     c.weight,
            aiScore:    manualMode ? null : (assessing.aiResult?.criteria?.[c.key]?.score ?? 0),
            humanScore: humanScores[c.key]?.score ?? 0,
            action:     humanScores[c.key]?.action || (manualMode ? "manual" : "accepted"),
            reason:     humanScores[c.key]?.reason || "",
            rationale:  humanScores[c.key]?.rationale || "",
          },
        ])
      ),
    };

    setSubmitting(true);
    try {
      await saveAssessmentMut(entry);
    } catch (e) {
      console.error("Submit error:", e?.message || e);
      toastError("Could not save assessment", friendlyError(e));
      setSubmitting(false);
      return;
    }
    // Idea stays in the queue — other assessors still need to score it.
    // It disappears from THIS assessor's queue automatically (myAssessedIdeas filter).
    // Admin uses "Mark Assessed" (portfolio items) or "Remove" (uploaded items)
    // to close it out once all assessors are done.

    clearDraft(idea.name, assessing.assessorName);
    setSubmitOk(
      `✓ Assessment saved · ${humanTotal}/100 · Grade ${getGrade(humanTotal).grade} — ${getGrade(humanTotal).label}`
    );
    setAssessing(null);
    setSubView("log");
    setSubmitting(false);
  };

  // ── Build assessment matrix for export ────────────────────────────────────
  /**
   * Returns rows for the per-idea × per-assessor score matrix.
   * Used by both the Log table and the XLSX export.
   *
   * @param {"human"|"ai"} scoreType
   * @returns {Array<Array>}
   */
  const openExportPicker = () => {
    const all = cvxAllWithArchived ?? [];
    if (!all.length) return;
    const ideaNames = [...new Set(all.map((a) => a.ideaName))];
    const recentFirst = ideaNames.sort((a, b) => {
      const aMax = Math.max(...all.filter((r) => r.ideaName === a).map((r) => r._creationTime || 0));
      const bMax = Math.max(...all.filter((r) => r.ideaName === b).map((r) => r._creationTime || 0));
      return bMax - aMax;
    });
    setExportSelected(new Set(recentFirst.filter((name) => !all.find((r) => r.ideaName === name && r.archived))));
    setShowExportPicker(true);
  };

  const exportXLSX = (selectedIdeas) => {
    const sourceAssessments = (cvxAllWithArchived ?? []).filter((a) => selectedIdeas.has(a.ideaName));
    if (!sourceAssessments.length) return;
    const headersTop = ["S/N", "Name of Idea", "Link to Idea", "Sector", "Full Name of Assessor", "Role of Assessor", "Assessment Date", "", "ASSESSMENT CRITERIA", "", "", "", "", "", "", "SCORING", "", "", "", "Assessor's Comments"];
    const headersSub = ["", "", "", "", "", "", "", "", ...ASSESS_CRITERIA.map((c) => `${c.label} [${c.weight}]`), "Total Score (100)", "Individual Rating", "AVG.\nScore", "AVG.\nRating", ""];
    const aoa = [headersTop, headersSub];
    const wb = XLSX.utils.book_new();
    const byIdea = new Map();
    const allLatestRows = latestAssessmentRows(sourceAssessments, (name) =>
      canonicalAssessorName(name).toLowerCase()
    );
    for (const a of allLatestRows) {
      const ideaKey = a.ideaName;
      if (!byIdea.has(ideaKey)) byIdea.set(ideaKey, new Map());
      const byAssessor = byIdea.get(ideaKey);
      const assessorKey = canonicalAssessorName(a.assessorName).toLowerCase();
      byAssessor.set(assessorKey, a);
    }
    const merges = [
      ...[0, 1, 2, 3, 4, 5, 6, 19].map((c) => ({ s: { r: 0, c }, e: { r: 1, c } })),
      { s: { r: 0, c: 8 }, e: { r: 0, c: 14 } },
      { s: { r: 0, c: 15 }, e: { r: 0, c: 18 } },
    ];
    const averages = new Map([...averageScoresByIdea(
      sourceAssessments,
      (name) => canonicalAssessorName(name).toLowerCase(),
    )].map(([name, average]) => [
      name,
      { ...average, grade: getGrade(average.score).grade },
    ]));
    let serial = 1;
    for (const [ideaName, byAssessor] of byIdea) {
      const records = [...byAssessor.values()].sort((a, b) => a.assessorName.localeCompare(b.assessorName));
      const idea = portfolio.find((row) => row.name === ideaName)
        || cvxQueueItems.find((row) => row.name === ideaName)
        || {};
      const firstRow = aoa.length;
      for (const a of records) {
        aoa.push([
          serial, ideaName, idea.externalUrl || idea.mondayUrl || idea.ideaUrl || idea.url || "",
          idea.sector || a.sector || "", canonicalAssessorName(a.assessorName), a.assessorRole || "",
          a.date || "", "",
          ...ASSESS_CRITERIA.map((criterion) => (a.criteria || {})[criterion.key]?.humanScore ?? ""),
          a.humanTotal ?? "", a.humanGrade || (a.humanTotal != null ? getGrade(a.humanTotal).grade : ""),
          "", "", a.overallComments || "",
        ]);
        serial++;
      }
      const lastRow = aoa.length - 1;
      if (lastRow > firstRow) {
        for (const c of [0, 1, 2, 3, 17, 18]) merges.push({ s: { r: firstRow, c }, e: { r: lastRow, c } });
      }
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    for (let row = 2; row < aoa.length; row++) {
      const target = String(aoa[row][2] || "");
      const address = XLSX.utils.encode_cell({ r: row, c: 2 });
      if (/^https?:\/\//i.test(target) && ws[address]) ws[address].l = { Target: target };
    }
    ws["!merges"] = merges;
    ws["!cols"] = [8, 32, 34, 20, 27, 23, 18, 3, ...ASSESS_CRITERIA.map(() => 25), 20, 19, 15, 15, 42].map((wch) => ({ wch }));
    // Calculated values are included for previewers, with Excel formulas so
    // averages recalculate if someone later edits an individual score.
    let cursor = 2;
    for (const [ideaName, byAssessor] of byIdea) {
      const rowsForIdea = [...byAssessor.values()];
      const start = cursor + 1;
      const end = cursor + rowsForIdea.length;
      const scoreAddress = XLSX.utils.encode_cell({ r: cursor, c: 17 });
      const ratingAddress = XLSX.utils.encode_cell({ r: cursor, c: 18 });
      const average = averages.get(ideaName);
      if (rowsForIdea.length && typeof average?.score === "number") {
        ws[scoreAddress] = { t: "n", v: average.score, f: `AVERAGE(P${start}:P${end})` };
        ws[ratingAddress] = { t: "str", v: average.grade, f: `IF(R${start}>=86,"A*",IF(R${start}>=76,"A",IF(R${start}>=66,"B",IF(R${start}>=57,"C","D"))))` };
      }
      cursor = end;
    }
    wb.Workbook = { ...(wb.Workbook || {}), CalcPr: { fullCalcOnLoad: true, forceFullCalc: true } };
    XLSX.utils.book_append_sheet(wb, ws, "Assessment Log");
    XLSX.writeFile(wb, `Trium_Assessments_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // ── CSV export ─────────────────────────────────────────────────────────────
  const exportCSV = () => {
    if (!assessments.length) return;
    const hdrs = ["Idea Name","Submitter","Sector","Assessor","Role","Date","AI Total","Human Total","Grade","Overall Comments"];
    const rows = assessments.map((a) => [
      `"${(a.ideaName || "").replace(/"/g, '""')}"`,
      `"${(a.submitter || "").replace(/"/g, '""')}"`,
      `"${(a.sector || "").replace(/"/g, '""')}"`,
      `"${(a.assessorName || "").replace(/"/g, '""')}"`,
      `"${(a.assessorRole || "").replace(/"/g, '""')}"`,
      a.date, a.aiTotal, a.humanTotal, a.humanGrade,
      `"${(a.overallComments || "").replace(/"/g, '""')}"`,
    ]);
    const csv  = [hdrs.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url;
    a.download = `Trium_Assessments_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Bulk upload handler ────────────────────────────────────────────────────
  const handleXLSXUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const ideas = await parseIdeaExcel(file);
      if (!ideas.length) { notifyDialog({ title: "Nothing to import", message: "No valid ideas were found in that file. Check that it has a name column and at least one data row.", tone: "danger" }); return; }
      const uploadUrl = await uploadUrlMut();
      const uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!uploadResponse.ok) throw new Error("The workbook could not be saved to file storage.");
      const { storageId } = await uploadResponse.json();
      await registerUploadedFileMut({
        fileId: storageId,
        fileName: file.name,
        fileType: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        fileSize: file.size,
        source: "Excel idea import",
      });
      let added = 0;
      let duplicates = 0;
      for (const idea of ideas) {
        const { assessmentStatus: _status, ...fields } = idea;
        const result = await addFromIntakeMut({
          name: idea.name,
          fields: { ...fields, submittedAt: idea.submittedAt || Date.now() },
          origination: "External",
          sourceFileId: storageId,
          sourceFileName: file.name,
          sourceFileType: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        if (result.status === "created") added++;
        else duplicates++;
      }
      const detail = [
        added ? `${added} new idea${added === 1 ? "" : "s"} added to the Idea Bank` : null,
        duplicates ? `${duplicates} existing idea${duplicates === 1 ? "" : "s"} updated` : null,
        `Original workbook saved to Uploaded Files. ${ideas[0].submissionData.length} submission columns were retained for every idea.`,
        "Choose which ideas to release to assessors.",
      ].filter(Boolean).join(". ");
      notifyDialog({ title: "Upload complete", message: detail, tone: "success" });
    } catch (e) { notifyDialog({ title: "Upload failed", message: friendlyError(e), tone: "danger" }); }
    e.target.value = "";
  };

  // ── Add manual idea ────────────────────────────────────────────────────────
  const addManual = async () => {
    if (!manual.name.trim()) return;
    const { name, ...fields } = manual;
    try {
      /**
       * Filed into the Idea Bank, not a separate queue table.
       *
       * Uploads used to go to `assessQueue`, which the Idea Bank does not
       * read — so an uploaded deck showed up in the assessment queue and
       * nowhere else. Same destination as a Monday submission now, so an idea
       * behaves the same way whichever door it came through.
       *
       * The document travels with it. Blank fields save blank: an unanswered
       * question is a fact about the submission, and filler would be worse
       * than the gap.
       */
      await addFromIntakeMut({
        name: name.trim(),
        fields,
        origination: origination === "__custom" ? customOrigination.trim() : origination,
        sourceFileId:   pendingFile?.fileId,
        sourceFileName: pendingFile?.fileName,
        sourceFileType: pendingFile?.fileType,
      });
      toastSuccess("Added to the Idea Bank", "Awaiting assessment, and in the assessment queue.");
      setManual({ name: "", sector: "", submitter: "", description: "", problem: "",
        solution: "", targetCustomer: "", goToMarket: "", monetization: "", similarSolutions: "" });
      setPendingFile(null);
      setCustomOrigination("");
      setShowManual(false);
    } catch (err) {
      toastError("Could not add the idea", friendlyError(err));
    }
  };

  /** Push a queued entry onto the Monday board. */
  const pushToMonday = async (entry) => {
    // Rows reach this list from two shapes: Convex docs carrying _id, and the
    // App-normalised portfolio objects carrying id. Reading only _id left the
    // button permanently disabled for the latter.
    const id = entry._id ?? entry.id;
    setPushingId(id);
    try {
      const res = await pushToMondayAct({ id, entry });
      // Says which of the two happened. Reporting "columns filled" when the
      // board refused the write would be the more comfortable message and the
      // false one.
      const detail = res.columnsWritten
        ? [
            res.filled.length ? `${res.filled.length} columns filled` : null,
            res.skipped.length ? `${res.skipped.length} left blank` : null,
          ].filter(Boolean).join(" · ") || "Item created on the board."
        : "The board would not accept column writes from this account, so the detail was posted as an update on the item instead.";
      toastSuccess("Sent to Monday", detail);
    } catch (err) {
      toastError("Could not send to Monday", friendlyError(err));
    }
    setPushingId(null);
  };

  // ── File upload (PDF / DOCX / PPTX) → parse via Claude → prefill form ──────
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const supported = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.ms-powerpoint",
    ];
    if (!supported.includes(file.type)) {
      notifyDialog({ title: "Unsupported file type", message: "Please upload a PDF, DOCX, or PPTX file.", tone: "danger" });
      return;
    }
    if (file.size > 10_000_000) { notifyDialog({ title: "File too large", message: "The maximum upload size is 10 MB.", tone: "danger" }); return; }
    setFileUploading(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result.split(",")[1]);
        reader.onerror = () => reject(new Error("File read error"));
        reader.readAsDataURL(file);
      });

      /**
       * Keep the document, not just what was read out of it.
       *
       * The file used to be posted to the parser and then dropped, so the deck
       * an assessment was based on existed nowhere afterwards. An extraction is
       * a reading of a source, and a reading nobody can check against its
       * source is not evidence. Stored before parsing, so a parser failure
       * still leaves the file in hand.
       */
      const uploadUrl = await uploadUrlMut();
      const stored = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!stored.ok) throw new Error("The source document could not be saved to file storage.");
      const { storageId } = await stored.json();
      await registerUploadedFileMut({
        fileId: storageId,
        fileName: file.name,
        fileType: file.type || "application/octet-stream",
        fileSize: file.size,
        source: "Idea document upload",
      });
      setPendingFile({ fileId: storageId, fileName: file.name, fileType: file.type, fileSize: file.size });

      const res = await authFetch("/api/parse-doc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64, mimeType: file.type, filename: file.name }),
      });
      const data = await res.json();
      if (data.error) { notifyDialog({ title: "Could not read the document", message: friendlyError(data.error), tone: "danger" }); return; }
      const f = data.fields || {};
      setManual({
        name:             f.name             || file.name.replace(/\.[^.]+$/, ""),
        sector:           f.sector           || "",
        submitter:        f.submitter        || "",
        description:      f.description      || "",
        problem:          f.problem          || "",
        solution:         f.solution         || "",
        targetCustomer:   f.targetCustomer   || "",
        goToMarket:       f.goToMarket       || "",
        monetization:     f.monetization     || "",
        similarSolutions: f.similarSolutions || "",
      });
      setShowManual(true);
    } catch (err) {
      notifyDialog({ title: "Could not read the document", message: friendlyError(err), tone: "danger" });
    } finally {
      setFileUploading(false);
    }
  };

  // ── Tab button style helper ────────────────────────────────────────────────
  const tabStyle = (active) => ({
    padding: "8px 20px", fontSize: 13, fontWeight: active ? 700 : 400,
    border: "none", borderBottom: active ? "2px solid var(--accent)" : "2px solid transparent",
    background: "transparent", color: active ? "var(--accent)" : "var(--textMuted)",
    cursor: "pointer", fontFamily: "inherit", transition: "color 0.13s",
  });

  // ── QUEUE SUB-VIEW ─────────────────────────────────────────────────────────
  const renderQueue = () => (
    <div>
      {/* Assessor session — who is currently assessing */}
      <div style={{ ...card, marginBottom: 16, padding: "14px 20px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--textMuted)", whiteSpace: "nowrap" }}>Assessing as:</div>
<strong style={{ color: "var(--text)" }}>{sessionAssessorName || "Loading registered account…"}</strong>
        {sessionAssessorName && (
          <div style={{ fontSize: 12, color: "var(--accent)", whiteSpace: "nowrap" }}>
            {myAssessedIdeas.size > 0
              ? `${myAssessedIdeas.size} assessed · ${myQueue.length} remaining`
              : `${myQueue.length} to assess`}
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, borderBottom: "1px solid var(--cardBorder)" }}>
        <button onClick={() => setQueueView("released")} style={tabStyle(queueView === "released")}>
          Released for assessment ({myQueue.length})
        </button>
        <button onClick={() => setQueueView("all")} style={tabStyle(queueView === "all")}>
          All queue ({allQueue.length})
        </button>
      </div>

      {/* Summary stat cards — My Queue and Completed are clickable toggles */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(3,1fr)",
          gap: 10, marginBottom: 20,
        }}
      >
        {[
          ["My Queue",   qCount,                            sessionAssessorName ? "Ideas left for you" : "Using your registered account", "released"],
          ["Completed",  myCompletedQueue.length,           "Your assessments", "completed"],
          ["Avg Score",  avgScore != null ? avgScore + "/100" : "—", "Human-adjusted", null],
        ].map(([label, value, sub, view]) => (
          <div key={label}
            onClick={view ? () => setQueueView(view) : undefined}
            style={{
              background: "var(--card)", border: `1.5px solid ${queueView === view ? "var(--accent)" : "var(--cardBorder)"}`,
              borderRadius: 10, padding: "14px 16px", textAlign: "center",
              cursor: view ? "pointer" : "default",
              transition: "border-color 0.15s",
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: queueView === view ? "var(--accent)" : "var(--textMuted)", letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "var(--text)", lineHeight: 1.1 }}>{value}</div>
            <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 2 }}>{sub}</div>
          </div>
        ))}
      </div>

      {/*
        Adding to the queue is a write, so it is hidden from viewers rather
        than shown and refused. A control that exists only to fail teaches
        people the app is broken.
      */}
      {canAssess && (
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <button onClick={() => xlsxRef.current?.click()} style={{ ...btn(true), display: "flex", alignItems: "center", gap: 6 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>upload_file</span>Bulk Upload Excel
        </button>
        <input ref={xlsxRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={handleXLSXUpload} />
        <button
          onClick={() => fileRef.current?.click()}
          disabled={fileUploading}
          style={{ ...btn(false), display: "flex", alignItems: "center", gap: 6, opacity: fileUploading ? 0.7 : 1 }}
        >
          {fileUploading ? "Parsing…" : <><span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>description</span>Upload PDF / PPT / DOC</>}
        </button>
        <input ref={fileRef} type="file" accept=".pdf,.docx,.doc,.pptx,.ppt" style={{ display: "none" }} onChange={handleFileUpload} />
        <button onClick={() => setShowManual((m) => !m)} style={{ ...btn(false), display: "flex", alignItems: "center", gap: 6 }}>
          {showManual ? <><span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>close</span>Cancel</> : <><span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>add</span>Add Idea Manually</>}
        </button>
      </div>
      )}

      {/* Manual entry form */}
      {showManual && (
        <div style={{ ...card, marginBottom: 18 }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 14 }}>Add Idea Manually</div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
            {[
              ["Idea Name *",                    "name"],
              ["Submitted By",                   "submitter"],
              ["Sector / Theme",                 "sector"],
              ["Description / Overview",         "description"],
              ["Problem Statement",              "problem"],
              ["Proposed Solution",              "solution"],
              ["Target Customers",               "targetCustomer"],
              ["Go-to-Market",                   "goToMarket"],
              ["Monetization",                   "monetization"],
              ["Similar Solutions / Competitors","similarSolutions"],
            ].map(([label, key]) => (
              <div key={key}>
                <div style={lbl}>{label}</div>
                <input
                  style={IS} value={manual[key]}
                  onChange={(e) => setManual((m) => ({ ...m, [key]: e.target.value }))}
                  placeholder={label.replace(" *", "")}
                />
              </div>
            ))}
          </div>
          {/*
            Origination channel — where the idea came from, which is a
            different question from which idea node owns it. Options are drawn
            from the channels already in the portfolio so the vocabulary stays
            consistent, with a free-text escape for one that does not exist
            yet. Defaults to External, which is what an upload usually is.
          */}
          <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <div>
              <div style={lbl}>Origination channel</div>
              <select style={IS} value={origination} onChange={(e) => setOrigination(e.target.value)}>
                {originationOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                <option value="__custom">Add a new channel…</option>
              </select>
            </div>
            {origination === "__custom" && (
              <div>
                <div style={lbl}>New channel name</div>
                <input style={IS} value={customOrigination} onChange={(e) => setCustomOrigination(e.target.value)}
                       placeholder="e.g. Accelerator referral" />
              </div>
            )}
          </div>

          {/* Confirms the document is being kept, and says plainly that gaps
              are allowed — the parser rarely fills every field, and leaving
              one blank is a legitimate answer rather than an unfinished form. */}
          <div style={{ marginTop: 14, fontSize: 12, color: "var(--textMuted)", lineHeight: 1.6 }}>
            {pendingFile ? (
              <>Attaching <strong style={{ color: "var(--text)" }}>{pendingFile.fileName}</strong> to this entry. </>
            ) : null}
            Anything the parser could not find is left for you to fill in, or to leave blank on purpose — only the
            name is required.
          </div>
          <button
            onClick={addManual} disabled={!manual.name.trim()}
            style={{ ...btn(true), marginTop: 12, opacity: manual.name.trim() ? 1 : 0.5 }}
          >
            Add to Queue
          </button>
        </div>
      )}

      {queueView !== "completed" && (<div style={{ marginBottom: 12 }}>
        <input
          aria-label="Search initiatives in the assessment queue"
          value={queueSearch}
          onChange={(e) => setQueueSearch(e.target.value)}
          placeholder="Search initiatives by name…"
          style={{ ...IS, maxWidth: 420 }}
        />
      </div>)}

      {/* Idea node filter — the first cut a reviewer makes, before reading a
          single idea, because only some nodes are ours to progress. Hidden
          when every submission came from the same place, since a filter with
          one option is furniture. */}
      {queueView !== "completed" && queueNodes.length > 2 && (
        <div style={{
          display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap",
          padding: "10px 14px", borderRadius: 12, background: "var(--bgSub)", marginBottom: 14,
        }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "0.6px", textTransform: "uppercase" }}>
            Idea node
          </span>
          <select
            aria-label="Filter the queue by idea node"
            value={nodeFilter}
            onChange={(e) => setNodeFilter(e.target.value)}
            style={{ ...IS, width: "auto", margin: 0, cursor: "pointer", fontSize: 13 }}
          >
            {queueNodes.map((n) => (
              <option key={n} value={n}>{n === "All" ? "All idea nodes" : n}</option>
            ))}
          </select>
          <span style={{ fontSize: 12, color: "var(--textDim)", fontWeight: 700 }}>
            {displayQueue.length} of {baseQueue.length}
          </span>
          {nodeFilter !== "All" && (
            <button onClick={() => setNodeFilter("All")} style={{ ...btn(false, false, true), fontSize: 12, padding: "5px 12px" }}>
              Clear
            </button>
          )}
        </div>
      )}

      {/* Completed assessments list */}
      {queueView === "completed" ? (
        myCompletedQueue.length === 0 ? (
          <div style={{ ...card, textAlign: "center", padding: "44px 24px", color: "var(--textMuted)" }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>◈</div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>No completed assessments yet</div>
            <div style={{ fontSize: 13 }}>Ideas you assess will appear here.</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {myCompletedQueue.map((idea) => (
              <div key={idea._id ?? idea.id}
                style={{ ...card, padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 2 }}>
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{idea.name}</span>
                    <span style={{ background: "var(--successBg, #dcfce7)", color: "var(--success, #16a34a)", fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 11, lineHeight: 1 }}>check_circle</span>Assessed
                    </span>
                    {idea.assessmentScore != null && (
                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)" }}>
                        {idea.assessmentScore}/100{idea.assessmentGrade ? ` · Grade ${idea.assessmentGrade}` : ""}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
                    {idea.ideaNode || idea.submissionType || idea.source || "Submitted"}
                    {(idea.submitterName || idea.lead || idea.submitter) && <> · {idea.submitterName || idea.lead || idea.submitter}</>}
                  </div>
                </div>
                <button onClick={() => {
                  const myRecord = allAssessments.find((a) =>
                    (a.ideaName || "").trim().toLowerCase() === (idea.name || "").trim().toLowerCase()
                    && canonicalAssessorName(a.assessorName).toLowerCase() === sessionAssessorName.toLowerCase()
                  );
                  if (myRecord) editAssessment(myRecord);
                  else openEntryPage(idea);
                }} style={{ ...btn(false), fontSize: 13, padding: "6px 14px" }}>
                  Review →
                </button>
              </div>
            ))}
          </div>
        )
      ) : displayQueue.length === 0 ? (
        <div style={{ ...card, textAlign: "center", padding: "44px 24px", color: "var(--textMuted)" }}>
          <div style={{ fontSize: 32, marginBottom: 10 }}>◈</div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            {!isAdmin && sessionAssessorName && myAssessedIdeas.size > 0
              ? `All done, ${sessionAssessorName.split(" ")[0]}! You've assessed all ${myAssessedIdeas.size} idea${myAssessedIdeas.size > 1 ? "s" : ""}.`
              : "Assessment queue is empty"}
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.6 }}>
            {!isAdmin && !sessionAssessorName
              ? <>Ideas in the portfolio with "Not assessed" or "Awaiting" status appear here automatically.<br />Enter your name above to track your personal queue.</>
              : !isAdmin && allQueue.length > myQueue.length
                ? `${allQueue.length - myQueue.length} idea${allQueue.length - myQueue.length > 1 ? "s" : ""} in the full queue — all assessed by you.`
                : <>Ideas in the portfolio with "Not assessed" or "Awaiting" status appear here automatically.<br />You can also bulk upload via Excel or add ideas manually above.</>
            }
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {queuePagination.visibleItems.map((idea) => (
            <div key={idea._id ?? idea.id}
              style={{ ...card, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700, fontSize: 15 }}>{idea.name}</span>
                  {idea.assessmentScore != null && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)" }}>
                      Current average {idea.assessmentScore}/100{idea.assessmentGrade ? ` · Grade ${idea.assessmentGrade}` : ""}
                    </span>
                  )}
                  {idea._source === "queue" && (
                    <span style={{ background: "var(--accentBg)", color: "var(--accent)", fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 12 }}>Uploaded</span>
                  )}
                  {idea.assessmentStatus === "awaiting" && (
                    <span style={{ background: "var(--accentBg)", color: "var(--accent)", fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 3 }}><span className="material-symbols-outlined" style={{ fontSize: 12, lineHeight: 1 }}>hourglass_empty</span>Awaiting</span>
                  )}
                  {idea.assessmentStatus === "in_progress" && (
                    <span style={{ background: "var(--accentBg)", color: "var(--accent)", fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 3 }}><span className="material-symbols-outlined" style={{ fontSize: 12, lineHeight: 1 }}>pending</span>In Progress</span>
                  )}
                  {idea.stage && <StageBadge stage={idea.stage} dark={dark} />}
                </div>
                <div style={{ fontSize: 12, color: "var(--textMuted)", overflowWrap: "anywhere" }}>
                  {idea.ideaNode || (idea.externalItemId
                    ? "Monday.com"
                    : idea._source === "queue" || idea.sourceFileName || idea.submissionType === "upload"
                      ? "Uploaded"
                      : idea.submissionType || idea.source || "Submitted")}
                  {(idea.submitterName || idea.lead || idea.submitter) && (
                    <> · {idea.submitterName || idea.lead || idea.submitter}</>
                  )}
                  {idea.submitterEmail && <> · {idea.submitterEmail}</>}
                </div>
              </div>

              {/* Action buttons per queue item */}
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0, flexWrap: "wrap" }}>
                {/* Only a super admin may permanently remove an uploaded idea. */}
                {/* The document the entry was read from. Openable, because an
                    extraction nobody can check against its source is not
                    evidence — and this is the source. */}
                {(idea.sourceFileUrl || idea.fileUrl) && (
                  <a href={idea.sourceFileUrl || idea.fileUrl} target="_blank" rel="noreferrer"
                     onClick={(e) => e.stopPropagation()}
                     title={idea.sourceFileName || idea.fileName || "Source document"}
                     style={{ ...btn(false), fontSize: 12, padding: "5px 12px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 15, color: "#F97316" }}>
                      {/.pdf$/i.test(idea.sourceFileName || idea.fileName || "") ? "picture_as_pdf"
                        : /.(pptx?|key)$/i.test(idea.sourceFileName || idea.fileName || "") ? "slideshow" : "description"}
                    </span>
                    Source
                  </a>
                )}
                {/*
                  Shown by whether the idea is already on the board, not by
                  which table it came from.

                  This used to test _source === "queue", which stopped matching
                  anything the moment the standalone queue was migrated away —
                  the button vanished for every idea. Whether an item exists on
                  Monday is the actual question, and externalItemId answers it
                  for ideas that arrived from the board and ones pushed to it
                  alike.
                */}
                {canSyncMonday && (
                  idea.externalItemId ? (
                    <a href={idea.externalUrl || "#"} target="_blank" rel="noreferrer"
                       onClick={(e) => e.stopPropagation()}
                       style={{ ...btn(false, false, true), fontSize: 12, padding: "5px 12px", textDecoration: "none" }}>
                      On Monday ↗
                    </a>
                  ) : (
                    <button
                      onClick={(e) => { e.stopPropagation(); pushToMonday(idea); }}
                      disabled={pushingId === (idea._id ?? idea.id)}
                      style={{ ...btn(false), fontSize: 12, padding: "5px 12px", opacity: pushingId === (idea._id ?? idea.id) ? 0.6 : 1 }}
                      title="Create this idea on the Monday intake board. Fields left blank here stay blank there."
                    >
                      {pushingId === (idea._id ?? idea.id) ? "Sending…" : "Send to Monday"}
                    </button>
                  )
                )}
                {isSuperAdmin && idea._source === "queue" && (
                  <button
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: "Remove from queue?",
                        message: `"${idea.name}" will be removed from the assessment queue.`,
                        confirmLabel: "Remove", tone: "danger",
                      });
                      if (ok) removeFromQueueMut({ id: idea._id });
                    }}
                    style={{ ...btn(false), fontSize: 12, padding: "6px 12px", color: "var(--danger)", border: "1px solid var(--dangerBorder)" }}
                  >
                    Remove
                  </button>
                )}
                {/* Admin: mark portfolio idea as assessed (removes from queue) */}
                {canManageAssessment && !idea.assessmentComplete && (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      try {
                        await setIdeaSelectedMut({ ideaName: idea.name, selected: idea.assessmentSelected !== true });
                        toastSuccess(idea.assessmentSelected ? "Idea removed from assessor queue" : "Idea selected for assessment");
                      } catch (err) {
                        toastError("Could not update assessor queue", friendlyError(err));
                      }
                    }}
                    aria-pressed={idea.assessmentSelected === true}
                    style={{ ...btn(idea.assessmentSelected === true), fontSize: 12, padding: "6px 12px" }}
                  >
                    {idea.assessmentSelected ? "✓ Selected for Assessment" : "Select for Assessment"}
                  </button>
                )}
                {canCompleteAssessment && !idea.assessmentComplete && (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      const ok = await confirmDialog({
                        title: "Mark assessment complete?",
                        message: `"${idea.name}" will leave the queue. Its grade will use the current average from all assessors.`,
                        confirmLabel: "Complete assessment",
                      });
                      if (!ok) return;
                      setCompletingIdea(idea.name);
                      try {
                        await completeIdeaMut({ ideaName: idea.name });
                        toastSuccess("Assessment marked complete");
                      } catch (err) {
                        toastError("Could not complete assessment", friendlyError(err));
                      } finally {
                        setCompletingIdea(null);
                      }
                    }}
                    disabled={completingIdea === idea.name}
                    style={{ ...btn(false), fontSize: 12, padding: "6px 12px", color: "var(--success)", border: "1px solid var(--successBorder)" }}
                  >
                    {completingIdea === idea.name ? "Saving…" : "✓ Assessment Complete"}
                  </button>
                )}
                {/*
                  One action, and it opens the entry.

                  The queue says what needs looking at; the entry page is where
                  it is read and decided. Offering the method here asked "how
                  will you score this?" before the idea had been read.
                */}
                <button onClick={() => openEntryPage(idea)} disabled={canAssess && !isSuperAdmin && !idea.assessmentSelected} title={!isSuperAdmin && !idea.assessmentSelected ? "This idea has not been released for assessment." : undefined} style={{ ...btn(canAssess && (isSuperAdmin || idea.assessmentSelected)), fontSize: 13, opacity: canAssess && !isSuperAdmin && !idea.assessmentSelected ? 0.55 : 1 }}>
                  {canAssess ? "Assess →" : "View details →"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {queueView !== "completed" && (
        <Pagination {...queuePagination} itemCount={displayQueue.length} onPageChange={queuePagination.setPage} />
      )}
    </div>
  );

  // ── ASSESS SUB-VIEW ────────────────────────────────────────────────────────
  const renderAssess = () => {
    if (!assessing) return (
      <div style={{ ...card, textAlign: "center", padding: "44px 24px", color: "var(--textMuted)" }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>No idea selected</div>
        <div style={{ fontSize: 13, marginBottom: 16 }}>Select an idea from the Queue tab to start an assessment.</div>
        <button onClick={() => setSubView("queue")} style={{ ...btn(false) }}>← Go to Queue</button>
      </div>
    );


    const { idea, assessorName, assessorRole, aiResult, humanScores, overallComments, manualMode, tldr } = assessing;
    const humanTotal = ASSESS_CRITERIA.reduce((s, c) => s + (humanScores[c.key]?.score ?? 0), 0);
    const gradeInfo  = getGrade(humanTotal);
    // R-13: a written comment of at least MIN_RATIONALE_LENGTH characters per score.
    const rationaleIssues = missingRationales(criteriaForCheck(assessing));
    const rationaleCount  = Object.keys(rationaleIssues).length;
    const rationaleNote   = rationaleCount > 0
      ? `${rationaleCount} score${rationaleCount === 1 ? "" : "s"} still need${rationaleCount === 1 ? "s" : ""} a written comment of at least ${MIN_RATIONALE_LENGTH} characters.`
      : "";
    const issueStyle = { fontSize: 11.5, color: "var(--warning)", marginTop: 4, display: "flex", alignItems: "center", gap: 4 };
    const canSubmit  = rationaleCount === 0 && (manualMode
      ? assessorName.trim() && overallComments?.trim()
      : assessorName.trim() && aiResult && ASSESS_CRITERIA.every((c) => humanScores[c.key]?.action));

    return (
      <div>
        {/* ── Assessment Guide Drawer ── */}
        {showGuide && (
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "flex-end" }}
            onClick={(e) => { if (e.target === e.currentTarget) { setShowGuide(false); setGuideActive(null); } }}
          >
            <div style={{ width: isMobile ? "100%" : "480px", height: "100%", background: "var(--card)", overflowY: "auto", boxShadow: "-4px 0 32px rgba(0,0,0,0.25)", display: "flex", flexDirection: "column" }}>
              <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--cardBorder)", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, background: "var(--card)", zIndex: 1 }}>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 900 }}>Assessment Guide</div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>Scoring criteria &amp; considerations</div>
                </div>
                <button onClick={() => { setShowGuide(false); setGuideActive(null); }} style={{ background: "none", border: "none", color: "var(--textMuted)", cursor: "pointer", fontSize: 20, lineHeight: 1, padding: 4 }}>✕</button>
              </div>
              <div style={{ padding: "16px 24px", flex: 1 }}>
                {ASSESS_CRITERIA.map((c, i) => {
                  const isOpen = guideActive === c.key;
                  return (
                    <div key={c.key} style={{ marginBottom: 8, borderRadius: 10, border: "1px solid var(--cardBorder)", overflow: "hidden" }}>
                      <button
                        onClick={() => setGuideActive(isOpen ? null : c.key)}
                        style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: isOpen ? "var(--accentBg)" : "var(--inputBg)", border: "none", cursor: "pointer", textAlign: "left" }}
                      >
                        <div style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--text)", color: "var(--bg)", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{c.label}</div>
                          <div style={{ fontSize: 11, color: "var(--textMuted)" }}>Weight: {c.weight}/100</div>
                        </div>
                        <div style={{ fontSize: 14, color: "var(--textMuted)", transform: isOpen ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}>›</div>
                      </button>
                      {isOpen && (
                        <div style={{ padding: "14px 16px 16px", background: "var(--card)", borderTop: "1px solid var(--cardBorder)" }}>
                          <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Key considerations</div>
                          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                            {c.guide.map((pt, j) => (
                              <li key={j} style={{ display: "flex", gap: 10, fontSize: 13, color: "var(--text)", lineHeight: 1.55 }}>
                                <span style={{ color: "var(--accent)", fontWeight: 700, flexShrink: 0, marginTop: 1 }}>•</span>
                                <span>{pt}</span>
                              </li>
                            ))}
                          </ul>
                          <div style={{ marginTop: 14, padding: "10px 12px", background: "var(--inputBg)", borderRadius: 8, fontSize: 12, color: "var(--textMuted)", lineHeight: 1.55 }}>
                            <strong>Scoring tip:</strong> Score 0–{c.weight}. Full marks ({c.weight}) = idea fully satisfies all considerations. Half marks ({Math.round(c.weight / 2)}) = partially meets them. 0 = does not meet this criterion.
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Back + idea title row */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button onClick={() => { setAssessing(null); setSubView("queue"); }} style={{ ...btn(false), padding: "7px 14px", fontSize: 13 }}>← Queue</button>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 18, fontWeight: 700 }}>{idea.name}</span>
                {manualMode && (
                  <span style={{ fontSize: 11, fontWeight: 700, background: "var(--accentBg)", color: "var(--accent)", padding: "2px 8px", borderRadius: 10 }}>Manual</span>
                )}
              </div>
              <div style={{ fontSize: 13, color: "var(--textMuted)" }}>{[idea.sector, idea.stage].filter(Boolean).join(" · ")}</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              onClick={openIdeaDetails}
              style={{ ...btn(false), padding: "7px 16px", fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>description</span>Idea Details
            </button>
            <button
              onClick={() => { setShowGuide(true); setGuideActive(ASSESS_CRITERIA[0].key); }}
              style={{ ...btn(false), padding: "7px 16px", fontSize: 13, display: "flex", alignItems: "center", gap: 6, border: "1px solid var(--accent)", color: "var(--accent)" }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>menu_book</span>Assessment Guide
            </button>

            {/*
              The two ways to score, and the only controls on this page that a
              viewer must not have. Idea Details and the Assessment Guide stay
              available to everyone — reading what an idea is and what it is
              judged against is the read-only half of this screen, and it is
              worth having on its own.

              The active method is shown as pressed rather than hidden, so it
              is always clear which way the current scoring is being done and
              switching is one click rather than a trip back to the queue.
            */}
            {canAssess && (
              <>
                <button
                  onClick={() => startManualAssess(idea)}
                  style={{ ...btn(assessing.manualMode), padding: "7px 16px", fontSize: 13 }}
                  title="Score it yourself against the criteria."
                >
                  Score manually
                </button>
                <button
                  onClick={() => startAssess(idea)}
                  style={{ ...btn(!assessing.manualMode && Boolean(assessing.aiResult)), padding: "7px 16px", fontSize: 13 }}
                  title="Vanta Intelligence pre-scores from the idea's detail, then you review and adjust every criterion."
                >
                  AI-assisted
                </button>
              </>
            )}
          </div>
        </div>

        {!canAssess && (
          <div style={{ ...card, marginBottom: 16, fontSize: 13, color: "var(--textMuted)", lineHeight: 1.7 }}>
            You have read access to this assessment. Open <strong style={{ color: "var(--text)" }}>Idea Details</strong> for
            the full submission, or <strong style={{ color: "var(--text)" }}>Assessment Guide</strong> for the criteria it
            is judged against. Scoring is limited to assessors and admins.
          </div>
        )}

        {/* ── Idea Detail Drawer ── */}
        {showIdeaDetail && (
          <div
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "flex-end" }}
            onClick={(e) => { if (e.target === e.currentTarget) setShowIdeaDetail(false); }}
          >
            <div style={{ width: isMobile ? "100%" : "520px", height: "100%", background: "var(--card)", overflowY: "auto", boxShadow: "-4px 0 32px rgba(0,0,0,0.25)", display: "flex", flexDirection: "column" }}>
              <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--cardBorder)", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, background: "var(--card)", zIndex: 1 }}>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 900 }}>Full Idea Details</div>
                  <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 2 }}>{idea.name}</div>
                </div>
                <button onClick={() => setShowIdeaDetail(false)} style={{ background: "none", border: "none", color: "var(--textMuted)", cursor: "pointer", fontSize: 20, lineHeight: 1, padding: 4 }}>✕</button>
              </div>
              <div style={{ padding: "16px 24px", flex: 1 }}>
                {submissionAnswerEntries(idea.submissionData, idea).map(([question, answer], index) => {
                  const detailId = `idea-detail-${index}`;
                  const isExpanded = Boolean(expandedIdeaDetails[detailId]);
                  return (
                    <section
                      key={`${question}-${index}`}
                      style={{ marginBottom: 8, borderRadius: 10, border: "1px solid var(--cardBorder)", overflow: "hidden" }}
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-controls={detailId}
                        onClick={() => setExpandedIdeaDetails((current) => ({
                          ...current,
                          [detailId]: !current[detailId],
                        }))}
                        style={{
                          width: "100%", display: "flex", alignItems: "center", gap: 12,
                          padding: "12px 14px", background: isExpanded ? "var(--accentBg)" : "var(--inputBg)",
                          border: "none", cursor: "pointer", textAlign: "left",
                        }}
                      >
                        <span style={{ flex: 1, fontSize: 13, fontWeight: 700, color: "var(--text)" }}>
                          {question || `Response ${index + 1}`}
                        </span>
                        <span
                          aria-hidden="true"
                          style={{
                            fontSize: 16, color: "var(--textMuted)",
                            transform: isExpanded ? "rotate(90deg)" : "none",
                            transition: "transform 0.15s",
                          }}
                        >›</span>
                      </button>
                      {isExpanded && (
                        <div
                          id={detailId}
                          style={{
                            padding: "12px 14px 14px", background: "var(--card)",
                            borderTop: "1px solid var(--cardBorder)",
                            fontSize: 13, color: "var(--text)", lineHeight: 1.65,
                          }}
                        >
                          <SubmissionAnswer value={answer} />
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Idea Brief — TL;DR table generated by AI; full text accessible via drawer */}
        {(() => {
          const briefFields = tldr
            ? [
                ["Problem / Description", tldr.problem],
                ["Proposed Solution",     tldr.solution],
                ["Target Customers",      tldr.customers],
                ["Go-to-Market",          tldr.go_to_market],
                ["Monetization",          tldr.monetization],
                ["Competitors / Similar", tldr.competitors],
              ].filter(([, v]) => v)
            : [];

          return (
            <div style={{ ...card, marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>Idea Brief</div>
                  {tldr
                    ? <div style={{ fontSize: 11, color: "var(--accent)", marginTop: 1 }}>AI-summarised · click "Read Full Details" for original text</div>
                    : <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 1 }}>Run AI Assessment to generate a TL;DR summary</div>
                  }
                </div>
                <button
                  onClick={openIdeaDetails}
                  style={{ ...btn(false), fontSize: 12, padding: "5px 14px", border: "1px solid var(--accent)", color: "var(--accent)", whiteSpace: "nowrap" }}
                >
                  Read Full Details ›
                </button>
              </div>
              {briefFields.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--textMuted)", padding: "10px 0" }}>
                  {tldr ? "No summary fields returned by AI." : "Click ◈ Run AI Assessment below to generate a TL;DR summary of this idea."}
                </div>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <tbody>
                    {briefFields.map(([label, summary]) => (
                      <tr key={label} style={{ borderBottom: "1px solid var(--cardBorder)", verticalAlign: "top" }}>
                        <td style={{
                          padding: "9px 14px 9px 0", width: isMobile ? "32%" : "22%",
                          fontSize: 11, fontWeight: 700, color: "var(--textMuted)",
                          textTransform: "uppercase", letterSpacing: "0.4px", whiteSpace: "nowrap",
                        }}>
                          {label}
                        </td>
                        <td style={{ padding: "9px 0" }}>
                          <div style={{ fontSize: 13, color: "var(--text)", lineHeight: 1.65 }}>{summary}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          );
        })()}

        {/*
          Everything below scores the idea, so none of it is rendered for a
          reader. Hiding it is not cosmetic: an assessor-name field and a
          submit button that the server will refuse teach someone the app is
          broken rather than that they lack the right.
        */}
        {canAssess && (
        <>
        {/* Assessor details */}
        <div style={{ ...card, marginBottom: 14 }}>
          <div style={{ fontWeight: 700, marginBottom: 12, fontSize: 14 }}>Assessor Details</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <div style={lbl}>Full Name *</div>
              <input style={IS} value={assessorName} readOnly placeholder="Registered account name" />
            </div>
            <div>
              <div style={lbl}>Role / Title</div>
              <input style={IS} value={assessorRole} onChange={(e) => setAssessing((p) => ({ ...p, assessorRole: e.target.value }))} placeholder="e.g. Venture Analyst" />
              {!currentProfile?.title && !assessorRole && (
                <div style={{ fontSize: 11, color: "var(--warning)", marginTop: 4 }}>
                  Complete your profile to auto-fill this field.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Manual scoring form ── */}
        {manualMode && (
          <div>
            {/* Running total */}
            <div style={{ ...card, marginBottom: 12, padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 20, fontWeight: 900, color: "var(--text)" }}>
                  {humanTotal}<span style={{ fontSize: 13, fontWeight: 400, color: "var(--textMuted)" }}>/100</span>
                </span>
                <span style={{ fontSize: 15, fontWeight: 700, color: gradeInfo.color }}>Grade {gradeInfo.grade} · {gradeInfo.label}</span>
              </div>
              <span style={{ fontSize: 12, color: "var(--textMuted)" }}>Human-only assessment · no AI baseline</span>
            </div>

            {/* Per-criterion manual scoring */}
            {ASSESS_CRITERIA.map((c, ci) => {
              const hs = humanScores[c.key] || {};
              const [guideOpen, setGuideOpen_] = [guideActive === c.key + "_manual", (v) => setGuideActive(v ? c.key + "_manual" : null)];
              return (
                <div key={c.key} style={{ ...card, marginBottom: 8, padding: "16px 20px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ width: 22, height: 22, borderRadius: "50%", background: "var(--text)", color: "var(--bg)", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{ci + 1}</div>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{c.label}</span>
                      <span style={{ fontSize: 12, color: "var(--textMuted)" }}>max {c.weight}</span>
                    </div>
                    <button
                      onClick={() => setGuideOpen_(!guideOpen)}
                      style={{ background: guideOpen ? "var(--accentBg)" : "var(--inputBg)", color: guideOpen ? "var(--accent)" : "var(--textMuted)", border: "1px solid var(--cardBorder)", borderRadius: 6, padding: "3px 10px", fontSize: 11, cursor: "pointer", fontFamily: "inherit" }}
                    >
                      {guideOpen ? "▲ Hide guide" : "▼ Show guide"}
                    </button>
                  </div>

                  {/* Inline guide questions */}
                  {guideOpen && (
                    <div style={{ background: "var(--inputBg)", borderRadius: 8, padding: "10px 14px", marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>Scoring considerations</div>
                      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
                        {c.guide.map((pt, j) => (
                          <li key={j} style={{ display: "flex", gap: 8, fontSize: 13, color: "var(--text)", lineHeight: 1.55 }}>
                            <span style={{ color: "var(--accent)", fontWeight: 700, flexShrink: 0 }}>•</span>
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                      <div style={{ marginTop: 10, fontSize: 12, color: "var(--textMuted)", lineHeight: 1.5 }}>
                        <strong>Tip:</strong> Full marks ({c.weight}) = satisfies all considerations. Half ({Math.round(c.weight / 2)}) = partially meets them. 0 = does not meet criterion.
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
                    <div style={{ width: 110 }}>
                      <div style={{ ...lbl, marginBottom: 4 }}>Score (0–{c.weight})</div>
                      <input
                        type="number" min={0} max={c.weight}
                        style={{ ...IS, padding: "8px 10px", fontWeight: 700, fontSize: 15 }}
                        value={hs.score ?? 0}
                        onChange={(e) => updScore(c.key, "score", Math.min(c.weight, Math.max(0, parseInt(e.target.value) || 0)))}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div style={{ ...lbl, marginBottom: 4 }}>Rationale <span style={{ color: "var(--accent)" }}>*</span></div>
                      <input
                        style={IS} value={hs.rationale || ""}
                        onChange={(e) => updScore(c.key, "rationale", e.target.value)}
                        placeholder={`Why this score? (at least ${MIN_RATIONALE_LENGTH} characters)`}
                        aria-invalid={Boolean(rationaleIssues[c.key])}
                      />
                      {rationaleIssues[c.key] && (
                        <div style={issueStyle}>
                          <span className="material-symbols-outlined" style={{ fontSize: 13, lineHeight: 1 }}>edit_note</span>
                          {rationaleIssues[c.key]}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Overall comments */}
            <div style={{ ...card, marginBottom: 14 }}>
              <div style={{ ...lbl, marginBottom: 4 }}>Overall Assessment Comments <span style={{ color: "var(--accent)" }}>*</span></div>
              <textarea
                rows={4} style={{ ...IS, minHeight: 90 }}
                value={overallComments}
                onChange={(e) => setAssessing((p) => ({ ...p, overallComments: e.target.value }))}
                placeholder="Overall verdict, key observations, and recommendation (required)…"
              />
            </div>

            {submitOk && (
              <div style={{ background: "var(--accentBg)", color: "var(--accent)", borderRadius: 8, padding: "10px 16px", fontSize: 13, fontWeight: 600, marginBottom: 14 }}>{submitOk}</div>
            )}
            <button
              onClick={submitAssessment}
              disabled={!canSubmit || submitting}
              style={{ ...btn(true), fontSize: 15, padding: "12px 28px", opacity: (!canSubmit || submitting) ? 0.55 : 1 }}
            >
              {submitting ? "Saving…" : "Submit Manual Assessment"}
            </button>
            {rationaleNote && <div style={{ fontSize: 12, color: "var(--warning)", marginTop: 6 }}>{rationaleNote}</div>}
            {!assessorName.trim() && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 6 }}>Enter your name above to submit.</div>}
            {assessorName.trim() && !overallComments?.trim() && <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 6 }}>Overall comments are required.</div>}
          </div>
        )}

        {/* ── AI-assisted scoring form ── */}
        {!manualMode && !aiResult && (
          <div style={{ ...card, marginBottom: 14, textAlign: "center", padding: "32px 24px" }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>Generate AI Pre-Score</div>
            <div style={{ fontSize: 13, color: "var(--textMuted)", marginBottom: 18, lineHeight: 1.6 }}>
              Vanta Intelligence will evaluate this idea across 7 venture assessment criteria.<br />
              You can review, adjust, or override each score before submitting.
            </div>
            {aiErr && <div style={{ fontSize: 13, color: "var(--accent)", marginBottom: 14, background: "var(--accentBg)", borderRadius: 8, padding: "8px 14px" }}>{aiErr}</div>}
            <button onClick={runAI} disabled={aiLoading} style={{ ...btn(true), fontSize: 14, padding: "11px 28px", opacity: aiLoading ? 0.7 : 1 }}>
              {aiLoading ? "Analysing…" : "◈ Run AI Assessment"}
            </button>
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 10 }}>AI unavailable or prefer to score without it?</div>
              <button
                onClick={() => setAssessing((p) => ({
                  ...p, manualMode: true,
                  humanScores: Object.fromEntries(
                    ASSESS_CRITERIA.map((c) => [c.key, { score: 0, action: "manual", reason: "", rationale: "" }])
                  ),
                }))}
                style={{ ...btn(false), fontSize: 13 }}
              >
                Assess Manually Instead
              </button>
            </div>
          </div>
        )}
        {!manualMode && aiResult && (
          <div>
            {/* Running total + grade */}
            <div style={{ ...card, marginBottom: 12, padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 20, fontWeight: 900, color: "var(--text)" }}>
                  {humanTotal}<span style={{ fontSize: 13, fontWeight: 400, color: "var(--textMuted)" }}>/100</span>
                </span>
                <span style={{ fontSize: 15, fontWeight: 700, color: gradeInfo.color }}>Grade {gradeInfo.grade} · {gradeInfo.label}</span>
              </div>
              <span style={{ fontSize: 12, color: "var(--textMuted)" }}>AI baseline: {assessing.aiTotal}/100 · {getGrade(assessing.aiTotal).grade}</span>
            </div>

            {/* Per-criterion scoring rows */}
            {ASSESS_CRITERIA.map((c) => {
              const hs  = humanScores[c.key] || {};
              const aiS = assessing.aiResult?.criteria?.[c.key]?.score ?? 0;
              return (
                <div key={c.key} style={{ ...card, marginBottom: 8, padding: "16px 20px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{c.label}</span>
                      <button
                        onClick={() => { setShowGuide(true); setGuideActive(c.key); }}
                        title="View scoring guide for this criterion"
                        style={{ background: "none", border: "1px solid var(--cardBorder)", borderRadius: 5, padding: "2px 8px", fontSize: 11, color: "var(--textMuted)", cursor: "pointer", fontFamily: "inherit" }}
                      >
                        Guide
                      </button>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 12, color: "var(--textMuted)" }}>max {c.weight}</span>
                      <span style={{ fontSize: 16, fontWeight: 900, color: "var(--accent)" }}>
                        {hs.score ?? aiS}<span style={{ fontSize: 12, fontWeight: 400, color: "var(--textMuted)" }}>/{c.weight}</span>
                      </span>
                    </div>
                  </div>
                  {hs.rationale && (
                    <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.55, background: "var(--inputBg)", borderRadius: 6, padding: "8px 12px", marginBottom: 10 }}>
                      {hs.rationale}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      onClick={() => { updScore(c.key, "action", "accepted"); updScore(c.key, "score", aiS); }}
                      style={{ background: hs.action === "accepted" ? "var(--accentBg)" : "var(--inputBg)", color: hs.action === "accepted" ? "var(--accent)" : "var(--textMuted)", border: "none", borderRadius: 7, padding: "6px 14px", fontSize: 12, fontWeight: hs.action === "accepted" ? 700 : 400, cursor: "pointer", fontFamily: "inherit", transition: "all 0.13s" }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 14, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>check</span>Accept ({aiS})
                    </button>
                    <button
                      onClick={() => updScore(c.key, "action", "modified")}
                      style={{ background: hs.action === "modified" ? "var(--accentBg)" : "var(--inputBg)", color: hs.action === "modified" ? "var(--accent)" : "var(--textMuted)", border: "none", borderRadius: 7, padding: "6px 14px", fontSize: 12, fontWeight: hs.action === "modified" ? 700 : 400, cursor: "pointer", fontFamily: "inherit", transition: "all 0.13s" }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 14, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>edit</span>Modify
                    </button>
                  </div>
                  {hs.action === "modified" && (
                    <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                      <div style={{ width: 100 }}>
                        <div style={{ ...lbl, marginBottom: 4 }}>Score (0–{c.weight})</div>
                        <input
                          type="number" min={0} max={c.weight}
                          style={{ ...IS, padding: "8px 10px" }}
                          value={hs.score ?? aiS}
                          onChange={(e) => updScore(c.key, "score", Math.min(c.weight, Math.max(0, parseInt(e.target.value) || 0)))}
                        />
                      </div>
                    </div>
                  )}
                  {hs.action && (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ ...lbl, marginBottom: 4 }}>
                        {hs.action === "modified" ? "Reason for change" : "Your comment on this score"} <span style={{ color: "var(--accent)" }}>*</span>
                      </div>
                      <input
                        style={IS} value={hs.reason || ""}
                        onChange={(e) => updScore(c.key, "reason", e.target.value)}
                        placeholder={hs.action === "modified"
                          ? `Why you changed the AI score (at least ${MIN_RATIONALE_LENGTH} characters)`
                          : `Why you agree with this score (at least ${MIN_RATIONALE_LENGTH} characters)`}
                        aria-invalid={Boolean(rationaleIssues[c.key])}
                      />
                      {rationaleIssues[c.key] && (
                        <div style={issueStyle}>
                          <span className="material-symbols-outlined" style={{ fontSize: 13, lineHeight: 1 }}>edit_note</span>
                          {rationaleIssues[c.key]}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Overall comments */}
            <div style={{ ...card, marginBottom: 14 }}>
              <div style={lbl}>Overall Assessment Comments</div>
              <textarea
                rows={4} style={{ ...IS, minHeight: 90 }}
                value={overallComments}
                onChange={(e) => setAssessing((p) => ({ ...p, overallComments: e.target.value }))}
                placeholder="Overall observations, recommendations, and key takeaways…"
              />
            </div>

            {/* Submit */}
            {submitOk && (
              <div style={{ background: "var(--accentBg)", color: "var(--accent)", borderRadius: 8, padding: "10px 16px", fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
                {submitOk}
              </div>
            )}
            <button
              onClick={submitAssessment}
              disabled={!canSubmit || submitting}
              style={{ ...btn(true), fontSize: 15, padding: "12px 28px", opacity: (!canSubmit || submitting) ? 0.55 : 1 }}
            >
              {submitting ? "Saving…" : "Submit Assessment"}
            </button>
            {rationaleNote && <div style={{ fontSize: 12, color: "var(--warning)", marginTop: 6 }}>{rationaleNote}</div>}
            {!assessorName.trim() && (
              <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 6 }}>Enter your name above to submit.</div>
            )}
          </div>
        )}
        </>
        )}
      </div>
    );
  };

  const reminderBadgeCount = useMemo(() => {
    if (!reminderData?.assessors) return null;
    const withWork = reminderData.assessors.filter((a) => a.outstanding > 0);
    return withWork.length > 0 ? withWork.length : null;
  }, [reminderData]);

  /**
   * Workload is loaded when the tab is opened, not on mount.
   *
   * It reads the whole portfolio and every assessment to work out who owes
   * what, which is not a cost worth paying for anyone who never opens the
   * Reminders tab. Assessors with work are pre-ticked so the common case is
   * one click; anyone clear is left unticked rather than hidden, so the
   * decision to chase them anyway stays available.
   */
  useEffect(() => {
    if ((subView !== "remind" && subView !== "progress") || (!canManageAssessment && !canSendReminders && !canAssess && !isAdmin) || reminderData) return;
    let cancelled = false;
    workloadAct({})
      .then((d) => {
        if (cancelled) return;
        setReminderData(d);
        setReminderPicked(d.assessors.filter((a) => a.outstanding > 0).map((a) => a.email));
      })
      .catch((err) => { if (!cancelled) toastError("Could not load assessor workload", friendlyError(err)); });
    return () => { cancelled = true; };
  }, [subView, canManageAssessment, canSendReminders, canAssess, isAdmin, reminderData, workloadAct]);

  const sendReminders = async () => {
    setReminderBusy(true);
    try {
      const res = await sendRemindersAct({
        emails: reminderPicked,
        note: reminderNote.trim() || undefined,
        // Explicitly chosen recipients are honoured even where nothing is due:
        // the sender has already made that call by ticking the box.
        includeClear: true,
      });
      const detail = [
        `${res.sent} sent`,
        res.failures.length ? `${res.failures.length} failed` : null,
      ].filter(Boolean).join(" · ");
      if (res.failures.length) toastError("Some reminders did not send", res.failures[0]);
      else toastSuccess("Reminders sent", detail);
      setReminderNote("");
      // Re-read so the counts reflect anything scored since the tab was opened.
      setReminderData(null);
    } catch (err) {
      toastError("Could not send reminders", friendlyError(err));
    }
    setReminderBusy(false);
  };

  // ── REMINDERS SUB-VIEW ─────────────────────────────────────────────────────
  /**
   * Chase assessors about what is waiting for them.
   *
   * Recipients are picked rather than blasted, and anyone with nothing
   * outstanding is unticked by default — being chased for work you have
   * finished is the fastest way to teach someone to ignore the next one.
   *
   * Each row shows that person's own count, because the mail does too: "you
   * have 4 to assess" is a request, "there are 40 in the queue" is a
   * statistic addressed to nobody.
   */
  const renderRemind = () => {
    const rows = reminderData?.assessors ?? [];
    const withWork = rows.filter((r) => r.outstanding > 0);

    return (
      <div>
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>Remind assessors</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.7 }}>
            Sends the Vanta reminder email with each person&apos;s own outstanding count and a link straight to the
            Assessment tab. {reminderData
              ? `${reminderData.pendingTotal} ${reminderData.pendingTotal === 1 ? "idea is" : "ideas are"} in the queue; ${withWork.length} of ${rows.length} ${rows.length === 1 ? "assessor has" : "assessors have"} something outstanding.`
              : "Loading workload…"}
          </div>
        </div>

        {rows.length === 0 ? (
          <div style={{ ...card, color: "var(--textMuted)", fontSize: 14, lineHeight: 1.7 }}>
            {reminderData
              ? "Nobody is marked as an assessor yet. Team Access is where that flag is set — until then there is nobody to remind."
              : "Loading…"}
          </div>
        ) : (
          <>
            <div style={{ ...card, padding: 0, overflow: "hidden", marginBottom: 16 }}>
              {rows.map((r) => {
                const on = reminderPicked.includes(r.email);
                return (
                  <label key={r.email}
                         style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", cursor: "pointer" }}>
                    <input type="checkbox" checked={on} style={{ accentColor: "#F97316" }}
                           onChange={() => setReminderPicked((p) =>
                             p.includes(r.email) ? p.filter((x) => x !== r.email) : [...p, r.email])} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700 }}>{r.name || r.email}</div>
                      <div style={{ fontSize: 12, color: "var(--textMuted)" }}>{r.email}</div>
                    </div>
                    <span style={{
                      fontSize: 11.5, fontWeight: 800, padding: "2px 9px", borderRadius: 20, whiteSpace: "nowrap",
                      background: r.outstanding > 0 ? "var(--warningBg)" : "var(--bgSub)",
                      color:      r.outstanding > 0 ? "var(--warning)"   : "var(--textMuted)",
                    }}>
                      {r.outstanding > 0 ? `${r.outstanding} to assess` : "Nothing due"}
                    </span>
                  </label>
                );
              })}
            </div>

            <div style={{ ...card }}>
              <div style={lbl}>Add a line to the email (optional)</div>
              <textarea
                style={{ ...IS, minHeight: 70, marginBottom: 14 }}
                value={reminderNote}
                onChange={(e) => setReminderNote(e.target.value)}
                placeholder="e.g. We are aiming to clear the queue before Friday's IC."
              />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <button
                  onClick={sendReminders}
                  disabled={reminderBusy || reminderPicked.length === 0}
                  style={{ ...btn(true), opacity: reminderBusy || reminderPicked.length === 0 ? 0.5 : 1 }}
                >
                  {reminderBusy ? "Sending…" : `Send to ${reminderPicked.length || "…"}`}
                </button>
                <button onClick={() => setReminderPicked(withWork.map((r) => r.email))}
                        style={{ ...btn(false, false, true), fontSize: 12.5 }}>
                  Select everyone with work ({withWork.length})
                </button>
                <button onClick={() => setReminderPicked([])}
                        style={{ ...btn(false, false, true), fontSize: 12.5 }}>
                  Clear
                </button>
              </div>
              <div style={{ fontSize: 12, color: "var(--textDim)", marginTop: 12, lineHeight: 1.6 }}>
                Every send is recorded in Email History, delivered or not, so a reminder that never arrived is
                visible rather than assumed.
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  // ── LOG SUB-VIEW ───────────────────────────────────────────────────────────
  const renderLog = () => {
    const allWithArchived = cvxAssessmentsWithArchived ?? [];
    const archivedOnly = allWithArchived.filter((a) => a.archived);
    const logAssessments = showArchived ? archivedOnly : assessments;

    // Build ordered idea list for the matrix
    const ideaOrder = [];
    const seenIdeas = new Set();
    [...logAssessments].reverse().forEach((a) => {
      if (!seenIdeas.has(a.ideaName)) { seenIdeas.add(a.ideaName); ideaOrder.push(a.ideaName); }
    });

    // ── Assessment outcome summary ─────────────────────────────────────────
    // Derive per-idea avg human score → grade → outcome bucket
    // (A* / A = Passed, B / C = Reserved, D = Declined)
    const ideaAvgScores = {};
    logAssessments.forEach((a) => {
      if (!ideaAvgScores[a.ideaName]) ideaAvgScores[a.ideaName] = [];
      ideaAvgScores[a.ideaName].push(a.humanTotal);
    });
    let passed = 0, reserved = 0, declined = 0;
    Object.values(ideaAvgScores).forEach((scores) => {
      const avg = scores.reduce((s, v) => s + v, 0) / scores.length;
      const g = getGrade(avg).grade;
      if (g === "A*" || g === "A") passed++;
      else if (g === "B" || g === "C") reserved++;
      else declined++;
    });
    const totalIdeas = passed + reserved + declined;

    const filteredIdeas = (logSearch
      ? ideaOrder.filter((name) => name.toLowerCase().includes(logSearch.toLowerCase()))
      : ideaOrder).sort((a, b) => {
        if (logSort === "name") return a.localeCompare(b);
        if (logSort === "score") {
          const average = (name) => {
            const scores = ideaAvgScores[name] || [];
            return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
          };
          return average(b) - average(a);
        }
        return ideaOrder.indexOf(a) - ideaOrder.indexOf(b);
      });
    const logPageCount = Math.max(1, Math.ceil(filteredIdeas.length / PAGE_SIZE));
    const currentLogPage = Math.min(logPage, logPageCount - 1);
    const visibleIdeas = filteredIdeas.slice(currentLogPage * PAGE_SIZE, (currentLogPage + 1) * PAGE_SIZE);

    // Lookup: ideaName → assessorName → record
    const lookup = {};
    logAssessments.forEach((a) => {
      if (!lookup[a.ideaName]) lookup[a.ideaName] = {};
      lookup[a.ideaName][a.assessorName] = a;
    });

    const thStyle = { padding: "8px 10px", fontSize: 11, fontWeight: 700, color: "var(--textMuted)", textAlign: "center", whiteSpace: "nowrap", borderBottom: "2px solid var(--cardBorder)", background: "var(--inputBg)" };
    const tdStyle = { padding: "7px 10px", fontSize: 12, borderBottom: "1px solid var(--cardBorder)", textAlign: "center", color: "var(--text)" };
    const tdIdeaStyle = { padding: "10px 12px", fontSize: 13, fontWeight: 700, color: "var(--text)", borderBottom: "1px solid var(--cardBorder)", background: "var(--card)", verticalAlign: "top", maxWidth: 300, overflow: "hidden" };
    const tdAssessorStyle = { ...tdStyle, textAlign: "left", paddingLeft: 14, color: "var(--textMuted)", fontStyle: "italic" };

    return (
      <div>
        {/* ── Outcome summary cards ── */}
        {totalIdeas > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)", gap: 10, marginBottom: 20 }}>
            {[
              // Tokens, not literals: #FFF4ED is a light-theme peach that does
              // not move with the theme, and three identical oranges made
              // passed, reserved and declined indistinguishable at a glance —
              // which is the only thing this row exists to convey.
              { label: "Ideas Assessed", value: totalIdeas,  color: "var(--text)",      bg: "var(--card)" },
              { label: "Passed",         value: passed,      color: "var(--success)",   bg: "var(--successBg)" },
              { label: "Reserved",       value: reserved,    color: "var(--textMuted)", bg: "var(--bgSub)" },
              { label: "Declined",       value: declined,    color: "var(--danger)",    bg: "var(--dangerBg)" },
            ].map(({ label, value, color, bg }) => (
              <div key={label} style={{ background: bg, border: "1px solid var(--cardBorder)", borderRadius: 10, padding: "14px 16px", textAlign: "center" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color, letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
                <div style={{ fontSize: 26, fontWeight: 900, color, lineHeight: 1.1 }}>{value}</div>
                {totalIdeas > 0 && label !== "Ideas Assessed" && (
                  <div style={{ fontSize: 11, color, opacity: 0.7, marginTop: 2 }}>
                    {Math.round((value / totalIdeas) * 100)}%
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {/* Grade key */}
        {totalIdeas > 0 && (
          <div style={{ fontSize: 11, color: "var(--textMuted)", marginBottom: 16, display: "flex", gap: 14, flexWrap: "wrap" }}>
            <span>Grade key:</span>
            <span style={{ color: "var(--success)" }}>A* ≥86, A ≥76 → <strong>Passed</strong></span>
            <span style={{ color: "var(--warning)" }}>B ≥66, C ≥57 → <strong>Reserved</strong></span>
            <span style={{ color: "var(--danger)" }}>D &lt;57 → <strong>Declined</strong></span>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input style={{ ...IS, maxWidth: 240 }} value={logSearch} onChange={(e) => setLogSearch(e.target.value)} placeholder="Search by idea…" />
            <select aria-label="Sort assessment log" style={{ ...IS, width: "auto", fontSize: 13 }} value={logSort} onChange={(e) => setLogSort(e.target.value)}>
              <option value="recent">Most recently assessed</option>
              <option value="name">Idea name A–Z</option>
              <option value="score">Highest average score</option>
            </select>
            {/* Period filters. Years are drawn from the data, so uploading
                history for an earlier year makes that year selectable without
                anything else changing. */}
            <select style={{ ...IS, width: "auto", fontSize: 13 }} value={logYear}
                    onChange={(e) => { setLogYear(e.target.value); setLogQuarter("All"); }}>
              <option value="All">All years</option>
              {(periodInfo.years ?? []).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select style={{ ...IS, width: "auto", fontSize: 13 }} value={logQuarter}
                    onChange={(e) => setLogQuarter(e.target.value)}>
              <option value="All">All quarters</option>
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>Q{q}</option>)}
            </select>
            {periodInfo.undated > 0 && (
              <span style={{ fontSize: 11.5, color: "var(--textMuted)" }}
                    title="These have no readable date, so they appear only under All years.">
                {periodInfo.undated} undated
              </span>
            )}
            {/* Toggle between human and AI score views */}
            <div style={{ display: "inline-flex", gap: 2, background: "var(--inputBg)", borderRadius: 8, padding: 3, border: "1px solid var(--cardBorder)" }}>
              {[["human", "Human Scores"], ["ai", "AI Scores"]].map(([id, lbl]) => (
                <button key={id} onClick={() => setLogScoreType(id)} style={{ ...btn(logScoreType === id), padding: "5px 14px", fontSize: 12, borderRadius: 6, border: "none" }}>{lbl}</button>
              ))}
            </div>
            {isSuperAdmin && (
              <button
                onClick={() => { setShowArchived(!showArchived); setArchiveSelecting(false); setArchiveSelected(new Set()); }}
                style={{ ...btn(showArchived), padding: "5px 14px", fontSize: 12, borderRadius: 6 }}
              >
                {showArchived ? "← Back to Active" : `Archived${archivedOnly.length ? ` (${new Set(archivedOnly.map((a) => a.ideaName)).size})` : ""}`}
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {canImport && (
              <>
                <input
                  ref={importRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: "none" }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setImporting("Reading the file…");
                    try {
                      const { rows, skipped } = await parseAssessmentExcel(file);
                      setImporting(`Importing ${rows.length} assessment${rows.length === 1 ? "" : "s"}…`);
                      const res = await importAssessments({ rows });
                      const parts = [
                        `${res.created} added`,
                        res.updated ? `${res.updated} updated` : null,
                        res.linked ? `${res.linked} linked to initiatives` : null,
                        skipped.length ? `${skipped.length} rows had no score and were skipped` : null,
                        res.undated ? `${res.undated} had no readable date` : null,
                      ].filter(Boolean);
                      setImporting("");
                      toastSuccess("Assessments imported", parts.join(" · "));
                    } catch (err) {
                      setImporting("");
                      toastError("Could not import that file", friendlyError(err));
                    }
                    if (importRef.current) importRef.current.value = "";
                  }}
                />
                <button
                  onClick={() => importRef.current?.click()}
                  disabled={!!importing}
                  style={{ ...btn(false), opacity: importing ? 0.6 : 1 }}
                  title="Import completed assessments from a spreadsheet — scores, grades and outcomes"
                >
                  {importing || "↑ Import assessments"}
                </button>
              </>
            )}
            <button onClick={openExportPicker} disabled={!(cvxAllWithArchived ?? []).length} style={{ ...btn(true), opacity: (cvxAllWithArchived ?? []).length ? 1 : 0.4 }}>↓ Export Excel</button>
            {isSuperAdmin && !showArchived && logAssessments.length > 0 && !archiveSelecting && (
              <button
                onClick={() => { setArchiveSelecting(true); setArchiveSelected(new Set()); }}
                style={{ ...btn(false), fontSize: 12 }}
              >
                Archive…
              </button>
            )}
            {!showArchived && archiveSelecting && (
              <>
                <button
                  onClick={() => {
                    if (archiveSelected.size === filteredIdeas.length) setArchiveSelected(new Set());
                    else setArchiveSelected(new Set(filteredIdeas));
                  }}
                  style={{ ...btn(false), fontSize: 12 }}
                >
                  {archiveSelected.size === filteredIdeas.length ? "Deselect All" : "Select All"}
                </button>
                <button
                  disabled={archiveSelected.size === 0}
                  onClick={async () => {
                    const names = [...archiveSelected];
                    const ok = await confirmDialog({
                      title: `Archive ${names.length} initiative${names.length === 1 ? "" : "s"}?`,
                      message: `All assessments for ${names.length === 1 ? `"${names[0]}"` : `${names.length} initiatives`} will be archived and hidden from the active log. You can unarchive them later.`,
                      confirmLabel: "Archive", tone: "default",
                    });
                    if (ok) {
                      for (const ideaName of names) await archiveIdeaMut({ ideaName });
                      toastSuccess("Archived", `${names.length} initiative${names.length === 1 ? "" : "s"} archived.`);
                      setArchiveSelecting(false);
                      setArchiveSelected(new Set());
                    }
                  }}
                  style={{ ...btn(true), fontSize: 12, opacity: archiveSelected.size === 0 ? 0.4 : 1 }}
                >
                  Archive {archiveSelected.size > 0 ? `(${archiveSelected.size})` : ""}
                </button>
                <button onClick={() => { setArchiveSelecting(false); setArchiveSelected(new Set()); }} style={{ ...btn(false), fontSize: 12 }}>Cancel</button>
              </>
            )}
          </div>
        </div>

        {filteredIdeas.length === 0 ? (
          <div style={{ ...card, textAlign: "center", padding: "44px 24px", color: "var(--textMuted)" }}>
            {logAssessments.length ? "No ideas match your search." : showArchived ? "No archived assessments." : "No completed assessments yet. Start from the Queue tab."}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, textAlign: "left", minWidth: 160 }}>Idea Name</th>
                  <th style={{ ...thStyle, textAlign: "left", minWidth: 140 }}>Assessor</th>
                  {ASSESS_CRITERIA.map((c) => (
                    <th key={c.key} style={{ ...thStyle, minWidth: 80 }}>
                      {c.label}<br />
                      <span style={{ fontWeight: 400, color: "var(--textDim)" }}>/{c.weight}</span>
                    </th>
                  ))}
                  <th style={{ ...thStyle, minWidth: 60 }}>Total</th>
                  <th style={{ ...thStyle, minWidth: 50 }}>Grade</th>
                </tr>
              </thead>
              <tbody>
                {visibleIdeas.map((ideaName) => {
                  const byAssessor = lookup[ideaName] || {};
                  const assessorSet = [...allAssessorNames];
                  Object.keys(byAssessor).forEach((n) => { if (!assessorSet.includes(n)) assessorSet.push(n); });
                  const list = assessorSet.length ? assessorSet : Object.keys(byAssessor);

                  return list.map((assessorName, idx) => {
                    const a     = byAssessor[assessorName];
                    const total = a ? (logScoreType === "human" ? a.humanTotal : a.aiTotal) : null;
                    const grade = a ? (logScoreType === "human" ? a.humanGrade : a.aiGrade) : null;
                    const g     = total != null ? getGrade(total) : null;

                    return (
                      <tr key={`${ideaName}-${assessorName}`} style={{ background: idx % 2 === 0 ? "var(--card)" : "var(--pageBg)" }}>
                        {/* Idea name cell spans all assessor rows; admin gets a clear button */}
                        {idx === 0 ? (
                          <td style={{ ...tdIdeaStyle, verticalAlign: "middle" }} rowSpan={list.length} title={ideaName}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              {!showArchived && archiveSelecting && (
                                <input
                                  type="checkbox"
                                  checked={archiveSelected.has(ideaName)}
                                  onChange={() => {
                                    setArchiveSelected((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(ideaName)) next.delete(ideaName);
                                      else next.add(ideaName);
                                      return next;
                                    });
                                  }}
                                  style={{ cursor: "pointer", width: 15, height: 15, flexShrink: 0 }}
                                />
                              )}
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block", minWidth: 0, flex: 1 }}>{ideaName}</span>
                              {showArchived && isSuperAdmin && (
                                <button
                                  onClick={async () => {
                                    await unarchiveIdeaMut({ ideaName });
                                    toastSuccess("Unarchived", `"${ideaName}" restored to the active log.`);
                                  }}
                                  style={{ ...btn(false), fontSize: 11, padding: "2px 8px", flexShrink: 0, whiteSpace: "nowrap" }}
                                >
                                  Unarchive
                                </button>
                              )}
                            </div>
                          </td>
                        ) : null}
                        <td style={tdAssessorStyle}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            {assessorName}
                            {a?.assessmentType === "manual" && (
                              <span style={{ fontSize: 10, fontWeight: 700, background: "var(--accentBg)", color: "var(--accent)", padding: "1px 6px", borderRadius: 8 }}>Manual</span>
                            )}
                            {a && canonicalAssessorName(a.assessorName).toLowerCase() === sessionAssessorName.toLowerCase() && (
                              <button
                                onClick={() => editAssessment(a)}
                                style={{ background: "none", border: "1px solid var(--border)", borderRadius: 5, padding: "1px 6px", fontSize: 10, color: "var(--accent)", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        </td>
                        {ASSESS_CRITERIA.map((c) => {
                          const cr    = a ? ((a.criteria || {})[c.key] || {}) : null;
                          const score = cr ? (logScoreType === "human" ? cr.humanScore : cr.aiScore) : null;
                          return (
                            <td key={c.key} style={tdStyle}>
                              {score != null ? score : <span style={{ color: "var(--textDim)" }}>—</span>}
                            </td>
                          );
                        })}
                        <td style={{ ...tdStyle, fontWeight: 700, color: g ? g.color : "var(--textDim)" }}>
                          {total != null ? total : "—"}
                        </td>
                        <td style={{ ...tdStyle, fontWeight: 700, color: g ? g.color : "var(--textDim)" }}>
                          {grade || "—"}
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
            <Pagination
              page={currentLogPage}
              pageCount={logPageCount}
              itemCount={filteredIdeas.length}
              onPageChange={setLogPage}
            />
          </div>
        )}
      </div>
    );
  };

  // ── PROGRESS SUB-VIEW (super admin only) ──────────────────────────────────
  const renderProgress = () => {
    const availableIdeas = getAssessableIdeas(portfolio, cvxQueueItems);
    const totalIdeas = availableIdeas.length;

    const assessorList = allAssessorNames;

    // Count unique ideas assessed per assessor
    const assessorStats = assessorList.map((name) => {
      const membership = cvxAssessorsFromRoles.find((user) =>
        canonicalAssessorName(user.name || user.email).toLowerCase() === name.toLowerCase(),
      );
      const outstanding = countOutstandingForAssessor(
        availableIdeas,
        { name, email: membership?.email },
        allAssessments,
      );
      const assessed = totalIdeas - outstanding;
      return {
        name,
        email: membership?.email,
        assessed,
        outstanding,
        total: totalIdeas,
        pct: totalIdeas > 0 ? Math.round((assessed / totalIdeas) * 100) : 0,
      };
    });
    assessorStats.sort((a, b) => b.assessed - a.assessed);

    const availableIdeaNames = new Set(availableIdeas.map((idea) => (idea.name || "").trim().toLowerCase()));
    const uniqueIdeasAssessed = new Set(allAssessments
      .filter((assessment) => availableIdeaNames.has((assessment.ideaName || "").trim().toLowerCase()))
      .map((assessment) => (assessment.ideaName || "").trim().toLowerCase())).size;
    const avgPct = assessorStats.length > 0
      ? Math.round(assessorStats.reduce((s, a) => s + a.pct, 0) / assessorStats.length)
      : 0;

    return (
      <div>
        {/* Summary stat cards */}
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(3,1fr)", gap: 10, marginBottom: 20 }}>
          {[
            ["Total Assessors", assessorList.length,        "Configured in Team Access"],
            ["Ideas Assessed",  uniqueIdeasAssessed,        `of ${totalIdeas} in queue`],
            ["Avg Progress",    assessorStats.length > 0 ? avgPct + "%" : "—", "Across all assessors"],
          ].map(([label, value, sub]) => (
            <div key={label} style={{ background: "var(--card)", border: "1px solid var(--cardBorder)", borderRadius: 10, padding: "14px 16px", textAlign: "center" }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "var(--textMuted)", letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: "var(--text)", lineHeight: 1.1 }}>{value}</div>
              <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 2 }}>{sub}</div>
            </div>
          ))}
        </div>

        {/* Per-assessor bar chart */}
        <div style={{ ...card }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Assessor Progress</div>
              <div style={{ fontSize: 13, color: "var(--textMuted)" }}>
                {totalIdeas} idea{totalIdeas !== 1 ? "s" : ""} in queue
              </div>
            </div>
            {(canSendReminders || canManageAssessment || isAdmin || canAssess) && (
              <button
                onClick={() => setSubView("remind")}
                style={{ ...btn(false), fontSize: 12, padding: "6px 14px", display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16, lineHeight: 1 }}>notifications_active</span> Remind Assessors →
              </button>
            )}
          </div>

          {cvxUsers === undefined && allAssessments.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 24px", color: "var(--textMuted)", fontSize: 13 }}>
              Loading assessors and progress…
            </div>
          ) : assessorList.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 24px", color: "var(--textMuted)", fontSize: 13 }}>
              No assessors configured yet. Assign the Assessor role in Team Access.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {assessorStats.map(({ name, email, assessed, outstanding, total, pct }) => {
                const barColor = pct >= 80 ? "var(--accent)" : pct >= 50 ? "var(--accent)" : pct >= 25 ? "var(--accent)" : "var(--textMuted)";
                const initials = name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
                return (
                  <div key={name}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--accentBg)", color: "var(--accent)", fontSize: 13, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          {initials}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
                          <div style={{ fontSize: 12, color: "var(--textMuted)" }}>
                            {assessed} of {total} idea{total !== 1 ? "s" : ""} assessed
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
                        {outstanding > 0 && (canSendReminders || canManageAssessment || isAdmin || canAssess) && (
                          <button
                            onClick={() => {
                              if (email) setReminderPicked([email]);
                              setSubView("remind");
                            }}
                            title="Open reminder for this assessor"
                            style={{ ...btn(false), padding: "4px 10px", fontSize: 11 }}
                          >
                            <span className="material-symbols-outlined" style={{ fontSize: 13, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>notifications_active</span>Remind
                          </button>
                        )}
                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                          <div style={{ fontSize: 22, fontWeight: 900, color: barColor, lineHeight: 1 }}>{pct}%</div>
                          <div style={{ fontSize: 11, color: "var(--textDim)" }}>{assessed}/{total}</div>
                        </div>
                      </div>
                    </div>
                    <div style={{ height: 10, background: "var(--inputBg)", borderRadius: 99, overflow: "hidden", border: "1px solid var(--cardBorder)" }}>
                      <div style={{ height: "100%", width: pct + "%", background: barColor, borderRadius: 99, minWidth: assessed > 0 ? 8 : 0 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── TOP-LEVEL RENDER ───────────────────────────────────────────────────────
  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>Assessment</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 2 }}>Idea Assessment Centre · Trium Venture Studio</div>
        </div>
      </div>

      {/* Tab navigation */}
      <div style={{ borderBottom: "1px solid var(--cardBorder)", marginBottom: 20, display: "flex" }}>
        {[
          ["queue",    "Queue",    qCount   > 0 ? qCount   : null, "var(--accentBg)", "var(--accent)"],
          ["assess",   "Assess",   null, null, null],
          ["log",      "Log",      logCount > 0 ? logCount : null, "var(--accentBg)",   "var(--accent)"],
          ...((canManageAssessment || canAssess || isAdmin) ? [["progress", "Progress", null, null, null]] : []),
          ...((canSendReminders || canManageAssessment || isAdmin || canAssess) ? [["remind", "Reminders", reminderBadgeCount, "var(--accentBg)", "var(--accent)"]] : []),
        ].map(([id, label, badge, badgeBg, badgeColor]) => (
          <button key={id} onClick={() => setSubView(id)} style={tabStyle(subView === id)}>
            {label}
            {badge != null && (
              <span style={{ background: badgeBg, color: badgeColor, fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 10, marginLeft: 5 }}>
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Sub-view rendering */}
      {subView === "queue"    && renderQueue()}
      {subView === "assess"   && renderAssess()}
      {subView === "log"      && renderLog()}
      {subView === "progress" && (canManageAssessment || canAssess || isAdmin) && renderProgress()}
      {subView === "remind"   && (canSendReminders || canManageAssessment || isAdmin || canAssess) && renderRemind()}

      {showExportPicker && (() => {
        const all = cvxAllWithArchived ?? [];
        const ideaNames = [...new Set(all.map((a) => a.ideaName))];
        const recentFirst = ideaNames.sort((a, b) => {
          const aMax = Math.max(...all.filter((r) => r.ideaName === a).map((r) => r._creationTime || 0));
          const bMax = Math.max(...all.filter((r) => r.ideaName === b).map((r) => r._creationTime || 0));
          return bMax - aMax;
        });
        const archivedIdeas = new Set(all.filter((r) => r.archived).map((r) => r.ideaName));
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={() => setShowExportPicker(false)}>
            <div style={{ background: "var(--card)", borderRadius: 12, padding: 24, maxWidth: 480, width: "90%", maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: "0 8px 32px rgba(0,0,0,0.25)" }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>Select Initiatives to Export</h3>
              <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--textMuted)" }}>Recently assessed are pre-selected. Archived initiatives are marked.</p>
              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <button onClick={() => setExportSelected(new Set(recentFirst))} style={{ fontSize: 12, padding: "4px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--pageBg)", cursor: "pointer", fontFamily: "inherit", color: "var(--text)" }}>Select All</button>
                <button onClick={() => setExportSelected(new Set())} style={{ fontSize: 12, padding: "4px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--pageBg)", cursor: "pointer", fontFamily: "inherit", color: "var(--text)" }}>Deselect All</button>
              </div>
              <div style={{ overflow: "auto", flex: 1, border: "1px solid var(--border)", borderRadius: 8, padding: 4 }}>
                {recentFirst.map((name) => (
                  <label key={name} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", cursor: "pointer", borderRadius: 6, fontSize: 13, background: exportSelected.has(name) ? "var(--accentBg)" : "transparent" }}>
                    <input
                      type="checkbox"
                      checked={exportSelected.has(name)}
                      onChange={() => {
                        setExportSelected((prev) => {
                          const next = new Set(prev);
                          next.has(name) ? next.delete(name) : next.add(name);
                          return next;
                        });
                      }}
                    />
                    <span style={{ flex: 1 }}>{name}</span>
                    {archivedIdeas.has(name) && (
                      <span style={{ fontSize: 10, fontWeight: 700, background: "var(--pageBg)", color: "var(--textMuted)", padding: "1px 6px", borderRadius: 8, border: "1px solid var(--border)" }}>Archived</span>
                    )}
                  </label>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 16, justifyContent: "flex-end" }}>
                <button onClick={() => setShowExportPicker(false)} style={{ fontSize: 13, padding: "8px 16px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--pageBg)", cursor: "pointer", fontFamily: "inherit", color: "var(--text)" }}>Cancel</button>
                <button
                  disabled={exportSelected.size === 0}
                  onClick={() => { exportXLSX(exportSelected); setShowExportPicker(false); }}
                  style={{ fontSize: 13, padding: "8px 16px", borderRadius: 8, border: "none", background: "var(--accent)", color: "#fff", cursor: exportSelected.size ? "pointer" : "not-allowed", fontFamily: "inherit", fontWeight: 600, opacity: exportSelected.size ? 1 : 0.5 }}
                >
                  Export {exportSelected.size} Initiative{exportSelected.size !== 1 ? "s" : ""}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
