/**
 * emailTemplate.ts — the shared Vanta email shell.
 *
 * Every email the platform sends uses this: the invite, announcements,
 * reminders, calendar invitations. Only the content differs. The alternative is
 * each new email being hand-built, which is how a product ends up with five
 * slightly different letterheads and one of them broken in Outlook.
 *
 * Construction notes, all of them load-bearing:
 *
 *   - Tables, not divs. Outlook renders HTML through Word, which does not do
 *     flexbox, grid, or float reliably.
 *   - Backgrounds set with bgcolor AND inline style. Word honours the
 *     attribute; everything else honours the style.
 *   - Inline styles carry the desktop rendering, so the <style> block only ever
 *     overrides for small screens. Several clients strip <style> entirely.
 *   - Body copy is justified, per house style, with a hyphenation hint so the
 *     word spacing does not tear open on narrow screens.
 *   - Black on white. If a client strips backgrounds the message still reads.
 */

const ACCENT   = "#F97316";
const INK      = "#141414";
const BODY     = "#4a4842";
const MUTED    = "#6b6862";
const DIM      = "#8a877f";
const PAGE_BG  = "#f4f4f0";
const PANEL_BG = "#faf9f5";
const HAIRLINE = "#eeece4";
const BORDER   = "#e8e6df";
// Lato is the app's brand font, with the same web-safe fallback chain email
// always needs: Outlook's desktop renderer (Word) ignores @font-face and
// <link> in <head> entirely and falls back straight to Arial, so the chain
// is what actually keeps the email legible there rather than a nice-to-have.
const FONT     = "'Lato', Arial, Helvetica, sans-serif";
const FONT_LINK = `<link href="https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&display=swap" rel="stylesheet" type="text/css">`;

/** Justified body copy. Used for every prose paragraph in every email. */
const PROSE = `margin:0;color:${BODY};font-size:15.5px;line-height:1.85;text-align:justify;text-justify:inter-word;-webkit-hyphens:auto;hyphens:auto;`;

export function escapeHtml(value: string) {
  return String(value).replace(/[&<>'"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]!));
}

/** A numbered list on a cream panel, e.g. "Getting started". */
export type Panel = { label: string; items: string[] };

/** A labelled block of prose on a cream panel, e.g. "What works today". */
export type Section = { label?: string; heading?: string; paragraphs?: string[]; bullets?: string[] };

/** A large, letter-spaced code on its own panel — OTPs and verification codes. */
export type CodeBlock = { value: string; caption?: string };

export type EmailContent = {
  /** Inbox preview line. Never shown in the body. */
  preheader: string;
  /** <title>, and the basis of the subject if none is given separately. */
  title: string;
  heading: string;
  /** Opening paragraphs, before any panel. */
  lead: string[];
  code?: CodeBlock;
  /**
   * Free-form HTML from the in-app rich text composer (broadcast.ts). The
   * editor writes inline styles directly onto spans and paragraphs — font
   * size, alignment, bold, colour — so this is dropped in with only the
   * shell's default font/colour/line-height as a base for the cascade to
   * override. Sanitised with sanitizeEditorHtml before it ever reaches here.
   */
  bodyHtml?: string;
  panel?: Panel;
  sections?: Section[];
  cta?: { label: string; url: string };
  /** Small print under the divider. */
  footnotes?: string[];
};

/**
 * Strip anything from admin-composed HTML that could execute or navigate
 * somewhere unexpected once it lands in an email client, while leaving the
 * inline styles the rich text toolbar writes (font-size, text-align, bold,
 * colour) untouched — those are the entire point of the composer.
 *
 * This isn't a defence against a hostile caller — only a super admin can
 * reach it, and Convex validates that server-side before this ever runs.
 * It's a safety net for the ordinary way this gets dangerous: someone pastes
 * in content copied from a webpage that happens to carry a <script> or a
 * tracking <iframe> along with the text they wanted.
 */
export function sanitizeEditorHtml(html: string): string {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<(iframe|object|embed|link|meta|form|base)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(iframe|object|embed|link|meta|form|base)\b[^>]*\/?>/gi, "")
    // Event handler attributes: onclick="...", onerror='...', etc.
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son\w+\s*=\s*'[^']*'/gi, "")
    // javascript: / data: URLs in href/src.
    .replace(/\s(href|src)\s*=\s*"(javascript|data):[^"]*"/gi, "")
    .replace(/\s(href|src)\s*=\s*'(javascript|data):[^']*'/gi, "");
}

function paragraphs(list: string[], pad = "20px 48px 0") {
  return list
    .map(
      (p) => `<tr><td class="pad" style="padding:${pad};font-family:${FONT};">
  <p class="lead" style="${PROSE}">${p}</p>
</td></tr>`,
    )
    .join("\n");
}

function renderPanel(panel: Panel) {
  const rows = panel.items
    .map(
      (item, i) => `${i > 0 ? `<tr><td colspan="2" height="16" style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>` : ""}
<tr>
  <td width="26" valign="top" style="font-family:${FONT};color:${ACCENT};font-size:15px;font-weight:bold;line-height:1.75;">${i + 1}</td>
  <td valign="top" style="font-family:${FONT};color:#33312c;font-size:14.5px;line-height:1.75;text-align:justify;text-justify:inter-word;">${item}</td>
</tr>`,
    )
    .join("\n");

  return `<tr>
  <td class="pad" style="padding:34px 48px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td class="panel" bgcolor="${PANEL_BG}" style="background-color:${PANEL_BG};border:1px solid ${HAIRLINE};border-radius:12px;padding:30px 32px;font-family:${FONT};">
        <div style="color:${DIM};font-size:10px;font-weight:bold;letter-spacing:1.9px;text-transform:uppercase;">${panel.label}</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">${rows}</table>
      </td>
    </tr></table>
  </td>
</tr>`;
}

/**
 * A verification code, large and letter-spaced on its own panel.
 *
 * Deliberately not routed through `renderPanel` — that layout numbers its
 * items for a step-by-step list, which is the wrong shape for the one thing
 * an OTP email exists to hand over. This gets its own, simpler block so the
 * code is the first thing the eye lands on.
 */
function renderCode(c: CodeBlock) {
  return `<tr>
  <td class="pad" style="padding:30px 48px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td align="center" bgcolor="${PANEL_BG}" style="background-color:${PANEL_BG};border:1px solid ${HAIRLINE};border-radius:12px;padding:28px 20px;">
        <div style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:bold;letter-spacing:11px;color:${INK};">${escapeHtml(c.value)}</div>
        ${c.caption ? `<div style="margin-top:12px;font-family:${FONT};font-size:12px;color:${DIM};">${escapeHtml(c.caption)}</div>` : ""}
      </td>
    </tr></table>
  </td>
</tr>`;
}

function renderSection(s: Section) {
  const label = s.label
    ? `<tr><td class="pad" style="padding:34px 48px 0;font-family:${FONT};">
         <div style="color:${DIM};font-size:10px;font-weight:bold;letter-spacing:1.9px;text-transform:uppercase;">${s.label}</div>
       </td></tr>`
    : "";
  const heading = s.heading
    ? `<tr><td class="pad" style="padding:14px 48px 0;font-family:${FONT};">
         <div style="color:${INK};font-size:17px;font-weight:bold;letter-spacing:-0.2px;line-height:1.4;">${s.heading}</div>
       </td></tr>`
    : "";
  const prose = s.paragraphs?.length ? paragraphs(s.paragraphs, "16px 48px 0") : "";
  const bullets = s.bullets?.length
    ? `<tr><td class="pad" style="padding:16px 48px 0;font-family:${FONT};">
         <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
           ${s.bullets
             .map(
               (b, i) => `${i > 0 ? `<tr><td colspan="2" height="13" style="height:13px;line-height:13px;font-size:0;">&nbsp;</td></tr>` : ""}
<tr>
  <td width="18" valign="top" style="font-family:${FONT};color:${ACCENT};font-size:15px;line-height:1.8;">&bull;</td>
  <td valign="top" style="font-family:${FONT};color:${BODY};font-size:14.5px;line-height:1.8;text-align:justify;text-justify:inter-word;">${b}</td>
</tr>`,
             )
             .join("\n")}
         </table>
       </td></tr>`
    : "";
  return label + heading + prose + bullets;
}

/** Render the full HTML document for an email. */
export function renderEmail(c: EmailContent) {
  const year = new Date().getFullYear();

  const cta = c.cta
    ? `<tr>
  <td class="pad" style="padding:36px 48px 0;">
    <table role="presentation" class="cta" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
      <td bgcolor="${ACCENT}" align="center" style="background-color:${ACCENT};border-radius:11px;">
        <a href="${c.cta.url}" style="display:inline-block;padding:17px 34px;color:#ffffff;font-family:${FONT};font-size:15.5px;font-weight:bold;letter-spacing:0.2px;text-decoration:none;">${c.cta.label}&nbsp;&nbsp;&rarr;</a>
      </td>
    </tr></table>
  </td>
</tr>
<tr>
  <td class="pad" style="padding:22px 48px 0;font-family:${FONT};">
    <p style="margin:0;color:${DIM};font-size:12.5px;line-height:1.8;">
      If the button does not work, copy this link into your browser:<br>
      <a href="${c.cta.url}" style="color:#c2560a;word-break:break-all;font-size:12px;">${c.cta.url}</a>
    </p>
  </td>
</tr>`
    : "";

  const footnotes = c.footnotes?.length
    ? `<tr><td class="pad" style="padding:32px 48px 0;"><div style="border-top:1px solid ${HAIRLINE};font-size:0;line-height:0;">&nbsp;</div></td></tr>` +
      c.footnotes
        .map(
          (f, i) => `<tr><td class="pad${i === c.footnotes!.length - 1 ? " padBottom" : ""}" style="padding:${i === 0 ? "26px" : "16px"} 48px ${i === c.footnotes!.length - 1 ? "46px" : "0"};font-family:${FONT};">
  <p style="margin:0;color:${MUTED};font-size:12.5px;line-height:1.9;text-align:justify;text-justify:inter-word;">${f}</p>
</td></tr>`,
        )
        .join("\n")
    : `<tr><td class="pad padBottom" style="padding:0 48px 46px;">&nbsp;</td></tr>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${escapeHtml(c.title)}</title>
${FONT_LINK}
<style>
  @import url('https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&display=swap');
  @media only screen and (max-width: 620px) {
    .card      { width: 100% !important; }
    .pad       { padding-left: 26px !important; padding-right: 26px !important; }
    .padTop    { padding-top: 30px !important; }
    .padBottom { padding-bottom: 34px !important; }
    .h1        { font-size: 25px !important; line-height: 1.28 !important; }
    .lead      { font-size: 15px !important; }
    .cta a     { display: block !important; text-align: center !important; }
    .panel     { padding: 24px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:${PAGE_BG};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(c.preheader)}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE_BG}" style="background-color:${PAGE_BG};">
    <tr><td align="center" style="padding:44px 16px;">
      <table role="presentation" class="card" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width:600px;width:100%;">

        <tr><td class="pad" style="padding:0 8px 22px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td bgcolor="${ACCENT}" width="38" height="38" align="center" valign="middle" style="background-color:${ACCENT};border-radius:9px;color:#ffffff;font-family:${FONT};font-size:17px;font-weight:bold;line-height:38px;">V</td>
            <td style="padding-left:13px;font-family:${FONT};color:${INK};font-size:15px;font-weight:bold;letter-spacing:3.4px;line-height:1.35;">
              VANTA<br><span style="font-size:8.5px;letter-spacing:2.2px;color:${DIM};font-weight:normal;">BY TRIUM . VENTURE OS</span>
            </td>
          </tr></table>
        </td></tr>

        <tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid ${BORDER};border-radius:16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

            <tr><td class="pad padTop" style="padding:46px 48px 0;font-family:${FONT};">
              <h1 class="h1" style="margin:0;color:${INK};font-size:29px;font-weight:bold;letter-spacing:-0.5px;line-height:1.24;">${c.heading}</h1>
            </td></tr>

            ${paragraphs(c.lead, "22px 48px 0")}
            ${c.code ? renderCode(c.code) : ""}
            ${c.bodyHtml ? `<tr><td class="pad" style="padding:22px 48px 0;font-family:${FONT};color:${BODY};font-size:15.5px;line-height:1.8;">${c.bodyHtml}</td></tr>` : ""}
            ${c.panel ? renderPanel(c.panel) : ""}
            ${(c.sections ?? []).map(renderSection).join("\n")}
            ${cta}
            ${footnotes}

          </table>
        </td></tr>

        <tr><td align="center" style="padding:26px 16px 0;font-family:${FONT};font-size:10.5px;color:#9a978f;letter-spacing:0.4px;line-height:1.7;">
          &copy; ${year} Trium Limited. Confidential and proprietary.
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Plain-text twin of the same content.
 *
 * Not optional. A message with no text part scores worse with spam filters,
 * and some clients render nothing at all without it.
 */
export function renderText(c: EmailContent) {
  const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&").replace(/&rsquo;/g, "'").replace(/&mdash;/g, "-")
    .replace(/&bull;/g, "-").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    // escapeHtml turns an apostrophe into &#39; and a quote into &quot;, and
    // the plain-text arm was not decoding either — so any email carrying a
    // possessive read "Friday&#39;s" to anyone whose client shows text.
    .replace(/&#0*39;/g, "'").replace(/&apos;/g, "'").replace(/&quot;/g, '"');

  // The editor's own tags carry line structure that plain tag-stripping would
  // collapse into one run-on paragraph, so block boundaries become newlines
  // before the rest of the markup is stripped away.
  const stripBlock = (s: string) => strip(
    String(s || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
      .replace(/<li[^>]*>/gi, "- "),
  ).replace(/\n{3,}/g, "\n\n").trim();

  const out: string[] = [strip(c.heading), ""];
  for (const p of c.lead) out.push(strip(p), "");
  if (c.bodyHtml) out.push(stripBlock(c.bodyHtml), "");
  if (c.code) {
    out.push(c.code.value, "");
    if (c.code.caption) out.push(strip(c.code.caption), "");
  }
  if (c.panel) {
    out.push(c.panel.label.toUpperCase(), "");
    c.panel.items.forEach((it, i) => out.push(`${i + 1}. ${strip(it)}`));
    out.push("");
  }
  for (const s of c.sections ?? []) {
    if (s.label) out.push(s.label.toUpperCase(), "");
    if (s.heading) out.push(strip(s.heading), "");
    for (const p of s.paragraphs ?? []) out.push(strip(p), "");
    for (const b of s.bullets ?? []) out.push(`- ${strip(b)}`);
    if (s.bullets?.length) out.push("");
  }
  if (c.cta) out.push(`${strip(c.cta.label)}: ${c.cta.url}`, "");
  for (const f of c.footnotes ?? []) out.push(strip(f), "");
  out.push(`(c) ${new Date().getFullYear()} Trium Limited. Confidential and proprietary.`);
  return out.join("\n");
}
