/**
 * emailProvider.ts — single outbound email seam for the whole deployment.
 *
 * Two providers are supported and both are optional:
 *   - Resend   → RESEND_API_KEY
 *   - SendGrid → SENDGRID_API_KEY
 *
 * Which one is used is decided by `EMAIL_PROVIDER` ("resend" | "sendgrid").
 * When it is unset we fall back to whichever key is actually present, so an
 * existing Resend-only deployment keeps working untouched.
 *
 * `REPLY_TO` sets the mailbox replies land in. Outbound mail comes from a
 * noreply address, so until REPLY_TO points at a real inbox a reply goes
 * nowhere, and callers should not invite one.
 *
 * Callers (engine.deliver, userInvites.deliver) never talk to a provider
 * directly — they hand a message to `sendEmail` and branch on the result.
 */

export type EmailAttachment = {
  filename: string;
  /** Base64-encoded content. */
  content: string;
  contentType: string;
};

export type EmailMessage = {
  to: string;
  cc?: string;
  subject: string;
  text?: string;
  html?: string;
  /** Where replies should land. Defaults to REPLY_TO when omitted. */
  replyTo?: string;
  /** e.g. a .ics calendar file — used by calendarInvite.ts. */
  attachments?: EmailAttachment[];
};

export type SendResult =
  /** Provider accepted the message. */
  | { ok: true; provider: EmailProvider }
  /** Provider rejected it, or the network call threw. */
  | { ok: false; error: string; provider: EmailProvider }
  /** No usable API key on the deployment — nothing was attempted. */
  | { ok: false; error: string; provider: null };

export type EmailProvider = "resend" | "sendgrid";

/** Sender address, shared by both providers. */
function sender() {
  return process.env.EMAIL_FROM || "Vanta <noreply@vanta.trium.ng>";
}

/**
 * Mailbox replies should go to, from REPLY_TO. There is no default: mail is
 * sent from a noreply address, so with REPLY_TO unset a reply goes nowhere.
 * Callers use this to decide whether it is honest to invite a reply.
 */
export function replyAddress(): string | undefined {
  const raw = process.env.REPLY_TO?.trim();
  return raw ? raw : undefined;
}

/**
 * Split `Name <addr@host>` into its parts. Resend takes the combined string
 * as-is; SendGrid requires the name and address as separate fields.
 */
function parseSender(raw: string): { email: string; name?: string } {
  const match = raw.match(/^\s*(.*?)\s*<\s*([^>]+?)\s*>\s*$/);
  if (match && match[2]) {
    const name = match[1].replace(/^"|"$/g, "").trim();
    return name ? { email: match[2], name } : { email: match[2] };
  }
  return { email: raw.trim() };
}

/**
 * Resolve the provider to use. Explicit `EMAIL_PROVIDER` wins, but only if its
 * key is present; otherwise we auto-detect, preferring Resend for continuity
 * with deployments configured before SendGrid was added.
 */
export function resolveProvider(): EmailProvider | null {
  const hasResend = Boolean(process.env.RESEND_API_KEY);
  const hasSendGrid = Boolean(process.env.SENDGRID_API_KEY);
  const requested = process.env.EMAIL_PROVIDER?.trim().toLowerCase();

  if (requested === "sendgrid" && hasSendGrid) return "sendgrid";
  if (requested === "resend" && hasResend) return "resend";

  if (hasResend) return "resend";
  if (hasSendGrid) return "sendgrid";
  return null;
}

/** Human-readable hint for the "nothing is configured" case. */
export function noProviderMessage(): string {
  return "No email provider configured — set RESEND_API_KEY or SENDGRID_API_KEY on the Convex deployment to enable email delivery.";
}

export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  const provider = resolveProvider();
  if (!provider) return { ok: false, error: noProviderMessage(), provider: null };

  // Per-message replyTo wins; otherwise fall back to the deployment default.
  const resolved: EmailMessage = { ...message, replyTo: message.replyTo ?? replyAddress() };

  try {
    return provider === "sendgrid"
      ? await sendViaSendGrid(resolved)
      : await sendViaResend(resolved);
  } catch (error) {
    return {
      ok: false,
      provider,
      error: error instanceof Error ? error.message : "Email delivery failed.",
    };
  }
}

async function sendViaResend(message: EmailMessage): Promise<SendResult> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: sender(),
      to: [message.to],
      ...(message.cc ? { cc: [message.cc] } : {}),
      ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      subject: message.subject,
      ...(message.text ? { text: message.text } : {}),
      ...(message.html ? { html: message.html } : {}),
      ...(message.attachments?.length
        ? { attachments: message.attachments.map((a) => ({ filename: a.filename, content: a.content })) }
        : {}),
    }),
  });

  if (res.ok) return { ok: true, provider: "resend" };
  return { ok: false, provider: "resend", error: (await res.text()).slice(0, 500) };
}

async function sendViaSendGrid(message: EmailMessage): Promise<SendResult> {
  // SendGrid needs at least one content part and rejects empty values, so
  // derive plain text from the HTML when the caller only supplied HTML.
  const text = message.text?.trim() || (message.html ? htmlToText(message.html) : "");
  const content: Array<{ type: string; value: string }> = [];
  // Order matters to SendGrid: text/plain must precede text/html.
  if (text) content.push({ type: "text/plain", value: text });
  if (message.html) content.push({ type: "text/html", value: message.html });
  if (content.length === 0) content.push({ type: "text/plain", value: message.subject });

  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [
        {
          to: [{ email: message.to }],
          ...(message.cc ? { cc: [{ email: message.cc }] } : {}),
        },
      ],
      from: parseSender(sender()),
      // SendGrid wants reply_to as an object, same shape as `from`.
      ...(message.replyTo ? { reply_to: parseSender(message.replyTo) } : {}),
      subject: message.subject,
      content,
      ...(message.attachments?.length
        ? {
            attachments: message.attachments.map((a) => ({
              content: a.content, filename: a.filename, type: a.contentType, disposition: "attachment",
            })),
          }
        : {}),
    }),
  });

  // A successful send is 202 Accepted with an empty body.
  if (res.ok) return { ok: true, provider: "sendgrid" };
  return { ok: false, provider: "sendgrid", error: describeSendGridError(await res.text()) };
}

/**
 * SendGrid reports failures as {"errors":[{message,field,help}]}. Flatten that
 * to a single line so it reads like the Resend errors already surfaced in the
 * outbox and the Team Access UI.
 */
function describeSendGridError(body: string): string {
  try {
    const parsed = JSON.parse(body);
    const errors = parsed?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      return errors
        .map((e: { message?: string; field?: string }) =>
          e.field ? `${e.field}: ${e.message ?? "invalid"}` : e.message ?? "invalid",
        )
        .join("; ")
        .slice(0, 500);
    }
  } catch {
    // Not JSON — fall through to the raw body.
  }
  return (body || "SendGrid rejected the message.").slice(0, 500);
}

/** Minimal HTML → text reduction, only good enough for a fallback body. */
function htmlToText(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&mdash;/gi, "—")
    .replace(/&rsquo;/gi, "’")
    .replace(/&middot;/gi, "·")
    .replace(/&copy;/gi, "©")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
