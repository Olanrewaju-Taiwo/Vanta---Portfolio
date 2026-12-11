/**
 * lpReportsLib.ts — pure building blocks for per-LP reports and company
 * newsletters (R-04, R-05).
 *
 * An LP profile says which companies an investor follows, which sections they
 * get and who receives it. A draft is built from validated figures only; the
 * figures themselves are never editable in the draft (they are data, not
 * copy), while the prose around them is. The email is rendered through the
 * shared Vanta shell (emailTemplate.ts) so preview and delivery use exactly
 * the same code path.
 */
import { escapeHtml, renderEmail, renderText, type EmailContent, type Section } from "./emailTemplate";
import { formatMetricValue, periodLabel, type MetricRow, type VentureRow, type DocumentSummary } from "./reportPacksLib";

export const LP_SECTIONS = ["quantitative", "qualitative", "highlights"] as const;
export type LpSection = (typeof LP_SECTIONS)[number];
export const LP_SECTION_LABELS: Record<LpSection, string> = {
  quantitative: "Quantitative tables",
  qualitative: "Qualitative commentary",
  highlights: "Highlights",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type LpProfileInput = {
  ventureIds?: string[];
  sections?: string[];
  recipients?: string[] | string;
  sendDay?: number | null;
};

export type NormalizedProfile = {
  ventureIds: string[];
  sections: LpSection[];
  recipients: string[];
  sendDay?: number;
  invalidEmails: string[];
};

/** Split, trim, lowercase and de-duplicate an address list; report what was rejected. */
export function parseRecipients(raw: string[] | string | undefined): { valid: string[]; invalid: string[] } {
  const list = Array.isArray(raw) ? raw : String(raw ?? "").split(/[\s,;]+/);
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const r of list) {
    const e = String(r ?? "").trim().toLowerCase();
    if (!e) continue;
    if (!EMAIL_RE.test(e)) { invalid.push(e); continue; }
    if (!valid.includes(e)) valid.push(e);
  }
  return { valid, invalid };
}

export function normalizeProfile(input: LpProfileInput): NormalizedProfile {
  const ventureIds = [...new Set((input.ventureIds ?? []).map(String).filter(Boolean))];
  const sections = LP_SECTIONS.filter((s) => (input.sections ?? []).includes(s));
  const { valid, invalid } = parseRecipients(input.recipients);
  const day = Number(input.sendDay);
  // 1–28 so every month has the day; "the 31st" silently skipping February is a missed report.
  const sendDay = Number.isInteger(day) && day >= 1 && day <= 28 ? day : undefined;
  return { ventureIds, sections, recipients: valid, ...(sendDay ? { sendDay } : {}), invalidEmails: invalid };
}

export type DraftItem = { venture?: string; text?: string; rows?: string[][] };
export type DraftSection = { key: LpSection; label: string; items: DraftItem[] };
export type LpDraftContent = { subject: string; intro: string; sections: DraftSection[] };

function latestSummaryFor(ventureId: string, documents: DocumentSummary[]): string | undefined {
  return documents.find((d) => String(d.ventureId) === String(ventureId) && d.summary?.trim())?.summary?.trim();
}

/**
 * Build the content of one LP's report for a period. Only the companies and
 * sections on the profile appear; only validated figures for that period are
 * used. `documents` should be newest first.
 */
export function buildLpReport(input: {
  investorName: string;
  period: string;
  profile: Pick<NormalizedProfile, "ventureIds" | "sections">;
  ventures: VentureRow[];
  metricRows: MetricRow[];
  documents: DocumentSummary[];
  highlightsFor?: (ventureId: string) => string[];
}): LpDraftContent {
  const { investorName, period, profile } = input;
  const byId = new Map(input.ventures.map((v) => [String(v._id), v]));
  const selected = profile.ventureIds.map((id) => byId.get(String(id))).filter((v): v is VentureRow => !!v);
  const validated = input.metricRows.filter((r) => r.period === period && r.status === "validated" && typeof r.value === "number");

  const sections: DraftSection[] = [];
  for (const key of LP_SECTIONS) {
    if (!profile.sections.includes(key)) continue;
    if (key === "quantitative") {
      sections.push({
        key, label: "Portfolio figures",
        items: selected.map((v) => ({
          venture: v.name,
          rows: validated
            .filter((r) => String(r.ventureId) === String(v._id))
            .sort((a, b) => a.metric.localeCompare(b.metric))
            .map((r) => [r.metric, formatMetricValue(r.value, r.unit)]),
        })).filter((i) => i.rows.length),
      });
    } else if (key === "qualitative") {
      sections.push({
        key, label: "Commentary",
        items: selected.map((v) => {
          const parts = [
            latestSummaryFor(String(v._id), input.documents),
            v.ragDriver ? `Status driver: ${v.ragDriver}.` : "",
            v.nextStep ? `Next step: ${v.nextStep}.` : "",
          ].filter(Boolean);
          return { venture: v.name, text: parts.join(" ") };
        }).filter((i) => i.text),
      });
    } else {
      const items: DraftItem[] = [];
      for (const v of selected) {
        const hs = input.highlightsFor?.(String(v._id)) ?? (v.milestones ? [v.milestones] : []);
        for (const h of hs) if (h?.trim()) items.push({ venture: v.name, text: h.trim() });
      }
      sections.push({ key, label: "Highlights", items });
    }
  }

  return {
    subject: `Trium portfolio update — ${periodLabel(period)}`,
    intro: `Please find below the ${periodLabel(period)} update on the portfolio companies you follow${investorName ? `, prepared for ${investorName}` : ""}.`,
    sections,
  };
}

/** Email-safe data table (SVG and CSS grids do not survive Outlook). */
export function tableHtml(rows: string[][], header?: string[]): string {
  const th = header
    ? `<tr>${header.map((h, i) => `<th align="${i ? "right" : "left"}" style="padding:6px 10px;border-bottom:2px solid #FF6A13;font-size:12px;">${escapeHtml(h)}</th>`).join("")}</tr>`
    : "";
  const body = rows.map((r) =>
    `<tr>${r.map((c, i) => `<td align="${i ? "right" : "left"}" style="padding:6px 10px;border-bottom:1px solid #eeece4;font-size:13px;">${escapeHtml(c)}</td>`).join("")}</tr>`).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:6px;">${th}${body}</table>`;
}

export type Recipient = { email: string; name?: string };

function greeting(r: Recipient): string {
  const first = (r.name ?? "").trim().split(/\s+/)[0];
  return first ? `Dear ${escapeHtml(first)},` : "Dear partner,";
}

const CONFIDENTIAL = "This report contains confidential information intended only for its named recipient. Please do not forward it.";

/** The shared EmailContent for one recipient. Every editable string is escaped here. */
export function lpEmailContent(draft: LpDraftContent, recipient: Recipient, introOverride?: string): EmailContent {
  const sections: Section[] = [];
  for (const s of draft.sections) {
    if (s.key === "quantitative") {
      for (const item of s.items) {
        if (!item.rows?.length) continue;
        sections.push({ label: escapeHtml(item.venture ?? s.label), paragraphs: [tableHtml(item.rows, ["Metric", "Value"])] });
      }
    } else if (s.key === "qualitative") {
      const paras = s.items.filter((i) => i.text?.trim()).map((i) =>
        `${i.venture ? `<strong>${escapeHtml(i.venture)}.</strong> ` : ""}${escapeHtml(i.text!.trim())}`);
      if (paras.length) sections.push({ label: s.label, paragraphs: paras });
    } else {
      const bullets = s.items.filter((i) => i.text?.trim()).map((i) =>
        `${i.venture ? `<strong>${escapeHtml(i.venture)}:</strong> ` : ""}${escapeHtml(i.text!.trim())}`);
      if (bullets.length) sections.push({ label: s.label, bullets });
    }
  }
  const intro = (introOverride ?? draft.intro ?? "").trim();
  return {
    preheader: draft.subject,
    title: draft.subject,
    heading: escapeHtml(draft.subject),
    lead: [greeting(recipient), ...(intro ? [escapeHtml(intro)] : [])],
    sections,
    footnotes: [CONFIDENTIAL],
  };
}

export function renderLpEmail(draft: LpDraftContent, recipient: Recipient, introOverride?: string) {
  const content = lpEmailContent(draft, recipient, introOverride);
  return { subject: draft.subject, html: renderEmail(content), text: renderText(content) };
}

// ── Newsletter ───────────────────────────────────────────────────────────────

/** One rich-text section of a newsletter: a heading plus HTML body authored in
 *  the TipTap editor. */
export type NewsletterSection = { id: string; title?: string; html: string };

export type NewsletterContent = {
  ventureName: string;
  headline: string;
  // Rich-text sections are the primary model. story/metrics/highlights remain
  // for newsletters drafted before the builder, so old drafts still render.
  sections?: NewsletterSection[];
  story?: string;
  metrics?: { label: string; display: string }[];
  highlights?: string[];
  /** How the draft was first created, so the AI chat can keep its context. */
  aiContext?: { prompt?: string; sourceText?: string; reportType?: string };
  /** The running AI conversation used to build and refine the draft. */
  chat?: { role: "user" | "assistant"; text: string; at: number }[];
  /** The visual template id the preview and export lay the sections out with. */
  template?: string;
};

/**
 * Conservative allowlist sanitiser for the rich-text (TipTap) HTML that goes
 * into an email and the on-screen preview. Authors are trusted internal users;
 * this strips scripts, event handlers and javascript: URLs as defence in depth.
 */
export function sanitizeHtml(html: string): string {
  let s = String(html || "");
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)\b[^>]*\/?>/gi, "");
  s = s.replace(/\son\w+\s*=\s*"[^"]*"/gi, "");
  s = s.replace(/\son\w+\s*=\s*'[^']*'/gi, "");
  s = s.replace(/\son\w+\s*=\s*[^\s>]+/gi, "");
  s = s.replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  return s;
}

/** One page per company, filled from that company's validated figures and latest extraction. */
export function buildNewsletter(input: {
  venture: VentureRow;
  period: string;
  metricRows: MetricRow[];
  latestSummary?: string;
  highlights?: string[];
}): NewsletterContent {
  const { venture, period } = input;
  const metrics = input.metricRows
    .filter((r) => String(r.ventureId) === String(venture._id) && r.period === period && r.status === "validated" && typeof r.value === "number")
    .sort((a, b) => a.metric.localeCompare(b.metric))
    .map((r) => ({ label: r.metric, display: formatMetricValue(r.value, r.unit) }));
  const highlights = (input.highlights ?? (venture.milestones ? [venture.milestones] : [])).map((h) => h.trim()).filter(Boolean).slice(0, 5);
  return {
    ventureName: venture.name,
    headline: `${venture.name} — ${periodLabel(period)}`,
    story: (input.latestSummary ?? venture.description ?? "").trim(),
    metrics,
    highlights,
  };
}

export function newsletterEmailContent(n: NewsletterContent, recipient: Recipient): EmailContent {
  const sections: Section[] = [];
  if (n.sections?.length) {
    // Rich-text sections: the sanitised HTML body is passed straight through
    // (renderEmail inserts paragraph strings as raw HTML).
    for (const s of n.sections) {
      const html = sanitizeHtml(s.html || "").trim();
      const title = (s.title || "").trim();
      if (!html && !title) continue;
      sections.push({ label: title, paragraphs: html ? [html] : [] });
    }
  } else {
    if (n.metrics?.length) sections.push({ label: "The numbers", paragraphs: [tableHtml(n.metrics.map((m) => [m.label, m.display]), ["Metric", "Value"])] });
    if (n.story?.trim()) sections.push({ label: "The story", paragraphs: n.story.split(/\n{2,}/).map((p) => escapeHtml(p.trim())).filter(Boolean) });
    if (n.highlights?.length) sections.push({ label: "Highlights", bullets: n.highlights.map((h) => escapeHtml(h)) });
  }
  return {
    preheader: n.headline,
    title: n.headline,
    heading: escapeHtml(n.headline),
    lead: [greeting(recipient)],
    sections,
    footnotes: [CONFIDENTIAL],
  };
}

export function renderNewsletterEmail(n: NewsletterContent, recipient: Recipient) {
  const content = newsletterEmailContent(n, recipient);
  return { subject: n.headline, html: renderEmail(content), text: renderText(content) };
}
