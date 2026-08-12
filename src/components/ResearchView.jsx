/**
 * components/ResearchView.jsx
 *
 * External company research: enter a name, Claude searches the open web,
 * and the result comes back as a sourced profile that renders as a one-pager.
 *
 * The design principle throughout is that nothing here is trustworthy on its
 * own. Every fact shows where it came from and how confident the researcher
 * was, a profile lands as a draft until a person marks it reviewed, and the
 * things that could NOT be established get their own section rather than
 * being silently absent. An investment one-pager that looks authoritative
 * while quietly containing an invented revenue figure is worse than no
 * one-pager at all.
 */

import React, { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { authFetch } from "../utils.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";

const CONF = {
  high:   { label: "High",   color: "var(--success)", bg: "var(--successBg)" },
  medium: { label: "Medium", color: "var(--warning)", bg: "var(--warningBg)" },
  low:    { label: "Low",    color: "var(--danger)",  bg: "var(--dangerBg)"  },
};

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

/** A single sourced fact: the value, its confidence, and a link to the source. */
function Fact({ label, field, isNumber }) {
  if (!field || (field.value === undefined || field.value === null || field.value === "")) return null;
  const conf = CONF[field.confidence] ?? CONF.low;
  const shown = isNumber
    ? `${Number(field.value).toLocaleString()}${field.unit ? ` ${field.unit}` : ""}`
    : field.value;

  return (
    <div style={{ padding: "10px 0", borderBottom: "1px solid var(--cardBorder)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <div style={{ ...lbl, marginBottom: 0 }}>{label}</div>
        <span style={{
          fontSize: 9.5, fontWeight: 800, letterSpacing: "0.5px", textTransform: "uppercase",
          padding: "2px 7px", borderRadius: 10, background: conf.bg, color: conf.color,
        }}>
          {conf.label}
        </span>
      </div>
      <div style={{ fontSize: 14, marginTop: 4, lineHeight: 1.6 }}>{shown}</div>
      {field.as_of && (
        <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 2 }}>As of {field.as_of}</div>
      )}
      {field.note && (
        <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3, fontStyle: "italic" }}>{field.note}</div>
      )}
      {field.source_url && (
        <a href={field.source_url} target="_blank" rel="noopener noreferrer"
           style={{ fontSize: 11.5, color: "var(--accent)", marginTop: 3, display: "inline-block" }}>
          {hostOf(field.source_url)} ↗
        </a>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div style={{ ...card, marginBottom: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  );
}

// ── ONE-PAGER ─────────────────────────────────────────────────────────────────

function OnePager({ company, onBack, onReview, onDelete, isSuperAdmin }) {
  const p = company.profile ?? {};
  const reviewed = company.status === "reviewed";

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
        <button style={{ ...btn(false), fontSize: 13 }} onClick={onBack}>← Back to Research</button>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={{ ...btn(false, false, true), fontSize: 13 }} onClick={() => window.print()}>Print / PDF</button>
          <button style={reviewed ? { ...btn(false, false, true), fontSize: 13 } : { ...btn(true), fontSize: 13 }}
                  onClick={() => onReview(!reviewed)}>
            {reviewed ? "Mark as draft" : "Mark reviewed"}
          </button>
          {isSuperAdmin && (
            <button style={{ ...btn(false, true), fontSize: 13 }} onClick={onDelete}>Delete</button>
          )}
        </div>
      </div>

      {/* Status banner — a draft must never be mistaken for a checked document. */}
      <div style={{
        ...card, marginBottom: 16, padding: "12px 16px",
        borderLeft: `3px solid ${reviewed ? "var(--success)" : "var(--warning)"}`,
        background: reviewed ? "var(--successBg)" : "var(--warningBg)",
      }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: reviewed ? "var(--success)" : "var(--warning)" }}>
          {reviewed ? "Reviewed" : "Draft — not yet checked by a person"}
        </div>
        <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 3, lineHeight: 1.6 }}>
          {reviewed
            ? `Checked by ${company.reviewedBy} on ${new Date(company.reviewedAt).toLocaleDateString("en-GB")}. Every figure below still carries its source — verify anything load-bearing before it reaches an LP.`
            : "Assembled automatically from public sources. Check the figures against their sources before sharing this."}
        </div>
      </div>

      {/* Header */}
      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px" }}>{company.name}</div>
        {p.one_liner && (
          <div style={{ fontSize: 15, color: "var(--textMuted)", marginTop: 6, lineHeight: 1.7 }}>{p.one_liner}</div>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          {company.sector && <Chip>{company.sector}</Chip>}
          {company.stage && <Chip>{company.stage}</Chip>}
          {company.headquarters && <Chip>{company.headquarters}</Chip>}
          {company.foundedYear && <Chip>Founded {company.foundedYear}</Chip>}
        </div>
        {company.website && (
          <a href={company.website} target="_blank" rel="noopener noreferrer"
             style={{ fontSize: 13, color: "var(--accent)", marginTop: 10, display: "inline-block" }}>
            {hostOf(company.website)} ↗
          </a>
        )}
      </div>

      {p.found === false && (
        <div style={{ ...card, marginBottom: 14, borderLeft: "3px solid var(--danger)" }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--danger)" }}>Company could not be identified</div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", marginTop: 4, lineHeight: 1.6 }}>
            Public sources did not turn up a clear match. Try the exact legal name or a website URL.
          </div>
        </div>
      )}

      <Section title="Company">
        <Fact label="What they do" field={p.description} />
        <Fact label="Business model" field={p.business_model} />
        <Fact label="Target customer" field={p.target_customer} />
        <Fact label="Sector" field={p.sector} />
        <Fact label="Headquarters" field={p.headquarters} />
        <Fact label="Founded" field={p.founded_year} />
      </Section>

      <Section title="Traction & funding">
        <Fact label="Headcount" field={p.headcount} isNumber />
        <Fact label="Revenue" field={p.revenue} isNumber />
        <Fact label="Total raised" field={p.total_raised} isNumber />
        <Fact label="Latest round" field={p.latest_round} />
        {!p.headcount && !p.revenue && !p.total_raised && !p.latest_round && (
          <div style={{ fontSize: 13, color: "var(--textMuted)" }}>No figures found in public sources.</div>
        )}
      </Section>

      {(p.founders ?? []).length > 0 && (
        <Section title="Founders & team">
          {p.founders.map((f, i) => (
            <div key={i} style={{ padding: "9px 0", borderBottom: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>
                {f.name}{f.role && <span style={{ fontWeight: 500, color: "var(--textMuted)" }}> · {f.role}</span>}
              </div>
              {f.background && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 3, lineHeight: 1.6 }}>{f.background}</div>}
              {f.source_url && <SourceLink url={f.source_url} />}
            </div>
          ))}
        </Section>
      )}

      {(p.investors ?? []).length > 0 && (
        <Section title="Investors">
          {p.investors.map((inv, i) => (
            <div key={i} style={{ padding: "7px 0", borderBottom: "1px solid var(--cardBorder)", fontSize: 13.5 }}>
              {inv.name}{inv.round && <span style={{ color: "var(--textMuted)" }}> · {inv.round}</span>}
              {inv.source_url && <SourceLink url={inv.source_url} />}
            </div>
          ))}
        </Section>
      )}

      {(p.competitors ?? []).length > 0 && (
        <Section title="Competitive landscape">
          {p.competitors.map((c, i) => (
            <div key={i} style={{ padding: "7px 0", borderBottom: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{c.name}</div>
              {c.note && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 2, lineHeight: 1.6 }}>{c.note}</div>}
              {c.source_url && <SourceLink url={c.source_url} />}
            </div>
          ))}
        </Section>
      )}

      {(p.recent_developments ?? []).length > 0 && (
        <Section title="Recent developments">
          {p.recent_developments.map((d, i) => (
            <div key={i} style={{ padding: "9px 0", borderBottom: "1px solid var(--cardBorder)" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                {d.date && <span style={{ fontSize: 11.5, color: "var(--textMuted)", fontWeight: 700 }}>{d.date}</span>}
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>{d.headline}</span>
              </div>
              {d.detail && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 3, lineHeight: 1.6 }}>{d.detail}</div>}
              {d.source_url && <SourceLink url={d.source_url} />}
            </div>
          ))}
        </Section>
      )}

      {(p.risks ?? []).length > 0 && (
        <Section title="Risks & concerns">
          {p.risks.map((r, i) => (
            <div key={i} style={{ padding: "9px 0", borderBottom: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--danger)" }}>{r.risk}</div>
              {r.basis && <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 3, lineHeight: 1.6 }}>{r.basis}</div>}
              {r.source_url && <SourceLink url={r.source_url} />}
            </div>
          ))}
        </Section>
      )}

      {/* Gaps are a first-class section, not an omission. What the research
          could not establish is exactly what a reviewer needs to go and find. */}
      {(p.gaps ?? []).length > 0 && (
        <Section title="Not established from public sources">
          <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 8, lineHeight: 1.6 }}>
            These could not be found. Treat them as open questions for diligence, not as absent facts.
          </div>
          {p.gaps.map((g, i) => (
            <div key={i} style={{ fontSize: 13, padding: "5px 0", display: "flex", gap: 8 }}>
              <span style={{ color: "var(--warning)" }}>•</span><span>{g}</span>
            </div>
          ))}
        </Section>
      )}

      {(p.sources_consulted ?? []).length > 0 && (
        <Section title={`Sources (${p.sources_consulted.length})`}>
          {p.sources_consulted.map((s, i) => (
            <a key={i} href={s} target="_blank" rel="noopener noreferrer"
               style={{ fontSize: 12, color: "var(--accent)", display: "block", padding: "3px 0", wordBreak: "break-all" }}>
              {s}
            </a>
          ))}
        </Section>
      )}

      <div style={{ fontSize: 11.5, color: "var(--textDim)", marginTop: 16, lineHeight: 1.7 }}>
        Researched {company.researchedAt ? new Date(company.researchedAt).toLocaleString("en-GB") : "—"} by {company.researchedBy || "—"}.
        {company.lastRunUsage && ` ${company.lastRunUsage.searches ?? 0} web searches, ${((company.lastRunUsage.inputTokens ?? 0) + (company.lastRunUsage.outputTokens ?? 0)).toLocaleString()} tokens.`}
      </div>
    </div>
  );
}

function Chip({ children }) {
  return (
    <span style={{
      fontSize: 11.5, fontWeight: 700, padding: "3px 11px", borderRadius: 20,
      background: "var(--inputBg)", color: "var(--textMuted)",
    }}>{children}</span>
  );
}

function SourceLink({ url }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
       style={{ fontSize: 11, color: "var(--accent)", marginTop: 2, display: "inline-block" }}>
      {hostOf(url)} ↗
    </a>
  );
}

// ── MAIN VIEW ─────────────────────────────────────────────────────────────────

export default function ResearchView({ isMobile, isEditor = false, isSuperAdmin = false }) {
  const [company,  setCompany]  = useState("");
  const [url,      setUrl]      = useState("");
  const [focus,    setFocus]    = useState("");
  const [running,  setRunning]  = useState(false);
  const [selected, setSelected] = useState(null);
  const [err,      setErr]      = useState("");

  const companies = useQuery(api.research.list, {}) ?? [];
  const detail    = useQuery(api.research.get, selected ? { id: selected } : "skip");

  const saveMut     = useMutation(api.research.save);
  const reviewMut   = useMutation(api.research.setReviewed);
  const removeMut   = useMutation(api.research.remove);

  async function runResearch() {
    if (!company.trim()) { setErr("Enter a company name."); return; }
    setErr("");
    setRunning(true);
    try {
      const res = await authFetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company: company.trim(), url: url.trim() || undefined, focus: focus.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Research failed.");

      const { id } = await saveMut({ profile: data.profile, usage: data.usage });
      toastSuccess("Research complete", `${data.profile.company_name} · ${data.usage?.searches ?? 0} searches`);
      setCompany(""); setUrl(""); setFocus("");
      setSelected(id);
    } catch (e) {
      const msg = friendlyError(e);
      setErr(msg);
      toastError("Research failed", msg);
    }
    setRunning(false);
  }

  if (selected && detail) {
    return (
      <OnePager
        company={detail}
        isSuperAdmin={isSuperAdmin}
        onBack={() => setSelected(null)}
        onReview={async (reviewed) => {
          try {
            await reviewMut({ id: detail._id, reviewed });
            toastSuccess(reviewed ? "Marked reviewed" : "Moved back to draft");
          } catch (e) { toastError("Could not update", friendlyError(e)); }
        }}
        onDelete={async () => {
          const ok = await confirmDialog({
            title: "Delete this research?",
            message: `"${detail.name}" and its captured metrics will be removed. This cannot be undone.`,
            confirmLabel: "Delete", tone: "danger",
          });
          if (!ok) return;
          try {
            await removeMut({ id: detail._id });
            setSelected(null);
            toastSuccess("Research deleted");
          } catch (e) { toastError("Could not delete", friendlyError(e)); }
        }}
      />
    );
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Company Research</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 20 }}>
        Research any company from public sources. Every fact comes back with its source and a confidence rating.
      </div>

      {isEditor && (
        <div style={{ ...card, marginBottom: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2fr 2fr", gap: 12 }}>
            <div>
              <div style={lbl}>Company name</div>
              <input style={IS} value={company} onChange={(e) => setCompany(e.target.value)}
                     placeholder="e.g. Moniepoint" onKeyDown={(e) => e.key === "Enter" && !running && runResearch()} />
            </div>
            <div>
              <div style={lbl}>Website (optional, improves accuracy)</div>
              <input style={IS} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <div style={lbl}>Focus (optional)</div>
            <input style={IS} value={focus} onChange={(e) => setFocus(e.target.value)}
                   placeholder="Anything to dig into particularly — regulatory position, unit economics, competition…" />
          </div>

          {err && (
            <div style={{ fontSize: 13, color: "var(--danger)", background: "var(--dangerBg)", border: "1px solid var(--dangerBorder)", borderRadius: 8, padding: "9px 13px", marginTop: 12 }}>
              {err}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14, flexWrap: "wrap" }}>
            <button style={btn(true)} disabled={running || !company.trim()} onClick={runResearch}>
              {running ? "Researching…" : "Research company"}
            </button>
            <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
              {running
                ? "Searching and reading sources — this takes 30–60 seconds."
                : "Up to 8 web searches per run."}
            </span>
          </div>
        </div>
      )}

      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--cardBorder)", fontSize: 13, fontWeight: 700, display: "flex", justifyContent: "space-between" }}>
          <span>Researched companies</span>
          <span style={{ fontWeight: 500, color: "var(--textMuted)" }}>{companies.length}</span>
        </div>
        {companies.length === 0 ? (
          <div style={{ padding: "40px 20px", textAlign: "center", fontSize: 13, color: "var(--textMuted)" }}>
            Nothing researched yet. Enter a company above to start.
          </div>
        ) : (
          <div>
            {companies.map((c) => (
              <div key={c._id}
                   onClick={() => setSelected(c._id)}
                   style={{ padding: "12px 16px", borderTop: "1px solid var(--cardBorder)", cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{c.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.oneLiner || [c.sector, c.headquarters].filter(Boolean).join(" · ") || "—"}
                  </div>
                </div>
                <span style={{
                  fontSize: 10.5, fontWeight: 700, padding: "2px 10px", borderRadius: 12, whiteSpace: "nowrap",
                  background: c.status === "reviewed" ? "var(--successBg)" : "var(--warningBg)",
                  color: c.status === "reviewed" ? "var(--success)" : "var(--warning)",
                }}>
                  {c.status === "reviewed" ? "Reviewed" : "Draft"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
