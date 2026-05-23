/**
 * components/Intake.jsx
 *
 * Idea Intake form — allows anyone to submit a new venture idea into the
 * Trium pipeline. The form can also be pre-filled automatically by uploading
 * a PDF, DOCX, or TXT document; Claude reads the document and extracts the
 * relevant fields.
 *
 * On submission:
 *   - The idea is added to the portfolio (via onAdd callback)
 *   - A POST to /api/state saves it to the Bank tab in Google Sheets
 *   - Optionally the idea is immediately queued for TriumAssess
 *
 * Props:
 *   onAdd {function} — callback(idea) to add the new idea to state
 */

import React, { useState, useRef } from "react";
import { callClaude, parseJSON, authFetch } from "../utils.js";
import { IS, btn } from "../styles.js";

// ── STATIC DATA ────────────────────────────────────────────────────────────────

/** Origination nodes shown in the "Your Idea Node" dropdown */
const IDEA_NODES = [
  "Trium Internal", "Access Holdings", "Coronation Group",
  "OSAPT", "External Submission", "Ecosystem Referral", "Other",
];

/** Business categories shown in the category dropdown */
const CATEGORIES = [
  "Financial Services", "Healthcare", "Agriculture", "Education",
  "Logistics & Supply Chain", "Real Estate", "Technology", "Energy",
  "Retail & Commerce", "Insurance", "Other",
];

/** Value-driver checkboxes */
const VALUE_DRIVERS = [
  "Revenue Generation", "Cost Reduction", "Customer Acquisition",
  "Market Expansion", "Financial Inclusion", "Digital Transformation",
  "Strategic Partnership", "Innovation", "Social Impact", "Regulatory Compliance",
];

/** Required field keys (used for validation) */
const REQUIRED = [
  "submitterName", "submissionType", "ideaNode", "ideaName",
  "ideaDescription", "category", "problem", "solution",
  "similarSolutions", "targetCustomer", "goToMarket", "monetization",
];

/** Empty form state used both for initialisation and post-submit reset */
const EMPTY = {
  submitterName: "", submissionType: "", ideaNode: "", ideaName: "",
  ideaDescription: "", category: "", problem: "", solution: "",
  similarSolutions: "", targetCustomer: "", goToMarket: "",
  valueDrivers: [], monetization: "", additionalDetails: "",
};

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function Intake({ onAdd }) {
  const [form,        setForm]        = useState(EMPTY);
  const [errors,      setErrors]      = useState({});
  const [file,        setFile]        = useState(null);
  const [extracting,  setExtracting]  = useState(false);
  const [extractErr,  setExtractErr]  = useState("");
  const [saving,      setSaving]      = useState(false);
  const [saved,       setSaved]       = useState(false);
  const [saveMsg,     setSaveMsg]     = useState("");
  const fileRef = useRef();

  // ── Helpers ───��────────────────────────────────────────────────────────────

  /**
   * Creates a field-change handler that also clears the error for that field.
   * @param {string} k — field key
   */
  const sf = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((er) => ({ ...er, [k]: "" }));
  };

  // ── Claude extraction prompt ───────────────────────────────────────────────
  /**
   * Returns the extraction prompt for a given piece of text content.
   * The prompt instructs Claude to return a strict JSON object with all
   * form fields pre-filled from the document.
   */
  const EXTRACT_PROMPT = (content) =>
    `Extract structured information from this business idea submission. Reply ONLY with a JSON object using these exact keys:
{
  "ideaName": "<full idea name>",
  "ideaDescription": "<1-2 sentence description of the idea>",
  "category": "<one of: Financial Services, Healthcare, Agriculture, Education, Logistics & Supply Chain, Real Estate, Technology, Energy, Retail & Commerce, Insurance, Other>",
  "problem": "<the core problem being solved and how it affects people or businesses>",
  "solution": "<the proposed solution and business opportunity>",
  "similarSolutions": "<local or international examples, competitors, or similar solutions>",
  "targetCustomer": "<customer segments and how they derive value>",
  "goToMarket": "<channels through which the solution will be accessed>",
  "monetization": "<how the idea generates revenue or creates value>",
  "additionalDetails": "<any other relevant details>"
}
Content:\n${content.slice(0, 5000)}`;

  /**
   * Applies extracted JSON fields to the form state.
   * Does not overwrite existing values when the extraction returns an empty string.
   */
  const applyExtracted = (raw) => {
    const d = parseJSON(raw);
    setForm((f) => ({
      ...f,
      ideaName:         d.ideaName         || f.ideaName,
      ideaDescription:  d.ideaDescription  || f.ideaDescription,
      category:         CATEGORIES.includes(d.category) ? d.category : (f.category || ""),
      problem:          d.problem          || f.problem,
      solution:         d.solution         || f.solution,
      similarSolutions: d.similarSolutions || f.similarSolutions,
      targetCustomer:   d.targetCustomer   || f.targetCustomer,
      goToMarket:       d.goToMarket       || f.goToMarket,
      monetization:     d.monetization     || f.monetization,
      additionalDetails:d.additionalDetails || f.additionalDetails,
    }));
    setErrors({});
  };

  // ── File upload handler ────────────────────────────────────────────────────
  /**
   * Reads a PDF (via base64 API call) or text file and uses Claude to
   * pre-fill the form fields.
   */
  const handleFile = async (f) => {
    if (!f) return;
    setFile(f);
    setExtractErr("");
    setExtracting(true);
    try {
      const isPDF = f.type === "application/pdf" || f.name.endsWith(".pdf");
      if (isPDF) {
        // Send PDF as base64 to the Claude API using the document content type
        const ab  = await f.arrayBuffer();
        const b64 = btoa(String.fromCharCode(...new Uint8Array(ab)));
        const res = await authFetch("/api/claude", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "claude-sonnet-4-20250514",
            max_tokens: 1500,
            messages: [{
              role: "user",
              content: [
                { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } },
                { type: "text",     text: EXTRACT_PROMPT("") },
              ],
            }],
          }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error.message || "Extraction failed");
        applyExtracted(data.content?.map((b) => b.text || "").join("") || "");
      } else {
        // Plain text / DOCX — read as text and pass to callClaude
        const text = await f.text();
        applyExtracted(await callClaude(EXTRACT_PROMPT(text)));
      }
    } catch (e) {
      setExtractErr("Could not extract from file: " + e.message);
    }
    setExtracting(false);
  };

  // ── Validation ─────────────────────────────────────────────────────────────
  const validate = () => {
    const errs = {};
    REQUIRED.forEach((k) => {
      if (!form[k]?.trim()) errs[k] = "This field is required.";
    });
    if (!form.valueDrivers.length) errs.valueDrivers = "Select at least one value driver.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── Submit ─────────────────────────────────────────────────────────────────
  /**
   * Builds an idea object, calls onAdd, persists to Sheets, and optionally
   * queues the idea for TriumAssess.
   *
   * @param {boolean} sendNow — if true, the idea is also sent to TriumAssess immediately
   */
  const handleSubmit = async (sendNow) => {
    if (!validate()) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const idea = {
      id: "ext_" + Date.now(),
      name: form.ideaName, fullName: form.ideaName,
      origination: form.ideaNode,
      lead: form.submitterName,
      submissionType: form.submissionType,
      inceptionYear: new Date().getFullYear(),
      stage: "Idea", phase: "Awaiting Review", rating: null, capitalDeployed: 0,
      sector: form.category,
      description: form.ideaDescription,
      targetCustomer: form.targetCustomer,
      expectedRevenue: form.monetization,
      solution: form.solution,
      similarSolutions: form.similarSolutions,
      goToMarket: form.goToMarket,
      valueDrivers: form.valueDrivers.join(", "),
      additionalContext: form.additionalDetails,
      problem: form.problem,
      milestones: "Submitted via Idea Intake", nextStep: "Review and assess in TriumAssess",
      source: "external", rag: "Amber", burnRate: null, runway: null, revenueMTD: null,
      assessmentStatus: sendNow ? "awaiting" : "not_assessed", assessmentScore: null,
    };

    // Add to local state immediately so the UI reflects the submission
    onAdd(idea);
    setSaving(true);

    try {
      // Persist to Google Sheets via the server-side API
      await authFetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "addToBank", item: idea }),
      });

      if (sendNow) {
        // Also push to TriumAssess queue
        const res  = await authFetch("/api/sheets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idea, target: "bank" }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed");
        setSaveMsg("✓ Idea saved to Bank tab in Google Sheets and queued for TriumAssess.");
      } else {
        setSaveMsg("✓ Idea saved to Bank tab in Google Sheets.");
      }
    } catch (e) {
      setSaveMsg("Added locally — sheet sync failed: " + e.message);
    }

    setSaving(false);
    setSaved(true);
    setForm(EMPTY);
    setFile(null);
    setErrors({});
  };

  // ── Reusable field component ───────────────────────────────────────────────
  /**
   * Renders a labelled form field (input, select, or textarea).
   * Shows a red error message when the field fails validation.
   */
  const Field = ({ k, label, hint, required = true, type = "textarea", options = null }) => {
    const hasErr = !!errors[k];
    return (
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 }}>
          <label style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>{label}</label>
          {required && <span style={{ fontSize: 12, color: "var(--red)", fontWeight: 700 }}>*</span>}
        </div>
        {required && <div style={{ fontSize: 11, color: "var(--textMuted)", marginBottom: 2 }}>Required</div>}
        {hint && <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 6, lineHeight: 1.5 }}>{hint}</div>}

        {type === "input" && (
          <input value={form[k] || ""} onChange={sf(k)} style={{ ...IS, borderColor: hasErr ? "var(--red)" : undefined }} />
        )}
        {type === "select" && (
          <select value={form[k] || ""} onChange={sf(k)} style={{ ...IS, cursor: "pointer", borderColor: hasErr ? "var(--red)" : undefined }}>
            <option value="">Please select one.</option>
            {options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )}
        {type === "textarea" && (
          <div style={{ position: "relative" }}>
            <textarea
              value={form[k] || ""}
              onChange={sf(k)}
              maxLength={2000}
              style={{ ...IS, minHeight: 90, lineHeight: 1.65, borderColor: hasErr ? "var(--red)" : undefined }}
            />
            <div style={{ fontSize: 11, color: "var(--textDim)", textAlign: "right", marginTop: 2 }}>
              {(form[k] || "").length}/2000
            </div>
          </div>
        )}
        {hasErr && <div style={{ fontSize: 12, color: "var(--red)", marginTop: 4 }}>{errors[k]}</div>}
      </div>
    );
  };

  // ── Success screen ─────────────────────────────────────────────────────────
  if (saved) {
    return (
      <div>
        <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
          Idea Intake
        </div>
        <div
          style={{
            background: "var(--card)", border: "1px solid var(--cardBorder)",
            borderRadius: 14, padding: "26px 28px",
            marginTop: 20, textAlign: "center",
          }}
        >
          <div style={{ fontSize: 32, marginBottom: 12 }}>✓</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "var(--teal)", marginBottom: 8 }}>
            Idea submitted successfully
          </div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 24, lineHeight: 1.6 }}>
            {saveMsg}
          </div>
          <button onClick={() => setSaved(false)} style={{ ...btn(true), fontSize: 14 }}>
            Submit another idea
          </button>
        </div>
      </div>
    );
  }

  // ── Main form ──────────────────────────────────────────────────────────────
  return (
    <div style={{ maxWidth: 720 }}>
      <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.5px", marginBottom: 4 }}>
        Idea Intake
      </div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 28 }}>
        Submit a new idea into the Trium venture pipeline. All fields marked * are required.
      </div>

      <div
        style={{
          background: "var(--card)", border: "1px solid var(--cardBorder)",
          borderRadius: 14, padding: "26px 28px",
        }}
      >
        <Field k="submitterName" type="input" label="Your Name"
          hint="All great ideas have originators. Tell us your name." />

        {/* Individual or Team radio buttons */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 }}>
            <label style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>
              Are you submitting as an Individual or a Team?
            </label>
            <span style={{ fontSize: 12, color: "var(--red)", fontWeight: 700 }}>*</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--textMuted)", marginBottom: 6 }}>Required</div>
          <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 8 }}>
            Please indicate whether you're an Individual or Team.
          </div>
          <div style={{ display: "flex", gap: 20 }}>
            {["Individual", "Team"].map((opt) => (
              <label
                key={opt}
                style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 14, color: "var(--text)" }}
              >
                <input
                  type="radio" name="submissionType" value={opt}
                  checked={form.submissionType === opt}
                  onChange={() => {
                    setForm((f) => ({ ...f, submissionType: opt }));
                    setErrors((er) => ({ ...er, submissionType: "" }));
                  }}
                  style={{ accentColor: "var(--accent)", width: 16, height: 16 }}
                />
                {opt}
              </label>
            ))}
          </div>
          {errors.submissionType && (
            <div style={{ fontSize: 12, color: "var(--red)", marginTop: 4 }}>{errors.submissionType}</div>
          )}
        </div>

        <Field k="ideaNode" type="select" label="Your Idea Node" options={IDEA_NODES}
          hint="Which Idea Node do you belong to?" />
        <Field k="ideaName" type="input" label="Your Idea's Name"
          hint="Give your idea a name that expresses its purpose or goals." />
        <Field k="ideaDescription" label="What is your idea?"
          hint="Describe your idea in 1 or 2 sentences." />
        <Field k="category" type="select" label="How would you categorize your idea?" options={CATEGORIES}
          hint={null} />
        <Field k="problem" label="What problem are you solving?"
          hint="Describe an existing problem and how it affects people or businesses." />
        <Field k="solution" label="What is your solution to this problem / what business opportunity have you identified?"
          hint="Explain how your idea solves the problem and how we can commercialize the solution." />
        <Field k="similarSolutions" label="Does a similar solution exist already?"
          hint="List local or international examples that we might learn from or competition that we would face." />
        <Field k="targetCustomer" label="Who is the solution for?"
          hint="List the relevant customer segment(s) and how they will derive value when your idea is implemented." />
        <Field k="goToMarket" label="How will we go to market with this idea?"
          hint="Outline the channel(s) through which the solution will be accessed — agents, branches, digital, partnerships, etc." />

        {/* Value drivers multi-select checkboxes */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 }}>
            <label style={{ fontSize: 14, fontWeight: 700, color: "var(--text)" }}>
              What are the main value drivers for our ecosystem from this idea?
            </label>
            <span style={{ fontSize: 12, color: "var(--red)", fontWeight: 700 }}>*</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--textMuted)", marginBottom: 6 }}>Required</div>
          <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 10 }}>Please select all that apply.</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 8 }}>
            {VALUE_DRIVERS.map((d) => (
              <label
                key={d}
                style={{
                  display: "flex", alignItems: "center", gap: 8, cursor: "pointer",
                  fontSize: 13, color: "var(--text)", padding: "6px 10px", borderRadius: 6,
                  background: form.valueDrivers.includes(d) ? "var(--accentBg)" : "var(--inputBg)",
                  border: `1px solid ${form.valueDrivers.includes(d) ? "var(--accent)" : "var(--cardBorder)"}`,
                }}
              >
                <input
                  type="checkbox"
                  checked={form.valueDrivers.includes(d)}
                  onChange={() => {
                    setForm((f) => ({
                      ...f,
                      valueDrivers: f.valueDrivers.includes(d)
                        ? f.valueDrivers.filter((x) => x !== d)
                        : [...f.valueDrivers, d],
                    }));
                    setErrors((er) => ({ ...er, valueDrivers: "" }));
                  }}
                  style={{ accentColor: "var(--accent)", width: 14, height: 14 }}
                />
                {d}
              </label>
            ))}
          </div>
          {errors.valueDrivers && (
            <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>{errors.valueDrivers}</div>
          )}
        </div>

        <Field k="monetization" label="How will we monetize this solution?"
          hint="Describe how your idea will generate revenue or create value for each participating entity and partner organization." />
        <Field k="additionalDetails" required={false} label="Any additional details you'd like to share?"
          hint="Please provide additional details if any." />

        {/* File upload for auto-fill */}
        <div style={{ marginBottom: 24 }}>
          <label style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", display: "block", marginBottom: 4 }}>
            Upload file
          </label>
          <div style={{ fontSize: 12, color: "var(--textMuted)", marginBottom: 10 }}>
            Upload a document with relevant details. Claude will read it and pre-fill the form fields above.
          </div>
          <div
            style={{
              border: "2px dashed var(--cardBorder)", borderRadius: 10, padding: "20px",
              textAlign: "center", cursor: "pointer", background: "var(--inputBg)",
            }}
            onClick={() => fileRef.current?.click()}
          >
            {extracting ? (
              <div style={{ fontSize: 13, color: "var(--accent)" }}>Reading document and filling form…</div>
            ) : file ? (
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>{file.name}</div>
                <div style={{ fontSize: 12, color: "var(--teal)" }}>✓ Form pre-filled from document. Review fields above.</div>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>Click to upload</div>
                <div style={{ fontSize: 12, color: "var(--textMuted)" }}>PDF, Word (.docx), or plain text</div>
              </div>
            )}
          </div>
          {extractErr && <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>{extractErr}</div>}
          <input
            ref={fileRef} type="file" accept=".txt,.pdf,.docx" style={{ display: "none" }}
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
        </div>

        {/* Validation error summary banner */}
        {Object.keys(errors).length > 0 && (
          <div
            style={{
              padding: "10px 14px", background: "var(--redBg)",
              border: "1px solid var(--red)40", borderRadius: 8, marginBottom: 16,
              fontSize: 13, color: "var(--red)",
            }}
          >
            Please fill in all required fields before submitting.
          </div>
        )}

        {/* Submit buttons */}
        <div
          style={{
            display: "flex", gap: 12, flexWrap: "wrap",
            paddingTop: 8, borderTop: "1px solid var(--cardBorder)",
          }}
        >
          <button
            onClick={() => handleSubmit(false)}
            disabled={saving}
            style={{ ...btn(false), fontSize: 14, flex: 1, minWidth: 160 }}
          >
            {saving ? "Saving…" : "Save to pipeline only"}
          </button>
          <button
            onClick={() => handleSubmit(true)}
            disabled={saving}
            style={{ ...btn(true), fontSize: 14, flex: 1, minWidth: 200 }}
          >
            {saving ? "Saving…" : "Save + Send to TriumAssess →"}
          </button>
        </div>
        <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 8 }}>
          "Save + Send to TriumAssess" immediately queues the idea for scoring by assessors.
        </div>
      </div>
    </div>
  );
}
