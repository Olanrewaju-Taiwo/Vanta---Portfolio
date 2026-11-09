/**
 * App.jsx — thin shell / root component
 *
 * This file wires together all the extracted components and provides the
 * top-level application frame: session timeout, Convex data layer, and the
 * renderView() dispatcher.
 *
 * Data architecture: EVERYTHING lives in Convex — portfolio, decisions,
 * actions, investors, engagements, fundraising and services are all
 * relational tables. Google Sheets is now only a legacy import source:
 * a one-time seed migrates old Sheets data into empty Convex tables, and
 * the admin "Re-sync" performs a full Sheets → Convex replace.
 *
 * What lives here:
 *   - useQuery / useMutation calls for every Convex table
 *   - Auth state (signOut via useAuthActions)
 *   - Session timeout (30-minute inactivity → signOut; 25-minute warning)
 *   - handleUpdateIdea, handleAddIdea, handleHideItem, handleMoveToDashboard
 *   - importFromSheets / fixActivePortfolio (Convex bulk-import)
 *   - renderView() — switch statement routing view IDs to components
 *   - SideNav — collapsible rail plus workspace header, rendered on every view
 *   - Admin PIN modal overlay
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../convex/_generated/api";

// ── Internal utilities + constants ────────────────────────────────────────────
import { STAGES, STAGE_META, ADMIN_PIN, BANK_PHASES, JUNK_NAMES } from "./constants.js";
import { fmt, isOverdue, isDone, LS, newAudit, authFetch } from "./utils.js";
import { setToken } from "./authStore.js";
import { btn } from "./styles.js";
import { roleHasPermission } from "../convex/permissionCatalog";
import useBreakpoint from "./hooks/useBreakpoint.js";
import useTheme from "./hooks/useTheme.js";

// ── Component imports ──────────────────────────────────────────────────────────
import SideNav           from "./components/SideNav.jsx";
import ToastHost         from "./components/ui/ToastHost.jsx";
import ViewBoundary      from "./components/ui/ViewBoundary.jsx";
import PasswordInput     from "./components/ui/PasswordInput.jsx";
import { guard, toastError, friendlyError } from "./toast.js";
import DialogHost        from "./components/ui/DialogHost.jsx";
import Dashboard         from "./components/Dashboard.jsx";
import BankView          from "./components/BankView.jsx";
import InitiativeProfile from "./components/InitiativeProfile.jsx";
import Intake            from "./components/Intake.jsx";
import EditModal         from "./components/EditModal.jsx";
import IdeaBank          from "./components/IdeaBank.jsx";
import DuplicateModal    from "./components/DuplicateModal.jsx";
import Home              from "./components/Home.jsx";

// Secondary workspaces are loaded only when opened. The executive home,
// portfolio and idea-bank views remain immediate; heavier tools no longer
// delay a first visit to Vanta.
const AssessmentHub       = React.lazy(() => import("./components/AssessmentHub.jsx"));
const FinancialSummary    = React.lazy(() => import("./components/FinancialSummary.jsx"));
const FundsView           = React.lazy(() => import("./components/FundsView.jsx"));
const InfoRoomView        = React.lazy(() => import("./components/InfoRoomView.jsx"));
const DeveloperView        = React.lazy(() => import("./components/DeveloperView.jsx"));
const RiskRadar           = React.lazy(() => import("./components/RiskRadar.jsx"));
const MonthlyReport       = React.lazy(() => import("./components/MonthlyReport.jsx"));
const TeamAccess          = React.lazy(() => import("./components/TeamAccess.jsx"));
const BroadcastComposer   = React.lazy(() => import("./components/BroadcastComposer.jsx"));
const EmailHistoryView    = React.lazy(() => import("./components/EmailHistoryView.jsx"));
const ResearchView        = React.lazy(() => import("./components/ResearchView.jsx"));
const LPReportsView       = React.lazy(() => import("./components/LPReportsView.jsx"));
const AiAsk               = React.lazy(() => import("./components/AiAsk.jsx"));
const Decisions           = React.lazy(() => import("./components/Decisions.jsx"));
const ServicesView        = React.lazy(() => import("./components/ServicesView.jsx"));
const InvestorDB          = React.lazy(() => import("./components/InvestorDB.jsx"));
const EngagementTracker   = React.lazy(() => import("./components/EngagementTracker.jsx"));
const FundraisingPipeline = React.lazy(() => import("./components/FundraisingPipeline.jsx"));
const ContactsView        = React.lazy(() => import("./components/ContactsView.jsx"));
const AiDock              = React.lazy(() => import("./components/AiDock.jsx"));
const WorkloadView        = React.lazy(() => import("./components/WorkloadView.jsx"));
const CustomFieldsAdmin   = React.lazy(() => import("./components/CustomFieldsAdmin.jsx"));
const MPRView             = React.lazy(() => import("./components/MPRView.jsx"));
const AppConfig           = React.lazy(() => import("./components/AppConfig.jsx"));
const ActivityView        = React.lazy(() => import("./components/ActivityView.jsx"));
const PipelineView            = React.lazy(() => import("./components/PipelineView.jsx"));
const InvestorRelationsView   = React.lazy(() => import("./components/InvestorRelationsView.jsx"));
const DueDiligenceView        = React.lazy(() => import("./components/DueDiligenceView.jsx"));
const InvestmentCommitteeView = React.lazy(() => import("./components/InvestmentCommitteeView.jsx"));
const AutomationsView         = React.lazy(() => import("./components/AutomationsView.jsx"));
const MetricsSearchPreview    = React.lazy(() => import("./components/MetricsSearchPreview.jsx"));
const ProfileView             = React.lazy(() => import("./components/ProfileView.jsx"));

// ── CONSTANTS ──────────────────────────────────────────────────────────────────

/**
 * VIEW_LABELS — maps view IDs to the human-readable title shown in TopNav.
 */
const VIEW_LABELS = {
  dashboard:   "Portfolio Dashboard",
  metrics:     "Metrics Search",
  bank_view:   "Idea Bank",
  intake:      "Idea Intake",
  assess:      "Assessment",
  financials:  "Financials",
  funds:       "Funds",
  inforoom:    "Info Room",
  developer:   "Developer",
  risk:        "Risk Radar",
  report:      "Monthly Report",
  research:    "Company Research",
  lpreports:   "LP Reports",
  ask:         "AI Ask",
  decisions:   "Decisions & Actions",
  services:    "Services",
  bank:        "Idea Bank (Archive)",
  contacts:    "Contacts",
  fields:      "Custom Fields",
  workload:    "Needs Attention",
  investors:   "Investor Database",
  engagements: "Engagements",
  fundraising: "Fundraising Pipeline",
  team:        "Team Access",
  broadcast:   "Broadcast Email",
  emailHistory: "Email History",
  config:      "Display Settings",
  activity:    "Activity",
  mpr:         "Single View",
  pipeline:    "Investment Pipeline",
  ir:          "Investor Relations",
  diligence:   "Due Diligence",
  committee:   "Investment Committee",
  automations: "Automations & Notifications",
  profile:     "My Profile",
};

/** Session timeout constants — inactivity thresholds. */
const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // sign out at 30 minutes idle
const SESSION_WARN_MS    = 25 * 60 * 1000; // warn at 25 minutes idle

/**
 * Rotating loading messages shown during initial data fetch.
 * Cycle every 1.8 s to keep the screen lively.
 */
const LOADING_MSGS = [
  "Assembling your venture intelligence…",
  "Interrogating the spreadsheet oracle…",
  "Decoding signals from the portfolio universe…",
  "Triangulating Trium data nodes…",
  "Syncing with the mothership…",
  "Calibrating the venture matrix…",
  "Waking up dormant data neurons…",
  "Establishing uplink to the deal database…",
  "Consulting the data gods. Please hold.",
  "Running portfolio diagnostics…",
];

/**
 * Suspense fallback for a workspace whose chunk is still downloading.
 *
 * Views are code-split, so on a slow connection the first visit to a tab
 * waits on a network request. Without a visible signal that reads as
 * "loading", the app looks like it ignored the click, which invites people
 * to click again. The bar is fixed to the top of the viewport so it is
 * visible wherever the page is scrolled.
 */
function WorkspaceLoading() {
  const [msg, setMsg] = useState(() => Math.floor(Math.random() * LOADING_MSGS.length));
  useEffect(() => {
    const t = setInterval(() => setMsg((n) => (n + 1) % LOADING_MSGS.length), 1600);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      {/* Slim indeterminate route bar pinned to the top of the viewport */}
      <div style={{ position: "fixed", top: 0, left: 0, right: 0, height: 3, zIndex: 600, overflow: "hidden", background: "transparent" }}>
        <div style={{
          height: "100%", width: "40%", borderRadius: 2,
          background: "linear-gradient(90deg, transparent, #F97316, transparent)",
          animation: "vantaRouteBar 1.1s ease-in-out infinite",
        }} />
      </div>

      <style>{`
        @keyframes vantaRouteBar { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
        @keyframes vantaSpin     { to { transform: rotate(360deg); } }
        @keyframes vantaBreathe  {
          0%,100% { transform: scale(1);    box-shadow: 0 10px 26px rgba(249,115,22,0.34); }
          50%     { transform: scale(1.07); box-shadow: 0 16px 40px rgba(249,115,22,0.52); }
        }
        @keyframes vantaBounce   { 0%,80%,100% { transform: translateY(0); opacity: 0.45; } 40% { transform: translateY(-7px); opacity: 1; } }
        @keyframes vantaRise     { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>

      <div style={{
        minHeight: "62vh", display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", gap: 22,
        fontFamily: "'Lato',sans-serif",
      }}>
        {/* Animated Vanta mark: an orbiting ring around a breathing tile */}
        <div style={{ position: "relative", width: 76, height: 76, display: "grid", placeItems: "center" }}>
          <div style={{
            position: "absolute", inset: -12, borderRadius: "50%",
            border: "2px solid rgba(249,115,22,0.16)", borderTopColor: "#F97316",
            animation: "vantaSpin 0.85s linear infinite",
          }} />
          <div style={{
            width: 72, height: 72, borderRadius: 20,
            background: "linear-gradient(135deg, #F97316 0%, #EA6A0A 100%)",
            display: "grid", placeItems: "center",
            color: "#fff", fontSize: 34, fontWeight: 900, letterSpacing: "-1px",
            animation: "vantaBreathe 1.6s ease-in-out infinite",
          }}>V</div>
        </div>

        {/* Rotating, on-brand loading line */}
        <div key={msg} style={{
          fontSize: 13.5, fontWeight: 600, color: "var(--textMuted)",
          textAlign: "center", maxWidth: 340, minHeight: 20, padding: "0 20px",
          animation: "vantaRise 0.5s ease both",
        }}>
          {LOADING_MSGS[msg]}
        </div>

        {/* Three bouncing dots */}
        <div style={{ display: "flex", gap: 7 }}>
          {[0, 1, 2].map((d) => (
            <span key={d} style={{
              width: 7, height: 7, borderRadius: "50%", background: "#F97316",
              animation: `vantaBounce 0.9s ease-in-out ${d * 0.16}s infinite`,
            }} />
          ))}
        </div>
      </div>
    </>
  );
}


// ── MAIN APP COMPONENT ─────────────────────────────────────────────────────────

export default function App() {
  // ── Auth + layout ──────────────────────────────────────────────────────────
  const { signOut }     = useAuthActions();
  const authToken       = useAuthToken();
  const { dark, toggle } = useTheme();
  const bp              = useBreakpoint();
  const isMobile        = bp === "mobile";

  // Keep the module-level token store in sync with the Convex JWT
  useEffect(() => { setToken(authToken); }, [authToken]);

  // ── Activity tracking ──────────────────────────────────────────────────────
  // Fire-and-forget: tracking must never break the app (e.g. before the
  // activity backend is deployed), so every call swallows failures.
  const logActivityMut = useMutation(api.activity.log);
  const beatMut        = useMutation(api.activity.beat);
  const track = useCallback((event, detail) => {
    try { logActivityMut({ event, detail }).catch(() => {}); } catch {}
  }, [logActivityMut]);
  const trackRef = useRef(track);
  useEffect(() => { trackRef.current = track; }, [track]);

  // Session start + presence heartbeat every 4 minutes while the app is open
  useEffect(() => {
    trackRef.current("signin", "session started");
    const hb = setInterval(() => { try { beatMut().catch(() => {}); } catch {} }, 4 * 60 * 1000);
    return () => clearInterval(hb);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── URL-based routing ─────────────────────────────────────────────────────
  const navigate = useNavigate();
  const location = useLocation();

  const PATH_TO_VIEW = {
    "/":            "home",
    "/dashboard":   "dashboard",
    "/profile":     "profile",
    "/metrics":     "metrics",
    "/ideas":       "bank_view",
    "/intake":      "intake",
    "/assess":      "assess",
    "/financials":  "financials",
    "/funds":       "funds",
    "/info-room":   "inforoom",
    "/developer":   "developer",
    "/risk":        "risk",
    "/report":      "report",
    "/research":    "research",
    "/lp-reports":  "lpreports",
    "/ask":         "ask",
    "/decisions":   "decisions",
    "/services":    "services",
    "/bank":        "bank",
    "/contacts":    "contacts",
    "/fields":      "fields",
    "/workload":    "workload",
    "/investors":   "investors",
    "/engagements": "engagements",
    "/fundraising": "fundraising",
    "/team":        "team",
    "/broadcast":   "broadcast",
    "/email-history": "emailHistory",
    "/config":      "config",
    "/activity":    "activity",
    "/mpr":         "mpr",
    "/pipeline":            "pipeline",
    "/investor-relations":  "ir",
    "/diligence":           "diligence",
    "/committee":           "committee",
    "/automations":         "automations",
  };
  const VIEW_TO_PATH = Object.fromEntries(Object.entries(PATH_TO_VIEW).map(([k, v]) => [v, k]));

  const view    = PATH_TO_VIEW[location.pathname] ?? "home";
  const mprOpen = location.pathname === "/mpr";

  // Navigate to a view by name, clearing selected idea
  const navTo = useCallback((v, anchor) => {
    setSelectedIdea(null);
    if (v !== "home") track("view", VIEW_LABELS[v] || v);
    navigate(`${VIEW_TO_PATH[v] ?? "/" + v}${anchor ? `#${anchor}` : ""}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, track]);

  // Unknown / removed routes (e.g. legacy /crm) fall back to the dashboard.
  useEffect(() => {
    if (!PATH_TO_VIEW[location.pathname]) navigate("/dashboard");
  }, [location.pathname, navigate]);

  useEffect(() => {
    const anchor = location.hash.slice(1);
    if (!anchor) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      const target = document.getElementById(anchor);
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
        window.clearInterval(timer);
      } else if (++attempts >= 20) {
        window.clearInterval(timer);
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [location.hash, location.pathname]);

  const [selectedIdea, setSelectedIdea] = useState(null); // open initiative profile
  // Contact the rail's search asked us to open, consumed once by ContactsView.
  const [focusContact, setFocusContact] = useState(null);

  const [editingItem,  setEditingItem]  = useState(null); // open edit modal

  // Opens an initiative profile and records who looked at it
  const openIdea = useCallback((idea) => {
    if (idea) track("initiative", (idea.fullName || idea.name || "").trim());
    setSelectedIdea(idea);
  }, [track]);

  // Sign-out wrapper so manual sign-outs land in the activity log
  const doSignOut = useCallback(() => {
    track("signout", "manual");
    signOut();
  }, [signOut, track]);

  // ── Session timeout ────────────────────────────────────────────────────────
  const [sessionWarning, setSessionWarning] = useState(false);
  const lastActivityRef = useRef(Date.now());

  useEffect(() => {
    // Bump the last-activity timestamp on any user interaction
    const bump = () => { lastActivityRef.current = Date.now(); setSessionWarning(false); };
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll"];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));

    // Poll every 30 s; sign out if idle > SESSION_TIMEOUT_MS, warn if > SESSION_WARN_MS
    const tick = setInterval(() => {
      const idle = Date.now() - lastActivityRef.current;
      if (idle >= SESSION_TIMEOUT_MS)      { trackRef.current("signout", "auto — session timeout"); signOut(); }
      else if (idle >= SESSION_WARN_MS)    { setSessionWarning(true); }
      else                                 { setSessionWarning(false); }
    }, 30_000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      clearInterval(tick);
    };
  }, [signOut]);

  // ── Role-based access ──────────────────────────────────────────────────────
  // Roles come from the server (userRoles table) and are enforced server-side
  // on every mutation. The client PIN only unlocks admin UI for users whose
  // server role is already admin/superAdmin — viewers gain nothing from it.
  // superAdmin → full admin UI automatically
  // admin      → editor everywhere; admin UI after PIN unlock
  // viewer     → strictly read-only
  const myRole = useQuery(api.userRoles.getCurrentRole);
  const myProfile = useQuery(api.userProfiles.current);
  const [showProfileReminder, setShowProfileReminder] = useState(false);
  const [profileReminderHandled, setProfileReminderHandled] = useState(false);

  useEffect(() => {
    if (myProfile && myProfile.completion < 100 && !profileReminderHandled) {
      setShowProfileReminder(true);
      setProfileReminderHandled(true);
    }
  }, [myProfile, profileReminderHandled]);

  /**
   * A signed-in user with no role row has been removed from Team Access.
   *
   * The server now refuses their requests either way, but a removed user would
   * otherwise sit in a shell of an app watching every query fail. `undefined`
   * is Convex's "still loading" — only an explicit `null` means no row.
   */
  useEffect(() => {
    if (myRole === null) {
      trackRef.current("signout", "access removed");
      signOut();
    }
  }, [myRole, signOut]);

  // ── Convex portfolio mutations ─────────────────────────────────────────────
  const cvxPortfolio      = useQuery(api.portfolio.list);
  const addPortfolioMut   = useMutation(api.portfolio.add);
  const updPortfolioMut   = useMutation(api.portfolio.update);
  const hidePortfolioMut  = useMutation(api.portfolio.hide);
  const sendToPipelineMut = useMutation(api.portfolio.sendToPipeline);
  const moveStageMut      = useMutation(api.portfolio.moveStage);
  const rmvPortfolioMut   = useMutation(api.portfolio.remove);
  const bulkImportMut     = useMutation(api.portfolio.bulkImport);
  const fixTabsMut        = useMutation(api.portfolio.fixTabs);
  const cleanupAndFixMut  = useMutation(api.portfolio.cleanupAndFix);

  // ── Portfolio / bank derived views ─────────────────────────────────────────
  // Items with bank phases always belong in the bank regardless of stage.
  const isBankPhase = (p) => BANK_PHASES.has((p.phase || "").toLowerCase().trim());

  // A freshly-sourced idea that still has a pipeline position (evoStage — e.g.
  // Monday submissions at Sourcing) belongs in the pipeline, even though its
  // "Awaiting Review" phase would otherwise file it in the Idea Bank.
  //
  // It belongs there *instead of* the bank, not as well as it. The Idea Bank is
  // where set-aside ideas go, so listing a brand-new submission in both places
  // means the one queue nobody triages shows the same item as the queue people
  // work from, and it is no longer obvious which is the real one. Assessed and
  // decided items stay bank-only, so a declined idea never resurfaces.
  const isFreshPipelineItem = (p) =>
    typeof p.evoStage === "number" && (!p.assessmentStatus || p.assessmentStatus === "not_assessed");

  // Active pipeline: excludes hidden/banked items; portfolioTab is authoritative
  const portfolio = (cvxPortfolio ?? [])
    .filter((p) => {
      if (p.portfolioTab === "hidden") return false;
      if (p.portfolioTab === "bank")   return false;
      if (isBankPhase(p) && !isFreshPipelineItem(p)) return false;
      return true;
    })
    .map((p) => ({ ...p, id: p._id }))
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));

  // Bank: items explicitly tagged as bank or with bank phases
  const bank = (cvxPortfolio ?? [])
    .filter((p) => {
      if (p.portfolioTab === "hidden") return false;
      if (p.portfolioTab === "bank")   return true;
      if (isBankPhase(p))              return !isFreshPipelineItem(p);
      return false;
    })
    .map((p) => ({ ...p, id: p._id }));

  /**
   * What the Assessment queue sees: the portfolio, plus inbound submissions
   * still sitting in the bank.
   *
   * The bank is not opened up wholesale. Most of what is in it was put there
   * by a person who decided not to progress it, and dragging all of that into
   * the assessment queue would bury the handful of things actually waiting on
   * a decision under years of settled ones.
   *
   * Only externally-submitted, still-unassessed rows cross over — which is
   * exactly the set arriving from Monday. They live in the bank and are
   * triaged from here; nothing else about the bank changes.
   */
  /**
   * A bank item reaches the queue two ways.
   *
   * It arrived from intake and has never been looked at, or somebody sent it
   * there deliberately from the Idea Bank. The second is an explicit act, so
   * it gets an explicit status rather than being inferred — "queued" means a
   * person asked for this to be assessed, which is different from "nobody has
   * touched it yet" and should not be conflated with it.
   *
   * The old check also accepted status "not_assessed" from external sources
   * only, and that is kept so submissions ingested before `queued` existed
   * still appear without needing a migration.
   */
  const awaitingFromIntake = bank.filter((p) => {
    if (p.assessmentStatus === "assessed") return false;
    // "awaiting" is the same state under an older name, written by the profile
    // before the vocabulary was unified. Accepted so existing records still
    // reach the queue without needing a migration first.
    if (p.assessmentStatus === "queued" || p.assessmentStatus === "awaiting" || p.assessmentStatus === "in_progress") return true;
    return (p.source === "external" || p.submissionType)
      && (!p.assessmentStatus || p.assessmentStatus === "not_assessed");
  });
  const assessable = [...portfolio, ...awaitingFromIntake];

  /**
   * Send an idea to the assessment queue.
   *
   * Reopening a declined idea clears the previous result as well as the
   * status: the lane an idea sits in is driven by assessmentResult, so leaving
   * "declined" on it would put it back in the queue while still showing as
   * declined on the board. The score in the assessment log is untouched — that
   * is the record of what was decided, and reopening does not unmake it.
   */
  /**
   * Phase is cleared alongside the result, and that is not belt-and-braces.
   *
   * The Idea Bank decides an idea's lane with
   * `assessmentResult || phase || "awaiting review"`, so a declined idea
   * carries the verdict in both fields. Clearing only the result would leave
   * "Declined" in the phase and the idea would sit in the Declined lane while
   * also sitting in the assessment queue — reopened everywhere except where
   * anyone would look.
   */
  const queueFields = { assessmentStatus: "queued", assessmentResult: "", phase: "Awaiting Review" };

  const sendToAssessment = guard(
    "Send to assessment",
    (idea) => updPortfolioMut({ id: idea._id ?? idea.id, fields: queueFields }),
    "Sent to the assessment centre",
  );

  const sendAllToAssessment = guard(
    "Send to assessment",
    async (ideas) => {
      for (const idea of ideas) {
        await updPortfolioMut({ id: idea._id ?? idea.id, fields: queueFields });
      }
    },
    "Sent to the assessment centre",
  );

  // ── Supporting data — all relational, all in Convex ───────────────────────
  const cvxDecisions    = useQuery(api.decisions.list);
  const cvxActions      = useQuery(api.actions.list);
  const cvxInvestors    = useQuery(api.investors.list);
  const cvxEngagements  = useQuery(api.engagements.list);
  const cvxFundraising  = useQuery(api.fundraising.list);
  const cvxServices     = useQuery(api.services.list);
  const cvxCapitalCalls = useQuery(api.capitalCalls.list);
  const cvxLpReports    = useQuery(api.lpReports.list);
  const cvxDocuments    = useQuery(api.documents.list);
  const cvxUploadedFiles = useQuery(api.uploadedFiles.list, view === "ir" ? {} : "skip");
  const cvxDiligence    = useQuery(api.diligence.list);
  const cvxIcMemos      = useQuery(api.icMemos.list);
  const cvxCommitments  = useQuery(api.commitments.list);

  // Components historically key on `id`; Convex documents use `_id`.
  const withId = (rows) => (rows ?? []).map((r) => ({ ...r, id: r._id }));
  const decisions    = withId(cvxDecisions);
  const actions      = withId(cvxActions);
  const investors    = withId(cvxInvestors);
  const engagements  = withId(cvxEngagements);
  const fundraising  = withId(cvxFundraising);
  const services     = withId(cvxServices);
  const capitalCalls = withId(cvxCapitalCalls);
  const lpReports    = withId(cvxLpReports);
  const documents    = withId(cvxDocuments);
  const uploadedFiles = cvxUploadedFiles ?? [];

  /** Everything past its date, platform-wide. Drives both Home and the view. */
  const overdueItems = useQuery(api.workload.overdue, { limit: 100 }) ?? [];

  /**
   * Open a venture's profile from anywhere it is named.
   *
   * Most views hold only the venture's name, not its row, so this is the
   * single place that resolves one to the other. Passed down wherever a
   * venture name is rendered, so those names are links rather than dead ends.
   *
   * Declared here, after `portfolio`, and not with the other UI state: a
   * dependency on a `const` declared further down the component throws on
   * every render.
   */
  const openVentureByName = useCallback((name) => {
    if (!name) return;
    const wanted = String(name).trim().toLowerCase();
    // Venture names arrive from free-text columns on other tables, so match
    // exactly first and fall back to a trimmed, case-insensitive compare.
    const idea =
      portfolio.find((p) => p.name === name) ??
      portfolio.find((p) => String(p.name ?? "").trim().toLowerCase() === wanted);
    if (!idea) return;

    // Order matters: navTo clears the selected idea, so selecting first and
    // navigating second would land on an empty dashboard.
    navTo("dashboard");
    openIdea(idea);
  }, [portfolio, navTo, openIdea]);
  const diligence    = withId(cvxDiligence);
  const icMemos      = withId(cvxIcMemos);
  const commitments  = withId(cvxCommitments);

  // Mutations for the supporting tables
  const addDecisionMut     = useMutation(api.decisions.add);
  const updDecisionMut     = useMutation(api.decisions.update);
  const updActionMut       = useMutation(api.actions.update);
  const addInvestorMut     = useMutation(api.investors.add);
  const addEngagementMut   = useMutation(api.engagements.add);
  const updEngagementMut   = useMutation(api.engagements.update);
  const addFundraisingMut  = useMutation(api.fundraising.add);
  const addCapitalCallMut  = useMutation(api.capitalCalls.add);
  const updCapitalCallMut  = useMutation(api.capitalCalls.update);
  const addLpReportMut     = useMutation(api.lpReports.add);
  const updLpReportMut     = useMutation(api.lpReports.update);
  const addDocumentMut     = useMutation(api.documents.add);
  const updDocumentMut     = useMutation(api.documents.update);
  const addDiligenceMut    = useMutation(api.diligence.add);
  const updDiligenceMut    = useMutation(api.diligence.update);
  const addCommitmentMut   = useMutation(api.commitments.add);
  const updCommitmentMut   = useMutation(api.commitments.update);

  // Bulk importers — used by the one-time Sheets migration + admin Re-sync
  const seedDecisionsMut   = useMutation(api.decisions.bulkImport);
  const seedActionsMut     = useMutation(api.actions.bulkImport);
  const seedInvestorsMut   = useMutation(api.investors.bulkImport);
  const seedEngagementsMut = useMutation(api.engagements.bulkImport);
  const seedFundraisingMut = useMutation(api.fundraising.bulkImport);
  const seedServicesMut    = useMutation(api.services.bulkImport);
  const addServiceMut      = useMutation(api.services.add);
  const updateServiceMut   = useMutation(api.services.update);
  const removeServiceMut   = useMutation(api.services.remove);
  const updateInvestorMut  = useMutation(api.investors.update);
  const removeInvestorMut  = useMutation(api.investors.remove);
  const updateFundraisingMut = useMutation(api.fundraising.update);
  const removeFundraisingMut = useMutation(api.fundraising.remove);
  const updateEngagementMut  = useMutation(api.engagements.update);
  const removeEngagementMut  = useMutation(api.engagements.remove);
  const removeDecisionMut    = useMutation(api.decisions.remove);
  const removeActionMut      = useMutation(api.actions.remove);

  const [auditLog, setAuditLog] = useState(() => LS.get("vanta3_audit") || []);

  /**
   * Last resort for anything not routed through `guard`.
   *
   * A rejected promise with no handler is invisible to the user and only shows
   * in the console, which is exactly the silent failure this is here to stop.
   * Handlers should still use `guard` so the message names what was attempted;
   * this only catches what slips past.
   */
  useEffect(() => {
    const onRejection = (e) => {
      const reason = e?.reason;
      // Convex retries transport errors on its own; reporting those would cry
      // wolf on a brief network blip.
      if (String(reason?.message ?? "").includes("WebSocket")) return;
      toastError("Something went wrong", friendlyError(reason));
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);

  // ── UI state ───────────────────────────────────────────────────────────────
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const roleIsEditor = myRole?.role === "admin" || myRole?.role === "superAdmin";
  // isEditor: pure server role — viewers are read-only no matter what
  const isEditor = roleIsEditor;
  // isAdmin: superAdmins always; admins after PIN unlock; never viewers
  const isAdmin  = myRole?.role === "superAdmin" || (pinUnlocked && roleIsEditor);
  // isSuperAdmin: the delete gate. Server enforces the same rule, so this only
  // decides whether the control is offered.
  const isSuperAdmin = myRole?.role === "superAdmin";
  const initiativeOwners = useQuery(api.userRoles.listInitiativeOwners, isEditor ? {} : "skip") ?? [];
  const portfolioWithOwnerNames = useMemo(() => portfolio.map((item) => ({
    ...item,
    leadName: initiativeOwners.find((owner) => owner.email === String(item.lead || "").toLowerCase())?.name || item.lead,
  })), [portfolio, initiativeOwners]);
  const [showPin,  setShowPin]  = useState(false);
  const [pin,      setPin]      = useState("");
  const [pinErr,   setPinErr]   = useState("");

  // Sync / import state
  const [syncStatus,      setSyncStatus]      = useState("loading");
  const [loadingMsgIdx,   setLoadingMsgIdx]   = useState(0);
  const [importingSheets, setImportingSheets] = useState(false);
  const [importMsg,       setImportMsg]       = useState("");
  const [duplicates,      setDuplicates]      = useState([]);
  const [showDuplicates,  setShowDuplicates]  = useState(false);

  // ── One-time migration guard ───────────────────────────────────────────────
  const hasSeededRef = useRef(false); // ensures the Sheets → Convex seed fires at most once per session

  // ── Convex loading state — app is ready once every table has answered ─────
  useEffect(() => {
    const pending = [cvxPortfolio, cvxDecisions, cvxActions, cvxInvestors, cvxEngagements, cvxFundraising, cvxServices, cvxCapitalCalls, cvxLpReports, cvxDocuments]
      .some((q) => q === undefined);
    setSyncStatus(pending ? "loading" : "synced");
  }, [cvxPortfolio, cvxDecisions, cvxActions, cvxInvestors, cvxEngagements, cvxFundraising, cvxServices, cvxCapitalCalls, cvxLpReports, cvxDocuments]);

  // ── One-time migration: seed empty Convex tables from Google Sheets ────────
  // Runs once per session after auth + queries settle. Only tables that are
  // still empty get seeded, so Convex stays the source of truth afterwards.
  // authToken is null until Convex auth initialises; firing before it's ready
  // would send an unauthenticated request and receive a 401.
  useEffect(() => {
    const loaded = [cvxDecisions, cvxActions, cvxInvestors, cvxEngagements, cvxFundraising, cvxServices];
    if (!authToken || hasSeededRef.current || loaded.some((q) => q === undefined)) return;
    hasSeededRef.current = true;
    if (loaded.every((q) => q.length > 0)) return; // nothing to migrate
    (async () => {
      try {
        const res  = await authFetch("/api/state");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Sheets fetch failed");
        const seeds = [
          [cvxDecisions,   data.decisions,   seedDecisionsMut],
          [cvxActions,     data.actions,     seedActionsMut],
          [cvxInvestors,   data.investors,   seedInvestorsMut],
          [cvxEngagements, data.engagements, seedEngagementsMut],
          [cvxFundraising, data.fundraising, seedFundraisingMut],
          [cvxServices,    data.services,    seedServicesMut],
        ];
        let migrated = 0;
        for (const [current, incoming, seed] of seeds) {
          if (current.length === 0 && (incoming?.length ?? 0) > 0) {
            const r = await seed({ items: incoming });
            migrated += r.inserted ?? 0;
          }
        }
        if (migrated > 0) setImportMsg(`✓ Migrated ${migrated} records from Google Sheets into Convex.`);
      } catch (e) {
        console.warn("Sheets migration skipped:", e.message);
      }
    })();
  }, [authToken, cvxDecisions, cvxActions, cvxInvestors, cvxEngagements, cvxFundraising, cvxServices]);

  // Rotate loading messages while waiting for first load
  useEffect(() => {
    if (syncStatus !== "loading") return;
    const t = setInterval(() => setLoadingMsgIdx((i) => (i + 1) % LOADING_MSGS.length), 1800);
    return () => clearInterval(t);
  }, [syncStatus]);

  /**
   * Full Sheets → Convex re-sync (admin action).
   * Atomically replaces the Convex portfolio with the latest data from Sheets,
   * then replaces every supporting table that has data in Sheets. Tables with
   * no Sheets data are left untouched so Convex-native records survive.
   */
  const importFromSheets = async () => {
    setImportingSheets(true);
    setImportMsg("");
    track("resync", "Google Sheets → Convex full replace");
    try {
      const res = await authFetch("/api/state");
      if (res.status === 401) throw new Error("Session expired — please sign out and sign back in.");
      if (res.status === 503) throw new Error("Server misconfiguration — CONVEX_SITE_URL not set in Vercel.");
      let data;
      try { data = await res.json(); } catch { throw new Error(`Server error (HTTP ${res.status}) — check Vercel logs.`); }
      if (!res.ok) throw new Error(data.error || "Fetch failed");

      const activeItems = (data.portfolio || []).map((p) => ({ ...p, portfolioTab: "active" }));
      const bankItems   = (data.bank      || []).map((p) => ({ ...p, portfolioTab: "bank"   }));
      const allItems    = [...activeItems, ...bankItems];

      console.log("[Re-sync] Sheets returned:", activeItems.length, "portfolio,", bankItems.length, "bank");
      const result = await bulkImportMut({ items: allItems, replace: true });
      console.log("[Re-sync] Convex inserted:", result.inserted);

      // Supporting tables: full replace, but only where Sheets actually has data
      const crmSeeds = [
        [data.decisions,   seedDecisionsMut],
        [data.actions,     seedActionsMut],
        [data.investors,   seedInvestorsMut],
        [data.engagements, seedEngagementsMut],
        [data.fundraising, seedFundraisingMut],
        [data.services,    seedServicesMut],
      ];
      let crmCount = 0;
      for (const [incoming, seed] of crmSeeds) {
        if ((incoming?.length ?? 0) === 0) continue;
        const r = await seed({ items: incoming, replace: true });
        crmCount += r.inserted ?? 0;
      }
      setImportMsg(`✓ Synced ${result.inserted} initiatives (${activeItems.length} pipeline, ${bankItems.length} bank) + ${crmCount} CRM records.`);
    } catch (e) {
      setImportMsg("Sync failed: " + e.message);
    }
    setImportingSheets(false);
  };

  /**
   * Removes junk rows and moves misclassified active items to the bank.
   * Compares live Convex data against Sheets to find discrepancies.
   */
  const fixActivePortfolio = async () => {
    setImportingSheets(true);
    setImportMsg("");
    try {
      const res  = await authFetch("/api/state");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fetch failed");

      const validNames = new Set((data.portfolio || []).map((p) => p.name.toLowerCase().trim()));
      const allItems   = cvxPortfolio ?? [];

      // Items that are clearly junk (too short, numeric, or known artefact names)
      const isJunkItem = (p) => {
        const n = (p.name || "").trim();
        if (!n || n.length < 3) return true;
        if (/^\d+$/.test(n))    return true;
        if (JUNK_NAMES.has(n.toLowerCase())) return true;
        return false;
      };

      const idsToDelete = allItems.filter(isJunkItem).map((p) => p._id);
      const idsToBank   = allItems
        .filter((p) => !isJunkItem(p) && p.portfolioTab !== "bank" && p.portfolioTab !== "hidden")
        .filter((p) => !validNames.has(p.name.toLowerCase().trim()))
        .map((p) => p._id);

      console.log("[Fix] Deleting junk:", idsToDelete.length, "| Moving to bank:", idsToBank.length);

      if (idsToDelete.length === 0 && idsToBank.length === 0) {
        setImportMsg("No items to fix — data looks correct.");
        setImportingSheets(false);
        return;
      }

      const result = await cleanupAndFixMut({ idsToDelete, idsToBank });
      setImportMsg(
        `✓ Cleaned up: deleted ${result.deleted} junk items, moved ${result.moved} to bank. Active portfolio: ${validNames.size} items.`
      );
    } catch (e) {
      setImportMsg("Fix failed: " + e.message);
    }
    setImportingSheets(false);
  };

  // Persist audit log locally (capped at 200 entries)
  useEffect(() => { LS.set("vanta3_audit", auditLog.slice(-200)); }, [auditLog]);

  // ── Admin PIN verification ─────────────────────────────────────────────────
  // Requires a non-empty configured PIN AND an admin-level server role.
  const verifyPin = () => {
    if (!roleIsEditor) {
      setPinErr("Your account role does not include admin access."); setPin("");
    } else if (ADMIN_PIN && pin === ADMIN_PIN) {
      setPinUnlocked(true); setShowPin(false); setPin(""); setPinErr("");
    } else {
      setPinErr("Incorrect PIN."); setPin("");
    }
  };

  // ── Portfolio mutation handlers ────────────────────────────────────────────

  /**
   * Updates a portfolio item in Convex and optionally logs an audit entry.
   *
   * @param {string} id      - Convex document ID.
   * @param {object} changes - Map of field → new value.
   * @param {string} field   - (optional) field name for audit log.
   * @param {*}      oldVal  - Previous value for audit.
   * @param {*}      newVal  - New value for audit.
   */
  const handleUpdateIdea = useCallback(async (id, changes, field, oldVal, newVal) => {
    try {
      await updPortfolioMut({ id, fields: changes });
      setSelectedIdea((prev) => (prev && (prev._id === id || prev.id === id) ? { ...prev, ...changes } : prev));
      if (field) setAuditLog((prev) => [...prev, newAudit(field, oldVal, newVal, id)]);
      const item = (cvxPortfolio ?? []).find((p) => p._id === id || p.id === id);
      track("edit", (item?.fullName || item?.name || changes.name || "initiative").toString());
    } catch (e) {
      toastError("Could not update initiative", friendlyError(e));
      throw e;
    }
  }, [updPortfolioMut, cvxPortfolio, track]);

  /**
   * Adds a new idea to the bank (ideas always enter via the bank).
   * Checks for duplicates before writing; shows the DuplicateModal if found.
   *
   * @param {object} idea - Idea object from Intake.
   */
  const handleAddIdea = useCallback(async (idea) => {
    const dup = [...portfolio, ...bank].find(
      (p) => p.name.toLowerCase().trim() === idea.name.toLowerCase().trim()
    );
    if (dup) { setDuplicates([idea.name]); setShowDuplicates(true); return; }
    const { id, _id, ...rest } = idea;
    await addPortfolioMut({ item: { ...rest, portfolioTab: "bank" } });
    navTo("bank_view");
  }, [addPortfolioMut, portfolio, bank]);

  /**
   * Moves the existing Idea Bank record into the Pipeline at Idea / Sourcing.
   *
   * @param {object} item - Bank idea to send to the Pipeline.
   */
  const handleSendToPipeline = useCallback(async (item) => {
    await sendToPipelineMut({ id: item._id || item.id });
    navTo("pipeline");
  }, [navTo, sendToPipelineMut]);

  /**
   * Hides an item so it no longer appears in any view.
   * The item stays in Convex but with portfolioTab = "hidden".
   *
   * @param {object} item - Portfolio item to hide.
   */
  const handleHideItem = useCallback(async (item) => {
    setSelectedIdea(null);
    await hidePortfolioMut({ id: item._id || item.id });
  }, [hidePortfolioMut]);

  // ── Derived badge counts ───────────────────────────────────────────────────
  // Single source for "what is late": the same indexed query the Needs
  // Attention view uses. Counting locally from `actions` alone under-reported,
  // because contact and engagement follow-ups live in tables this component
  // never loads.
  const overdue      = overdueItems.length;
  const pending      = decisions.filter((d) => d.status === "Pending").length;
  const riskCount    = portfolio.filter((p) => p.rag === "Red" || p.daysInStage > 180).length + overdue;
  const awaitingCount = portfolio.filter((p) => p.assessmentStatus === "awaiting").length;

  // ── Loading screen ─────────────────────────────────────────────────────────
  if (syncStatus === "loading") {
    return (
      <div
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          height: "100vh", flexDirection: "column", gap: 14, background: "var(--bg)",
        }}
      >
        <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: "-1px", color: "var(--text)" }}>Vanta</div>
        <div
          style={{
            fontSize: 14, color: "var(--text)", fontWeight: 600, textAlign: "center",
            maxWidth: 320, lineHeight: 1.5, minHeight: 44, transition: "opacity 0.3s",
          }}
        >
          {LOADING_MSGS[loadingMsgIdx]}
        </div>
        <div style={{ width: 220, height: 3, background: "var(--cardBorder)", borderRadius: 2, overflow: "hidden" }}>
          {/* The loading indicator is one of the two places brand orange is
              kept — the other is the wordmark. */}
          <div style={{ height: "100%", width: "60%", background: "var(--brand)", borderRadius: 2 }} />
        </div>
        <div style={{ fontSize: 11, color: "var(--textDim)", letterSpacing: "0.5px" }}>
          TRIUM · VENTURE INTELLIGENCE PLATFORM
        </div>
      </div>
    );
  }

  // ── Full-screen Single View (MPR) ──────────────────────────────────────────
  if (mprOpen) {
    return (
      <React.Suspense fallback={<WorkspaceLoading />}>
        <MPRView
          portfolio={portfolio}
          decisions={decisions}
          actions={actions}
          isAdmin={isAdmin}
          onExitMPR={() => navigate(-1)}
        />
      </React.Suspense>
    );
  }

  // ── Edit modal save handler ────────────────────────────────────────────────
  const handleEditSave = async (id, changes) => {
    await handleUpdateIdea(id, changes, null, null, null);
    setEditingItem((prev) => (prev ? { ...prev, ...changes } : null));
    setSelectedIdea((prev) => (prev && (prev._id === id || prev.id === id) ? { ...prev, ...changes } : prev));
  };


  // ── renderView() — route view ID to the correct component ─────────────────
  const renderView = () => {
    // InitiativeProfile takes precedence over any view
    if (selectedIdea) {
      return (
        <InitiativeProfile
          idea={selectedIdea}
          dark={dark}
          isAdmin={isAdmin}
          isEditor={isEditor}
          isMobile={isMobile}
          onBack={() => setSelectedIdea(null)}
          onUpdate={handleUpdateIdea}
          onHide={handleHideItem}
          initiativeOwners={initiativeOwners}
          onEdit={() => setEditingItem(selectedIdea)}
          auditLog={auditLog}
          onAssess={() => { navTo("assess"); }}
        />
      );
    }

    switch (view) {
      case "metrics":
        return <MetricsSearchPreview />;
      case "profile":
        return <ProfileView profile={myProfile} />;
      case "home":
        return (
          <Home
            portfolio={portfolio}  bank={bank}
            services={services}    decisions={decisions}  actions={actions}
            investors={investors}  engagements={engagements} fundraising={fundraising}
            isAdmin={isAdmin}      isMobile={isMobile}    bp={bp}
            dark={dark}
            overdueItems={overdueItems}
            onNav={(v) => navTo(v)}
            onSignOut={doSignOut}
            onToggleTheme={toggle}
            onAdminAccess={() => { setShowPin(true); setPinErr(""); setPin(""); }}
            onExitAdmin={() => { setPinUnlocked(false); setShowPin(false); }}
            onImportSheets={importFromSheets}
            importingSheets={importingSheets}
            importMsg={importMsg}
          />
        );
      case "dashboard":
        return (
          <Dashboard
            portfolio={portfolioWithOwnerNames} bank={bank} dark={dark}
            decisions={decisions} actions={actions}
            onSelectIdea={openIdea}
            onNav={(v) => navTo(v)}
            onImport={null}
            isMobile={isMobile} bp={bp}
            isAdmin={isAdmin}
            isEditor={isEditor}
            onDeleteItem={async (id) => { await rmvPortfolioMut({ id }); }}
          />
        );
      case "team":
        return isAdmin ? <TeamAccess /> : null;
      case "broadcast":
        return isSuperAdmin ? <BroadcastComposer /> : null;
      case "emailHistory":
        return isAdmin ? <EmailHistoryView /> : null;
      case "config":
        return isAdmin ? <AppConfig /> : null;
      case "activity":
        return isAdmin ? <ActivityView /> : null;
      case "bank_view":
        return (
          <BankView
            bank={bank} isAdmin={isAdmin} isEditor={isEditor}
            isSuperAdmin={isSuperAdmin} isMobile={isMobile}
            onSendToPipeline={handleSendToPipeline}
            onSendToAssessment={sendToAssessment}
            onSendAllToAssessment={sendAllToAssessment}
            onImport={null}
            onDelete={guard("Delete idea", (id) => rmvPortfolioMut({ id }), "Idea deleted")}
          />
        );
      case "intake":
        return <Intake />;
      case "assess":
        return (
          <AssessmentHub
            portfolio={assessable}
            onUpdateIdea={handleUpdateIdea}
            canAssess={isAdmin || Boolean(myRole?.isAssessor)}
            canManageAssessment={roleHasPermission(
              myRole?.role,
              myRole?.permissions,
              "assess.manage",
              myRole?.isAssessor,
            )}
            canSendReminders={isAdmin || roleHasPermission(
              myRole?.role,
              myRole?.permissions,
              "notifications.send",
              myRole?.isAssessor,
            )}
            canViewAssessment={true}
            canCompleteAssessment={roleHasPermission(
              myRole?.role,
              myRole?.permissions,
              "assess.complete",
              myRole?.isAssessor,
            )}
            canImport={roleHasPermission(
              myRole?.role,
              myRole?.permissions,
              "data.import",
              myRole?.isAssessor,
            )}
            canSyncMonday={roleHasPermission(
              myRole?.role,
              myRole?.permissions,
              "monday.sync",
              myRole?.isAssessor,
            )}
            dark={dark} isMobile={isMobile} isAdmin={isAdmin} isSuperAdmin={isSuperAdmin}
          />
        );
      case "financials":
        return (
          <FinancialSummary
            portfolio={portfolio} isAdmin={isAdmin} isEditor={isEditor} onUpdate={handleUpdateIdea}
            dark={dark}
          />
        );
      case "developer":
        return (
          <DeveloperView isSuperAdmin={isSuperAdmin} />
        );
      case "inforoom":
        return (
          <InfoRoomView isEditor={isEditor} portfolio={portfolio} isMobile={isMobile} />
        );
      case "funds":
        return (
          <FundsView
            isEditor={isEditor} isSuperAdmin={isSuperAdmin}
            portfolio={portfolio}
          />
        );
      case "risk":
        return (
          <RiskRadar
            portfolio={portfolio} decisions={decisions} actions={actions}
            onOpenVenture={openVentureByName}
          />
        );
      case "report":
        return (
          <MonthlyReport portfolio={portfolio} decisions={decisions} actions={actions} />
        );
      case "research":
        return (
          <ResearchView isMobile={isMobile} isEditor={isEditor} isSuperAdmin={isSuperAdmin} />
        );
      case "lpreports":
        return (
          <LPReportsView isMobile={isMobile} isEditor={isEditor} isSuperAdmin={isSuperAdmin} dark={dark} />
        );
      case "ask":
        return (
          <AiAsk onNav={navTo} />
        );
      case "decisions":
        return (
          <Decisions
            decisions={decisions} actions={actions} isAdmin={isAdmin}
            isEditor={isEditor} isSuperAdmin={isSuperAdmin} isMobile={isMobile}
            onUpdateDecision={guard("Update decision", (id, s) => updDecisionMut({ id, fields: { status: s } }), "Decision updated")}
            onUpdateAction={guard("Update action", (id, s) => updActionMut({ id, fields: { status: s } }), "Action updated")}
            onUpdateDecisionFields={guard("Update decision", (id, fields) => updDecisionMut({ id, fields }), "Decision updated")}
            onDeleteDecision={guard("Delete decision", (id) => removeDecisionMut({ id }), "Decision deleted")}
            onUpdateActionFields={guard("Update action", (id, fields) => updActionMut({ id, fields }), "Action updated")}
            onDeleteAction={guard("Delete action", (id) => removeActionMut({ id }), "Action deleted")}
          />
        );
      case "services":
        return (
          <ServicesView
            services={services} dark={dark} isAdmin={isAdmin}
            isEditor={isEditor} isSuperAdmin={isSuperAdmin} isMobile={isMobile}
            onImport={(d) => { if (d.services?.length) seedServicesMut({ items: d.services, replace: true }); }}
            onAdd={guard("Add engagement", (item) => addServiceMut({ item }), "Engagement added")}
            onUpdate={guard("Update engagement", (id, fields) => updateServiceMut({ id, fields }), "Engagement updated")}
            onDelete={guard("Delete engagement", (id) => removeServiceMut({ id }), "Engagement deleted")}
          />
        );
      case "bank":
        return (
          <IdeaBank bank={bank} isAdmin={isAdmin} onSendToPipeline={handleSendToPipeline} />
        );
      case "investors":
        return (
          <InvestorDB
            investors={investors}
            onAdd={guard("Add investor", (contact) => addInvestorMut({ item: contact }), "Investor added")}
            onUpdate={guard("Update investor", (id, fields) => updateInvestorMut({ id, fields }), "Investor updated")}
            onDelete={guard("Delete investor", (id) => removeInvestorMut({ id }), "Investor deleted")}
            isAdmin={isAdmin} isEditor={isEditor} isSuperAdmin={isSuperAdmin} isMobile={isMobile}
          />
        );
      case "engagements":
        return (
          <EngagementTracker
            engagements={engagements}
            onAdd={guard("Add engagement", (eng) => addEngagementMut({ item: eng }), "Engagement logged")}
            onComplete={guard("Mark engagement done", (id) => updEngagementMut({ id, fields: { status: "Completed" } }), "Marked done")}
            onUpdate={guard("Update engagement", (id, fields) => updateEngagementMut({ id, fields }), "Engagement updated")}
            onDelete={guard("Delete engagement", (id) => removeEngagementMut({ id }), "Engagement deleted")}
            isAdmin={isAdmin} isEditor={isEditor} isSuperAdmin={isSuperAdmin} isMobile={isMobile}
          />
        );
      case "fundraising":
        return (
          <FundraisingPipeline
            fundraising={fundraising}
            onAdd={guard("Add raise", (deal) => addFundraisingMut({ item: deal }), "Raise added")}
            onUpdate={guard("Update raise", (id, fields) => updateFundraisingMut({ id, fields }), "Raise updated")}
            onDelete={guard("Delete raise", (id) => removeFundraisingMut({ id }), "Raise deleted")}
            isAdmin={isAdmin} isEditor={isEditor} isSuperAdmin={isSuperAdmin} isMobile={isMobile}
          />
        );
      case "contacts":
        return (
          <ContactsView
            isEditor={isEditor}
            isMobile={isMobile}
            focusId={focusContact}
            onFocusHandled={() => setFocusContact(null)}
          />
        );
      case "fields":
        return isAdmin ? <CustomFieldsAdmin isMobile={isMobile} /> : null;
      case "workload":
        return (
          <WorkloadView
            isMobile={isMobile}
            onNav={navTo}
            onOpenVenture={openVentureByName}
            onOpenContact={(id) => { setFocusContact(id); navTo("contacts"); }}
          />
        );
      case "pipeline":
        return (
          <PipelineView
            portfolio={portfolioWithOwnerNames}
            diligence={diligence}
            icMemos={icMemos}
            documents={documents}
            initiativeOwners={initiativeOwners}
            isEditor={isEditor}
            onSelectIdea={openIdea}
            onNavigateTo={navTo}
            onMoveStage={guard("Move pipeline stage", (args) => moveStageMut(args), "Pipeline stage updated")}
            onGatePassed={guard("Record gate decision", (decision) => addDecisionMut({ item: decision }))}
          />
        );
      case "ir":
        return (
          <InvestorRelationsView
            investors={investors}
            capitalCalls={capitalCalls}
            lpReports={lpReports}
            documents={documents}
            uploadedFiles={uploadedFiles}
            portfolio={portfolio}
            commitments={commitments}
            fundraising={fundraising}
            isEditor={isEditor}
            isMobile={isMobile}
            onAddCall={(c) => addCapitalCallMut({ item: c })}
            onUpdateCall={(id, fields) => updCapitalCallMut({ id, fields })}
            onAddReport={(r) => addLpReportMut({ item: r })}
            onUpdateReport={(id, fields) => updLpReportMut({ id, fields })}
            onAddDocument={guard("Add document", (d) => addDocumentMut({ item: d }), "Document saved")}
            onUpdateDocument={guard("Link document", (id, fields) => updDocumentMut({ id, fields }), "Document linked")}
            onAddCommitment={(c) => addCommitmentMut({ item: c })}
            onUpdateCommitment={(id, fields) => updCommitmentMut({ id, fields })}
            onNav={(v) => navTo(v)}
          />
        );
      case "diligence":
        return (
          <DueDiligenceView
            portfolio={portfolio}
            diligence={diligence}
            isEditor={isEditor}
            onAdd={(item) => addDiligenceMut({ item })}
            onUpdate={(id, fields) => updDiligenceMut({ id, fields })}
          />
        );
      case "committee":
        return (
          <InvestmentCommitteeView
            portfolio={portfolio}
            diligence={diligence}
            isEditor={isEditor}
            isSuperAdmin={isSuperAdmin}
            isMobile={isMobile}
          />
        );
      case "automations":
        return isAdmin ? <AutomationsView /> : null;
      default:
        return null;
    }
  };

  // ── Layout measurements ────────────────────────────────────────────────────
  // Home is full-width with its own header; all other views get page padding.
  const isHome  = view === "home" && !selectedIdea;
  const mainPad = isHome ? 0 : (isMobile ? "16px 14px" : "28px 32px");

  // Detect if Convex data exists but nothing is tagged "bank" yet (needs a re-sync)
  const cvxBankCount   = (cvxPortfolio ?? []).filter((p) => p.portfolioTab === "bank").length;
  const cvxActiveCount = (cvxPortfolio ?? []).filter((p) => !p.portfolioTab || p.portfolioTab === "active").length;
  const needsSync      = isAdmin && (cvxPortfolio?.length ?? 0) > 0 && cvxBankCount === 0;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: "flex", minHeight: "100vh", flexDirection: "column" }}>

      {/* ── Styled alert/confirm host (replaces native browser popups) ── */}
      <DialogHost />

      {/* ── Admin PIN modal overlay ── */}
      {showPin && !isAdmin && (
        <div
          style={{
            position: "fixed", inset: 0, zIndex: 9999,
            background: "rgba(0,0,0,0.65)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}
          onClick={() => { setShowPin(false); setPin(""); setPinErr(""); }}
        >
          <div
            style={{
              background: "#1A1A1A", border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 16, padding: "32px 36px", width: 320,
              boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 16, fontWeight: 800, color: "#fff", marginBottom: 6 }}>Admin Access</div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.38)", marginBottom: 22, lineHeight: 1.5 }}>
              Enter your admin PIN to unlock admin features.
            </div>
            <div style={{ marginBottom: 10 }}>
              <PasswordInput
                style={{
                  width: "100%", background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8,
                  padding: "11px 14px", fontSize: 14, color: "#fff",
                  fontFamily: "inherit", outline: "none", boxSizing: "border-box",
                }}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && verifyPin()}
                placeholder="Admin PIN"
                autoFocus
              />
            </div>
            {pinErr && (
              <div style={{ fontSize: 12, color: "#F97316", marginBottom: 10 }}>{pinErr}</div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={verifyPin}
                style={{
                  flex: 1, background: "#F97316", color: "#fff",
                  border: "none", borderRadius: 8, padding: "11px",
                  fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                }}
              >
                Verify
              </button>
              <button
                onClick={() => { setShowPin(false); setPin(""); setPinErr(""); }}
                style={{
                  flex: 1, background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)",
                  border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "11px",
                  fontSize: 13, cursor: "pointer", fontFamily: "inherit",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Session warning banner ── */}
      {sessionWarning && (
        <div
          style={{
            background: "#1D1B18", borderBottom: "1px solid #F97316",
            padding: "9px 18px", display: "flex", alignItems: "center", justifyContent: "space-between",
            gap: 12, fontSize: 13, color: "#fef3c7", zIndex: 201, flexShrink: 0,
          }}
        >
          <span>⏱ Your session will expire in about 5 minutes due to inactivity.</span>
          <button
            onClick={() => { lastActivityRef.current = Date.now(); setSessionWarning(false); }}
            style={{ background: "#F97316", color: "#fff", border: "none", borderRadius: 6, padding: "4px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
          >
            Stay signed in
          </button>
        </div>
      )}

      {/* ── Needs-sync warning banner ── */}
      {needsSync && (
        <div
          style={{
            background: "#1D1B18", borderBottom: "2px solid #F97316",
            padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between",
            gap: 12, fontSize: 13, color: "#fef3c7", zIndex: 200, flexShrink: 0, flexWrap: "wrap",
          }}
        >
          <div>
            <strong>⚠ Portfolio data not synced.</strong>{" "}
            Convex has <strong>{cvxPortfolio?.length}</strong> items ({cvxActiveCount} active, {cvxBankCount} bank).
            The pipeline and bank tabs need to be separated from Google Sheets.
          </div>
          <button
            onClick={fixActivePortfolio}
            disabled={importingSheets}
            style={{ background: "#F97316", color: "#fff", border: "none", borderRadius: 7, padding: "8px 20px", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}
          >
            {importingSheets ? "Fixing…" : "↺ Fix Now"}
          </button>
        </div>
      )}

      {/* ── Modals ── */}
      {showDuplicates && (
        <DuplicateModal duplicates={duplicates} onClose={() => setShowDuplicates(false)} />
      )}
      {editingItem && (
        <EditModal
          idea={editingItem} dark={dark} isMobile={isMobile}
          initiativeOwners={initiativeOwners}
          onSave={handleEditSave}
          onClose={() => setEditingItem(null)}
        />
      )}

      {/* Import message toast */}
      {importMsg && (
        <div
          onClick={() => setImportMsg("")}
          style={{
            position: "fixed", bottom: 24, right: 24, zIndex: 999,
            background: importMsg.startsWith("✓") ? "#1D1B18" : "#1D1B18",
            color:      importMsg.startsWith("✓") ? "#34d399"  : "#f87171",
            border:     `1px solid ${importMsg.startsWith("✓") ? "#F97316" : "#F97316"}`,
            borderRadius: 10, padding: "14px 20px", fontSize: 13, fontWeight: 600,
            maxWidth: 380, boxShadow: "0 4px 20px rgba(0,0,0,0.4)", cursor: "pointer", lineHeight: 1.5,
          }}
        >
          {importMsg}<br />
          <span style={{ fontSize: 11, opacity: 0.7 }}>Click to dismiss</span>
        </div>
      )}

      {/* ── Main content ── */}
      {/* marginLeft tracks the rail via --navW, which SideNav keeps current. */}
      <main style={{
        flex: 1, minHeight: "100vh", overflowX: "hidden",
        marginLeft: isMobile ? 0 : "var(--navW, 236px)",
        transition: "margin-left 0.16s ease",
      }}>
        {/* SideNav — rail plus workspace header, on every view including home */}
        {(
          <SideNav
            currentLabel={selectedIdea ? selectedIdea.name : (VIEW_LABELS[view] || "Command Centre")}
            currentView={view}
            onHome={() => navTo("home")}
            onNav={navTo}
            onSelectIdea={(idea) => {
              navTo("dashboard");
              openIdea(idea);
            }}
            portfolio={portfolio}
            onBack={() => navigate(-1)}
            onForward={() => navigate(1)}
            onToggleTheme={toggle}
            onSignOut={doSignOut}
            dark={dark}
            isAdmin={isAdmin}
            isSuperAdmin={isSuperAdmin}
            isMobile={isMobile}
            onAdminAccess={() => { setShowPin(true); setPinErr(""); setPin(""); }}
            onExitAdmin={() => { setPinUnlocked(false); setShowPin(false); }}
            profile={myProfile}
            onProfile={() => navTo("profile")}
            onSearchPick={(hit) => {
              if (hit.type === "Venture") {
                // Ventures open their profile directly rather than just the list.
                const idea = portfolio.find((p) => p._id === hit.id);
                if (idea) { setSelectedIdea(idea); navTo("dashboard"); return; }
              }
              if (hit.type === "Contact") setFocusContact(hit.id);
              navTo(hit.view);
            }}
          />
        )}
        {/* Padding lives here, not on <main>, so the header stays full-bleed. */}
        <div style={{ padding: mainPad }}>
          {/* key={view} rebuilds the boundary on navigation — React keeps error
              state otherwise, so one crash would follow you into every tab. */}
          <ViewBoundary key={view} label={VIEW_LABELS[view] ?? "This page"}>
            <React.Suspense fallback={<WorkspaceLoading />}>{renderView()}</React.Suspense>
          </ViewBoundary>
        </div>
      </main>

      {showProfileReminder && myProfile && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 3000, background: "rgba(0,0,0,0.56)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 18,
        }}>
          <div role="dialog" aria-modal="true" aria-labelledby="profile-reminder-title" style={{
            width: 430, maxWidth: "100%", padding: 24, borderRadius: 16,
            background: "var(--card)", border: "1px solid var(--cardBorder)",
            boxShadow: "0 24px 70px rgba(0,0,0,0.35)",
          }}>
            <div id="profile-reminder-title" style={{ fontSize: 18, fontWeight: 900, marginBottom: 8 }}>Complete your profile</div>
            <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.55, marginBottom: 16 }}>
              Add your title, department and profile details so your team can identify you across Vanta.
            </div>
            <div style={{ height: 7, borderRadius: 8, background: "var(--inputBg)", overflow: "hidden", marginBottom: 7 }}>
              <div style={{ height: "100%", width: `${myProfile.completion}%`, background: "var(--accent)", transition: "width 0.2s" }} />
            </div>
            <div style={{ fontSize: 11, color: "var(--textMuted)", marginBottom: 18 }}>{myProfile.completion}% complete</div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button onClick={() => setShowProfileReminder(false)} style={{ ...btn(false), padding: "8px 13px" }}>Later</button>
              <button onClick={() => { setShowProfileReminder(false); navTo("profile"); }} style={{ ...btn(true), padding: "8px 13px" }}>Update profile</button>
            </div>
          </div>
        </div>
      )}

      {/* Nothing may fail silently: every guarded action reports here */}
      <ToastHost />

      {/* Assistant — reachable from every view without leaving it */}
      <React.Suspense fallback={null}>
        <AiDock isMobile={isMobile} onNav={navTo} />
      </React.Suspense>
    </div>
  );
}
