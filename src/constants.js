/**
 * constants.js
 *
 * Pure data and configuration constants for the Vanta portfolio intelligence
 * platform. No imports from this project — safe to import anywhere without
 * creating circular dependencies.
 *
 * Exports:
 *   STAGES            — ordered array of portfolio stage names
 *   STAGE_META        — display metadata (colours, short labels) per stage
 *   RAG_META          — colour tokens for Green / Amber / Red RAG statuses
 *   PIPELINE_PHASE_META — colour tokens for the idea-bank pipeline phases
 *   CRM_CATEGORIES    — weighted CRM evaluation framework (inactive reference)
 *   VANTA_ONLY_FIELDS — fields that live only in Vanta, not in Google Sheets
 *   ADMIN_PIN         — plaintext admin PIN (client-side gate only)
 *   TRIASSESS_URL     — env-var URL for the TriumAssess external app
 *   BANK_PHASES       — Set of phase strings that classify an item as "bank"
 *   JUNK_NAMES        — Set of spreadsheet artefact names to discard on import
 */

// ── STAGE LIST ─────────────────────────────────────────────────────────────────

/**
 * Canonical ordered list of portfolio stages.
 * Order matters: used for promote / demote logic and stage-bar rendering.
 */
export const STAGES = [
  "Idea",
  "Pretotype",
  "MVP",
  "Venture/Platform (Built)",
  "Venture/Platform (Invested)",
];

export const PHASES_BY_STAGE = {
  "Idea": ["Sourcing", "Triage"],
  "Pretotype": ["Predevelopment", "In development", "Sunsetted"],
  "MVP": ["Predevelopment", "In development", "Live", "Sunsetted"],
  "Venture/Platform (Built)": ["In development", "Live", "Sunsetted"],
  "Venture/Platform (Invested)": ["In development", "Live", "Sunsetted"],
};

// ── STAGE METADATA ─────────────────────────────────────────────────────────────

/**
 * Display metadata for each stage and the "Sunsetted" virtual stage.
 * Each entry provides:
 *   short      — abbreviated label used in tight spaces
 *   color      — primary brand colour for the stage
 *   lightBg    — background colour in light-mode badges
 *   lightText  — text colour in light-mode badges
 *   darkBg     — background colour in dark-mode badges
 *   darkText   — text colour in dark-mode badges
 */
export const STAGE_META = {
  "Idea": {
    short: "Idea",
    color: "#7F77DD",
    lightBg: "#EEEDFE", lightText: "#3C3489",
    darkBg: "#1e0a3c",  darkText: "#c4b5fd",
  },
  "Pretotype": {
    short: "Pretotype",
    color: "#BA7517",
    lightBg: "#FAEEDA", lightText: "#633806",
    darkBg: "#1c1509",  darkText: "#fbbf24",
  },
  "MVP": {
    short: "MVP",
    color: "#1D9E75",
    lightBg: "#E1F5EE", lightText: "#085041",
    darkBg: "#052e16",  darkText: "#34d399",
  },
  "Venture/Platform (Built)": {
    short: "Venture",
    color: "#185FA5",
    lightBg: "#E6F1FB", lightText: "#0C447C",
    darkBg: "#0c1a2e",  darkText: "#38bdf8",
  },
  "Venture/Platform (Invested)": {
    short: "Invested",
    color: "#534AB7",
    lightBg: "#EEEDFE", lightText: "#3C3489",
    darkBg: "#1e0a3c",  darkText: "#a78bfa",
  },
  // Virtual stage — items whose phase is "Sunsetted"
  "Sunsetted": {
    short: "Sunsetted",
    color: "#888780",
    lightBg: "#F1EFE8", lightText: "#5F5E5A",
    darkBg: "#111827",  darkText: "#9ca3af",
  },
};

// ── EVO STAGE-GATE PROCESS ─────────────────────────────────────────────────────

/**
 * The eight-stage EVO (Emerging Venture Opportunity) stage-gate process from
 * Trium's EVO Policy (POL-EVO-001, Sept 2025). Progression to the next stage
 * requires passing that stage's Go/No-Go gate — users cannot skip stages.
 *
 * Each entry:
 *   name     — stage title
 *   objective— what the stage is for
 *   artefact — primary artefact required to pass the gate
 *   timebox  — policy time-box for the stage
 *   tranche  — funding tranche unlocked at this stage
 *   gate     — Go/No-Go criteria that must ALL be confirmed to advance
 *   legacy   — the canonical portfolio `stage` value this maps to (kept in
 *              sync so the Dashboard and Pipeline always agree)
 */
export const EVO_STAGES = [
  {
    name: "Sourcing", objective: "Capture and initial high-level filter of venture ideas",
    artefact: "EVO Opportunity Summary (EOS)", timebox: "1–2 wks", tranche: "₦0–3m",
    gate: [
      "Venture Fit Score ≥ 7/10",
      "Credible Venture Sponsor identified and assigned",
    ],
    legacy: "Idea",
  },
  {
    name: "Triage", objective: "Validate the strategic and core economic thesis",
    artefact: "Opportunity Thesis (5–7 slides)", timebox: "2 wks", tranche: "₦0–3m",
    gate: [
      "Score ≥ 18/28 on Venture Fit Scorecard (no zeros on criteria 1–4)",
      "Plausible preliminary regulatory pathway identified",
    ],
    legacy: "Idea",
  },
  {
    name: "Discovery & Pretotyping", objective: "Gather quantifiable evidence of demand and willingness to pay",
    artefact: "Pretotype Plan & Scorecard · Interview Logs · Results Dashboard", timebox: "4 wks", tranche: "₦3–10m",
    gate: [
      "≥ 2 strong positive signals from pretotype experiments",
      "Updated unit economics remain sane",
    ],
    legacy: "Pretotype",
  },
  {
    name: "Feasibility", objective: "Pressure-test operational, technical and regulatory feasibility",
    artefact: "Feasibility Pack", timebox: "3 wks", tranche: "₦20–80m",
    gate: [
      "No fatal regulatory or technical blockers identified",
      "All high-priority risks have approved mitigation plans",
      "CAC/LTV guardrails deemed achievable",
    ],
    legacy: "Pretotype",
  },
  {
    name: "MVB Build", objective: "Build the Minimum Viable Business — smallest deployable learning unit",
    artefact: "Signed-off MVB Launch Readiness Checklist", timebox: "6 wks", tranche: "₦20–80m",
    gate: [
      "MVB Launch Readiness Checklist status is Green",
      "Signed pilot agreement with at least one anchor partner",
    ],
    legacy: "MVP",
  },
  {
    name: "MVB Live / Pilot", objective: "Validate the business model with real customers in a controlled live environment",
    artefact: "Live Traction Dashboard (GMV, Active Users, CAC, Retention, NPS)", timebox: "6 wks", tranche: "₦30–120m",
    gate: [
      "Hit ≥ 3 of 4 targets: GMV ≥ target",
      "Take-rate within ±10% of plan",
      "CAC payback ≤ 12 months",
      "NPS ≥ 30",
    ],
    legacy: "MVP",
  },
  {
    name: "PMF & Scale Plan", objective: "Confirm Product-Market Fit and formulate an evidence-based scale plan",
    artefact: "Scale Investment Memo (validated by pilot traction)", timebox: "12 wks", tranche: "Bespoke",
    gate: [
      "Strong, stable retention curves exceeding sector benchmarks",
      "Positive unit economics at pilot scale",
      "Credible and funded 18-month scale plan approved",
    ],
    legacy: "Venture/Platform (Built)",
  },
  {
    name: "Scale / Spin-Out", objective: "Execute the scale plan or strategic exit",
    artefact: "Board Resolution & Final Investment Committee Memo", timebox: "Ongoing", tranche: "Bespoke",
    gate: [
      "Scale within Trium with dedicated capital, spin-in to a Group P&L,",
      "form a JV / co-venture, or execute a value-preserving wind-down with IP reuse",
    ],
    legacy: "Venture/Platform (Invested)",
  },
];

/**
 * Maps a legacy portfolio `stage` value to a default EVO stage index for
 * items that don't yet carry an explicit `evoStage`.
 */
export const EVO_FROM_LEGACY = {
  "Idea": 1,
  "Pretotype": 2,
  "MVP": 4,
  "Venture/Platform (Built)": 6,
  "Venture/Platform (Invested)": 7,
};

/**
 * Formal kill rules from the EVO Policy — surfaced in the Pipeline UI.
 */
export const EVO_KILL_RULES = [
  "Two-Consecutive-Gate Miss → automatic wind-down trigger",
  "KPI variance > 25% from plan on 2+ core KPIs for a gate period (without an approved corrective plan) → automatic wind-down trigger",
];

// ── DUE DILIGENCE DOMAINS ──────────────────────────────────────────────────────

/**
 * The seven due-diligence domains with their default checklists. Initialising
 * diligence for a venture creates one record per domain; the overall
 * diligence score is the average of per-domain scores (0–5 → %).
 * Checklists derive from the EVO Policy appendices (Regulatory First-Look,
 * MVB Launch Readiness) and the Venture OS module spec.
 */
export const DD_DOMAINS = [
  { name: "Legal", checklist: [
    "Corporate structure & cap table reviewed",
    "Material contracts & MoUs reviewed",
    "IP ownership & assignments verified",
    "Licensing pathway & permissions mapped",
    "Litigation & disputes checked",
  ]},
  { name: "Financial", checklist: [
    "Historical financials reviewed",
    "Unit economics validated (LTV / CAC / contribution margin)",
    "18-month financial model stress-tested",
    "Burn rate & runway verified",
    "Tax & audit compliance checked",
  ]},
  { name: "Commercial", checklist: [
    "Market size (TAM/SAM/SOM) validated",
    "20–30 customer interviews completed",
    "Competitive landscape mapped",
    "Pricing & willingness-to-pay evidence gathered",
    "Anchor partner / pilot agreements assessed",
  ]},
  { name: "Technical", checklist: [
    "Architecture review (cloud-native, API-first)",
    "Security baseline & penetration test reviewed",
    "Scalability & feature-flag readiness confirmed",
    "Technical debt assessed",
    "Data schema & PII handling reviewed",
  ]},
  { name: "ESG", checklist: [
    "Environmental impact screened",
    "Social impact & consumer fairness reviewed",
    "Governance structure assessed",
    "Impact & ESG alignment scored",
    "Vulnerable customer policy reviewed",
  ]},
  { name: "Operational", checklist: [
    "SOPs & SLAs defined",
    "Key-person dependencies mapped",
    "BCP / DR plan tested",
    "Third-party vendor risk reviewed",
    "Operating cost model validated",
  ]},
  { name: "Product & Technology", checklist: [
    "Critical user journeys defined",
    "Product roadmap reviewed",
    "Analytics & traction dashboard ready",
    "KYC/KYB & AML/CFT flows configured",
    "DPIA signed off",
  ]},
];

export const DD_RISK_RATINGS = ["Low", "Medium", "High", "Critical"];
export const DD_STATUSES     = ["Not Started", "In Progress", "Complete"];

// ── RAG METADATA ───────────────────────────────────────────────────────────────

/**
 * Colour tokens for the Red / Amber / Green RAG risk status system.
 * dot       — the status-indicator dot colour
 * lightBg / lightText — badge colours in light mode
 * darkBg  / darkText  — badge colours in dark mode
 */
export const RAG_META = {
  Green: { dot: "#1D9E75", lightBg: "#E1F5EE", lightText: "#085041", darkBg: "#052e16", darkText: "#34d399" },
  Amber: { dot: "#BA7517", lightBg: "#FAEEDA", lightText: "#633806", darkBg: "#1c1509", darkText: "#fbbf24" },
  Red:   { dot: "#E24B4A", lightBg: "#FCEBEB", lightText: "#791F1F", darkBg: "#1c0a0a", darkText: "#f87171" },
};

// ── PIPELINE PHASE METADATA ────────────────────────────────────────────────────

/**
 * Colour tokens for the four canonical idea-bank pipeline phases.
 * Used in the Dashboard's Idea Bank summary strip and in BankView.
 */
export const PIPELINE_PHASE_META = {
  "Awaiting Review": { color: "#BA7517", bg: "rgba(186,117,23,0.12)",  text: "#BA7517" },
  "Passed":          { color: "#1D9E75", bg: "rgba(29,158,117,0.12)",  text: "#1D9E75" },
  "Declined":        { color: "#E24B4A", bg: "rgba(226,75,74,0.12)",   text: "#E24B4A" },
  "Reserved":        { color: "#7F77DD", bg: "rgba(127,119,221,0.12)", text: "#7F77DD" },
};

// ── CRM EVALUATION FRAMEWORK ───────────────────────────────────────────────────

/**
 * Weighted CRM evaluation framework used by the CRMView component.
 * 27 criteria across 10 categories totalling 100 weight points.
 * This data is display-only; scoring happens in the external Trium CRM Assessor.
 */
export const CRM_CATEGORIES = [
  { name: "Venture Pipeline", weight: 25, criteria: [
    { name: "Idea Pipeline Management",      weight: 7, desc: "Ability to capture, prioritise, stage, and track venture ideas from concept to incubation." },
    { name: "Idea Validation Workflow",      weight: 7, desc: "Support for hypothesis tracking, market validation, customer discovery, and go/no-go gates." },
    { name: "Stage-Gate / Funnel Visibility", weight: 6, desc: "Define venture stages with movement rules and dashboards." },
    { name: "Deal / Opportunity Management", weight: 5, desc: "Track partnerships, venture opportunities, inbound proposals, and strategic deals." },
  ]},
  { name: "Investment & Strategy", weight: 20, criteria: [
    { name: "Investment Tracking",         weight: 6, desc: "Track internal investments, funding rounds, tranche releases, and capital deployment." },
    { name: "Portfolio Monitoring",        weight: 5, desc: "Track venture KPIs, milestones, risks, and progress across portfolio companies." },
    { name: "Strategic Planning Support",  weight: 5, desc: "Support for OKRs, strategic initiatives, venture objectives, and review cadence." },
    { name: "Scenario / Decision Support", weight: 4, desc: "Scorecards, investment memos, and decision workflows." },
  ]},
  { name: "Investor Relations", weight: 20, criteria: [
    { name: "Investor Database",            weight: 5, desc: "Centralised investor and LP contact management with relationship history." },
    { name: "Investor Engagement Tracking", weight: 5, desc: "Track meetings, touchpoints, fundraising discussions, and follow-ups." },
    { name: "Investor Reporting",           weight: 5, desc: "Periodic updates, reporting packs, and segmented LP communications." },
    { name: "Fundraising Pipeline",         weight: 5, desc: "Visibility into capital raise pipeline, stage, probability, and next actions." },
  ]},
  { name: "Fund Accounting", weight: 4, criteria: [
    { name: "Capital Call & Distribution", weight: 2, desc: "Manage capital calls, LP commitments, distributions, and financial reporting." },
    { name: "Fund Performance Tracking",   weight: 2, desc: "Track fund-level metrics: NAV, IRR, capital calls, distributions." },
  ]},
  { name: "Integration & Data", weight: 9, criteria: [
    { name: "API / Integration Capability", weight: 4, desc: "Ability to integrate with email, calendar, and other internal tools." },
    { name: "Third-Party Ecosystem",        weight: 3, desc: "Available integrations for Outlook, Calendar, BI, and finance tools." },
    { name: "Data Structure Flexibility",   weight: 2, desc: "Customisable to Trium and portfolio company brand and workflows." },
  ]},
  { name: "Usability", weight: 4, criteria: [
    { name: "Ease of Use",           weight: 3, desc: "Simple UI, fast adoption, desktop notifications, minimal admin burden." },
    { name: "Mobile / Remote Access", weight: 1, desc: "Quality of mobile access and remote usability." },
  ]},
  { name: "Security & Compliance", weight: 5, criteria: [
    { name: "Security Controls", weight: 3, desc: "Encryption, roles/permissions, SSO, audit trails, data privacy." },
    { name: "Compliance",         weight: 2, desc: "Support for NDPC and relevant enterprise compliance expectations." },
  ]},
  { name: "Implementation & Support", weight: 6, criteria: [
    { name: "Implementation Effort",       weight: 3, desc: "Ease and speed of deployment, migration, and configuration." },
    { name: "Vendor Support & Training",   weight: 3, desc: "Responsiveness, onboarding, training, help centre, and customer success." },
  ]},
  { name: "Cost", weight: 5, criteria: [
    { name: "Licensing Cost",                        weight: 3, desc: "Subscription cost relative to expected value." },
    { name: "Implementation / Customisation Cost",   weight: 2, desc: "One-time setup, migration, and customisation cost." },
  ]},
  { name: "Vendor Strength", weight: 2, criteria: [
    { name: "Market Reputation",  weight: 1, desc: "Track record, references, and credibility in relevant sectors." },
    { name: "Product Roadmap",    weight: 1, desc: "Evidence of continued innovation and roadmap fit." },
  ]},
];

// ── VANTA-ONLY FIELDS ──────────────────────────────────────────────────────────

/**
 * Fields that are managed inside Vanta and should NOT be clobbered when
 * re-importing from Google Sheets. Used by buildVantaState() to preserve
 * per-initiative overrides between syncs.
 */
export const VANTA_ONLY_FIELDS = [
  "rag",
  "ragDriver",
  "assessmentStatus",
  "assessmentScore",
  "burnRate",
  "revenueMTD",
  "source",
  "daysInStage",
];

// ── ADMIN PIN ──────────────────────────────────────────────────────────────────

/**
 * Admin PIN loaded from the VITE_ADMIN_PIN environment variable.
 * Set this in Vercel → Project Settings → Environment Variables.
 * Never hardcode it here — that would commit the PIN to git history.
 *
 * This is a client-side UI gate only; server-level protection is provided
 * by Convex auth guards and API JWT verification.
 */
export const ADMIN_PIN = import.meta.env.VITE_ADMIN_PIN || "";

// ── TRIUMASSESS URL ────────────────────────────────────────────────────────────

/**
 * URL of the external TriumAssess scoring application.
 * Sourced from the VITE_TRIUMASSESS_URL environment variable; falls back to
 * an empty string so the app still builds without the variable set.
 */
export const TRIASSESS_URL = import.meta.env.VITE_TRIUMASSESS_URL || "";

// ── BANK PHASES ────────────────────────────────────────────────────────────────

/**
 * Set of phase strings (lower-cased) that always classify an initiative as
 * belonging to the Idea Bank rather than the active portfolio.
 * "passed - reserve" from Google Sheets maps to "Reserved" after normalisation.
 */
export const BANK_PHASES = new Set([
  "awaiting review",
  "passed",
  "declined",
  "reserved",
  "passed - reserve",
]);

// ── JUNK NAMES ─────────────────────────────────────────────────────────────────

/**
 * Set of lower-cased spreadsheet artefact names that should be discarded
 * during import. These are header rows, summary rows, or placeholder text
 * that end up in the data when the sheet is parsed.
 */
export const JUNK_NAMES = new Set([
  "total", "sub total", "subtotal", "month closing", "grand total",
  "idea reserved", "idea passed", "idea declined", "idea awaiting review", "idea bank",
  "reserved", "pipeline", "bank", "active",
]);
