/**
 * components/InitiativeProfile.jsx
 *
 * Detailed profile view for a single portfolio initiative.
 *
 * Features:
 *   - Stage badge, phase badge, assessment badge, source badge
 *   - Admin actions: remove, send to TriumAssess
 *   - Stage transitions are handled only by the Pipeline
 *   - Inline-editable fields via EditableCell (admin only)
 *   - Financial panel with runway calculation
 *   - Status panel: RAG, RAG driver, phase, rating
 *   - Assessment panel
 *   - Recent audit trail
 *
 * Props:
 *   idea        {Object}   — the initiative object
 *   dark        {boolean}  — true when dark theme is active
 *   isAdmin     {boolean}  — enables edit / admin actions
 *   isMobile    {boolean}  — true on narrow viewports
 *   onBack      {function} — navigate back to portfolio list
 *   onUpdate    {function} — (id, changes, field, oldVal, newVal) => void
 *   onHide      {function} — hides the initiative from Vanta
 *   onEdit      {function} — opens the EditModal for full-form editing
 *   auditLog    {Array}    — global audit log array
 *   onAssess    {function} — navigates to the TriumAssess view
 */

import React, { useState } from "react";
import DownloadLink from "./DownloadLink.jsx";
import { EVO_STAGES, PHASES_BY_STAGE } from "../constants.js";
import { fmt, authFetch } from "../utils.js";
import { card, lbl, btn } from "../styles.js";
import StageBadge from "./ui/StageBadge.jsx";
import AssessmentBadge, { ASSESSMENT_OPTIONS } from "./ui/AssessmentBadge.jsx";
import RatingDots from "./ui/RatingDots.jsx";
import EditableCell from "./ui/EditableCell.jsx";
import InitiativeFiles from "./InitiativeFiles.jsx";

// ── COMPONENT ──────────────────────────────────────────────────────────────────

export default function InitiativeProfile({
  idea, dark, isAdmin, isEditor, isMobile,
  onBack, onUpdate, onHide, onEdit, initiativeOwners = [],
  auditLog, onAssess,
}) {
  const canEdit = isAdmin || isEditor;
  const immutableSourceFields = idea.sourceSnapshot?.fields || {};
  const isSourceLocked = (field) => Object.prototype.hasOwnProperty.call(immutableSourceFields, field);
  const phaseStage = typeof idea.evoStage === "number"
    ? EVO_STAGES[idea.evoStage]?.legacy || idea.stage
    : idea.stage;
  // ── Local UI state ─────────────────────────────────────────────────────────
  const [confirmRemove,  setConfirmRemove]  = useState(false);
  const [sending,        setSending]        = useState(false);
  const [sendStatus,     setSendStatus]     = useState({ err: "", ok: "" });

  // Convex items use _id; sheet-sourced items use id — always prefer _id
  const ideaId = idea._id ?? idea.id;

  // Most recent 5 audit entries for this specific initiative (reversed = newest first)
  const ideaAudit  = auditLog.filter((e) => e.ideaId === ideaId).slice(-5).reverse();

  // ── Field-update helper ────────────────────────────────────────────────────
  const upd = (field) => (val) =>
    onUpdate(ideaId, { [field]: val }, field, idea[field], val).catch(() => {});

  // ── Send to TriumAssess ────────────────────────────────────────────────────
  // Marks the initiative as awaiting assessment in Convex — no Sheet dependency
  const sendToTriumAssess = async () => {
    setSending(true);
    setSendStatus({ err: "", ok: "" });
    try {
      await onUpdate(
        ideaId,
        // "queued" is the word the Idea Bank and the assessment queue use.
        // This path wrote "awaiting" instead — the same state under a second
        // name, which is why an initiative sent from here did not read as
        // queued anywhere else.
        { assessmentStatus: "queued" },
        "assessmentStatus",
        idea.assessmentStatus,
        "queued"
      );
      setSendStatus({ err: "", ok: "✓ Queued for assessment — assessors will see it in the Assessment hub." });
    } catch (e) {
      setSendStatus({ err: "Failed: " + e.message, ok: "" });
    }
    setSending(false);
  };

  return (
    <div>
      {/* ── Back button ── */}
      <button
        onClick={onBack}
        style={{ ...btn(false), marginBottom: 20, fontSize: 13 }}
      >
        ← Back to repository
      </button>

      {/* ── Header: badges + name + admin actions ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 22,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          {/* Badge row */}
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              marginBottom: 8,
              flexWrap: "wrap",
            }}
          >
            <StageBadge stage={idea.stage} dark={dark} />
            {/* Phase badge */}
            <span
              style={{
                fontSize: 12, fontWeight: 600,
                padding: "3px 10px", borderRadius: 20,
                border: `1px solid ${idea.phase === "Live" ? "var(--accent)" : "var(--accent)"}`,
                color: idea.phase === "Live" ? "var(--accent)" : "var(--accent)",
              }}
            >
              {idea.phase || "—"}
            </span>
            <AssessmentBadge status={idea.assessmentStatus} score={idea.assessmentScore} grade={idea.assessmentGrade} complete={idea.assessmentComplete} result={idea.assessmentResult} />
            {/* External idea badge */}
            {idea.source === "external" && (
              <span
                style={{
                  background: "var(--accentBg)", color: "var(--accent)",
                  fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20,
                }}
              >
                External idea
              </span>
            )}
          </div>
          {/* Full name + sector / origin / year */}
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: "-0.3px", marginBottom: 4 }}>
            {idea.fullName || idea.name}
          </div>
          <div style={{ fontSize: 14, color: "var(--textMuted)" }}>
            {idea.sector} · {idea.origination} · Est. {idea.inceptionYear}
          </div>
        </div>

        {/* Admin action buttons */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {canEdit && (
            <button onClick={onEdit} style={{ ...btn(true), fontSize: 13 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 15, lineHeight: 1, verticalAlign: "-3px", marginRight: 4 }}>edit</span>Edit all fields
            </button>
          )}
          {isAdmin && (
            <button
              onClick={() => setConfirmRemove(true)}
              style={{ ...btn(false, true), fontSize: 13 }}
            >
              Remove
            </button>
          )}
          {/* Send to TriumAssess — hidden once already awaiting */}
          {canEdit && idea.assessmentStatus !== "queued" && idea.assessmentStatus !== "awaiting" && (
            <button
              onClick={sendToTriumAssess}
              disabled={sending}
              style={{ ...btn(false), fontSize: 13, color: "var(--accent)" }}
            >
              {sending ? "Sending…" : "Send to Assessment ↗"}
            </button>
          )}
        </div>
      </div>

      {/* ── Remove confirmation ── */}
      {confirmRemove && (
        <div
          style={{
            ...card, marginBottom: 18,
            background: "var(--accentBg)",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6, color: "var(--accent)" }}>
            Remove {idea.name} from Vanta?
          </div>
          <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 12 }}>
            This hides the initiative from Vanta. The row in Google Sheets is preserved.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => { onHide && onHide(idea); setConfirmRemove(false); }}
              style={{ ...btn(false, true), fontSize: 14 }}
            >
              Yes, remove
            </button>
            <button onClick={() => setConfirmRemove(false)} style={{ ...btn(false), fontSize: 14 }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── Send-to-TriumAssess status messages ── */}
      {sendStatus.ok && (
        <div
          style={{
            fontSize: 13, color: "var(--accent)", background: "var(--accentBg)",
            padding: "10px 14px", borderRadius: 8, marginBottom: 14,
          }}
        >
          {sendStatus.ok}
        </div>
      )}
      {sendStatus.err && (
        <div
          style={{
            fontSize: 13, color: "var(--accent)", background: "var(--accentBg)",
            padding: "10px 14px", borderRadius: 8, marginBottom: 14,
          }}
        >
          {sendStatus.err}
        </div>
      )}

      {/* ── Two-column layout: left = narrative, right = numbers / status ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "minmax(0,2fr) minmax(0,1fr)",
          gap: 16,
        }}
      >
        {/* ── Left column ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Core Details */}
          <div style={card}>
            <div style={{ fontWeight: 700, marginBottom: 16, fontSize: 16 }}>Core Details</div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                gap: 14,
              }}
            >
              {[
                ["origination",     "Origination"],
                ["inceptionYear",   "Inception Year"],
                ["sector",          "Sector"],
                ["targetCustomer",  "Target Customer"],
                ["expectedRevenue", "Expected Revenue"],
              ].map(([f, l]) => (
                <div key={f}>
                  <span style={lbl}>{l}</span>
                  <EditableCell
                    value={idea[f] || ""}
                    onChange={upd(f)}
                    isAdmin={isAdmin && !isSourceLocked(f)}
                  />
                </div>
              ))}
              <div>
                <span style={lbl}>Lead</span>
                {canEdit ? (
                  <select
                    value={initiativeOwners.some((owner) => owner.email === String(idea.lead || "").toLowerCase()) ? String(idea.lead).toLowerCase() : ""}
                    onChange={(event) => upd("lead")(event.target.value)}
                    style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid var(--inputBorder)", background: "var(--inputBg)", color: "var(--text)", font: "inherit" }}
                  >
                    <option value="">Select an onboarded team member</option>
                    {initiativeOwners.map((owner) => <option key={owner.email} value={owner.email}>{owner.name}</option>)}
                  </select>
                ) : (
                  <div style={{ fontSize: 14, color: "var(--textMuted)" }}>
                    {initiativeOwners.find((owner) => owner.email === String(idea.lead || "").toLowerCase())?.name || idea.lead || "Unassigned"}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Description */}
          <div style={card}>
            <div style={{ fontWeight: 700, marginBottom: 12, fontSize: 16 }}>Description</div>
            <div style={{ fontSize: 15, color: "var(--textMuted)", lineHeight: 1.8 }}>
              {idea.description || "—"}
            </div>
          </div>

          {/* Progress & Next Steps */}
          <div style={card}>
            <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 16 }}>
              Progress & Next Steps
            </div>
            <div style={{ marginBottom: 14 }}>
              <span style={lbl}>Current Milestones</span>
              <EditableCell
                value={idea.milestones || ""}
                onChange={upd("milestones")}
                isAdmin={isAdmin}
              />
            </div>
            <span style={lbl}>Next Step</span>
            <EditableCell
              value={idea.nextStep || ""}
              onChange={upd("nextStep")}
              isAdmin={isAdmin}
            />
          </div>

          {/* Audit trail — shown only when there are entries for this idea */}
          {ideaAudit.length > 0 && (
            <div style={card}>
              <div style={{ fontWeight: 700, marginBottom: 12, fontSize: 16 }}>Audit Trail</div>
              {ideaAudit.map((e, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 12, color: "var(--textMuted)",
                    padding: "5px 0", borderBottom: "1px solid var(--cardBorder)",
                  }}
                >
                  <span style={{ fontWeight: 600, color: "var(--text)" }}>{e.field}</span>{" "}
                  changed to "
                  <span style={{ color: "var(--accent)" }}>
                    {e.newVal.slice(0, 40)}
                  </span>
                  " · {e.timestamp}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Right column ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Financials */}
          <div style={card}>
            <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 16 }}>Financials</div>
            <div style={{ marginBottom: 12 }}>
              <span style={lbl}>Capital Deployed (₦)</span>
              <EditableCell
                value={idea.capitalDeployed > 0 ? String(idea.capitalDeployed) : ""}
                onChange={(v) => upd("capitalDeployed")(parseFloat(v) || 0)}
                type="number"
                isAdmin={isAdmin}
              />
            </div>
            <div style={{ marginBottom: 12 }}>
              <span style={lbl}>Monthly Burn (₦)</span>
              <EditableCell
                value={idea.burnRate ? String(idea.burnRate) : ""}
                onChange={(v) => upd("burnRate")(parseFloat(v) || null)}
                type="number"
                isAdmin={isAdmin}
              />
            </div>
            <div>
              <span style={lbl}>Revenue MTD (₦000)</span>
              <EditableCell
                value={idea.revenueMTD ? String(idea.revenueMTD) : ""}
                onChange={(v) => upd("revenueMTD")(parseFloat(v) || null)}
                type="number"
                isAdmin={isAdmin}
              />
            </div>
            {/* Runway calculation — shown when both burnRate and capitalDeployed are set */}
            {idea.burnRate > 0 && idea.capitalDeployed > 0 && (
              <div
                style={{
                  marginTop: 10, padding: "8px 11px",
                  background: "var(--accentBg)", borderRadius: 7,
                  fontSize: 13, color: "var(--accent)",
                }}
              >
                Runway: ~{Math.round(idea.capitalDeployed / idea.burnRate)} months at current burn
              </div>
            )}
          </div>

          {/* Status */}
          <div style={card}>
            <div style={{ fontWeight: 700, marginBottom: 14, fontSize: 16 }}>Status</div>
            <div style={{ marginBottom: 12 }}>
              <span style={lbl}>RAG Status</span>
              <EditableCell
                value={idea.rag || "Amber"}
                onChange={upd("rag")}
                options={["Green", "Amber", "Red"]}
                isAdmin={isAdmin}
              />
            </div>
            <div style={{ marginBottom: 12 }}>
              <span style={lbl}>RAG Driver</span>
              <EditableCell
                value={idea.ragDriver || ""}
                onChange={upd("ragDriver")}
                options={["Product", "Tech", "GTM", "People", "Legal/Regulatory", "Other"]}
                isAdmin={isAdmin}
              />
            </div>
            <div style={{ marginBottom: 12 }}>
              <span style={lbl}>Phase</span>
              <EditableCell
                value={idea.phase || ""}
                onChange={upd("phase")}
                options={PHASES_BY_STAGE[phaseStage] || ["Sunsetted"]}
                isAdmin={isAdmin}
              />
            </div>
            {/* Internal Rating */}
            <div>
              <span style={lbl}>Internal Rating</span>
              {isAdmin ? (
                // Clickable dot rating selector for admins
                <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      onClick={() => upd("rating")(i)}
                      style={{
                        width: 30, height: 30, borderRadius: "50%",
                        background: i <= (idea.rating || 0) ? "var(--accent)" : "var(--inputBg)",
                        border: `1px solid ${i <= (idea.rating || 0) ? "var(--accent)" : "var(--cardBorder)"}`,
                        cursor: "pointer",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 13,
                        color: i <= (idea.rating || 0) ? "#fff" : "var(--textMuted)",
                        fontWeight: 600,
                      }}
                    >
                      {i}
                    </div>
                  ))}
                </div>
              ) : (
                <RatingDots rating={idea.rating} />
              )}
            </div>
          </div>

          {/*
            The submission itself.

            Every field below was already on the record and rendered nowhere in
            this view — the profile showed 21 of the 61 stored fields, and the
            41 it dropped included the whole case for the initiative. The Idea
            Bank drawer showed them; promoting an idea into the portfolio made
            them vanish, so the record was thinnest exactly where investment
            decisions get made.
          */}
          {(idea.problem || idea.solution || idea.valueProposition || idea.targetCustomer
            || idea.goToMarket || idea.expectedRevenue || idea.similarSolutions || idea.valueDrivers) && (
            <div style={card}>
              <div style={{ fontWeight: 700, marginBottom: 12, fontSize: 16 }}>The case</div>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,minmax(0,1fr))", gap: 16 }}>
                {[
                  ["Value proposition", idea.valueProposition],
                  ["Problem",           idea.problem],
                  ["Solution",          idea.solution],
                  ["Target customer",   idea.targetCustomer],
                  ["Go to market",      idea.goToMarket],
                  ["How it monetises",  idea.expectedRevenue],
                  ["Similar solutions", idea.similarSolutions],
                  ["Value drivers",     idea.valueDrivers],
                ].filter(([, v]) => v).map(([label, value]) => (
                  <div key={label}>
                    <span style={lbl}>{label}</span>
                    <div style={{ fontSize: 13.5, lineHeight: 1.7, color: "var(--textMuted)", whiteSpace: "pre-wrap" }}>
                      {value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/*
            Where it came from, and the document it came with.

            Provenance was captured on ingest and shown only in the Idea Bank.
            The source deck in particular was stored, had a signed URL minted
            for it on every portfolio read, and was rendered by no view outside
            the assessment queue — paid for on every query and unreachable.
          */}
          {(idea.submitterName || idea.submitterEmail || idea.ideaNode || idea.submitterTeam
            || idea.sourceFileUrl || idea.externalUrl || idea.attachmentUrls?.length) && (
            <div style={card}>
              <div style={{ fontWeight: 700, marginBottom: 12, fontSize: 16 }}>Origin</div>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,minmax(0,1fr))", gap: 14 }}>
                {[
                  ["Idea node",     idea.ideaNode],
                  ["Submitted by",  idea.submitterName],
                  ["Email",         idea.submitterEmail],
                  ["Team email",    idea.submitterTeam],
                  ["Phone",         idea.submitterPhone],
                  ["Channel",       idea.submissionType],
                ].filter(([, v]) => v).map(([label, value]) => (
                  <div key={label}>
                    <span style={lbl}>{label}</span>
                    <div style={{ fontSize: 13.5, color: "var(--textMuted)", wordBreak: "break-word" }}>{value}</div>
                  </div>
                ))}
              </div>

              {(idea.sourceFileUrl || idea.externalUrl || idea.attachmentUrls?.length > 0) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                  {idea.sourceFileUrl && (
                    <DownloadLink href={idea.sourceFileUrl} fileName={idea.sourceFileName}
                       style={{ ...btn(false), fontSize: 12.5, textDecoration: "none" }}>
                      {idea.sourceFileName || "Download source document"}
                    </DownloadLink>
                  )}
                  {(idea.attachmentUrls ?? []).map((url, i) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer"
                       style={{ ...btn(false), fontSize: 12.5, textDecoration: "none" }}>
                      Attachment {i + 1}
                    </a>
                  ))}
                  {idea.externalUrl && (
                    <a href={idea.externalUrl} target="_blank" rel="noreferrer"
                       style={{ ...btn(false, false, true), fontSize: 12.5, textDecoration: "none" }}>
                      On Monday ↗
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Files — Convex-backed rows only; sheet-sourced rows have no _id. */}
          {idea._id && (
            <InitiativeFiles portfolioId={idea._id} ideaName={idea.name} canEdit={canEdit} />
          )}

          {/* Assessment */}
          <div style={card}>
            <div style={{ fontWeight: 700, marginBottom: 12, fontSize: 16 }}>Assessment</div>
            <div style={{ marginBottom: 10 }}>
              <span style={lbl}>Assessment Status</span>
              {isAdmin ? (
                <EditableCell
                  value={idea.assessmentStatus || "not_assessed"}
                  onChange={upd("assessmentStatus")}
                  options={ASSESSMENT_OPTIONS.map((s) => s.value)}
                  isAdmin={isAdmin}
                />
              ) : (
                <AssessmentBadge status={idea.assessmentStatus} score={idea.assessmentScore} grade={idea.assessmentGrade} complete={idea.assessmentComplete} result={idea.assessmentResult} />
              )}
            </div>
            <div style={{ marginBottom: 12 }}>
              <span style={lbl}>Assessment Score</span>
              {isAdmin ? (
                <EditableCell
                  value={idea.assessmentScore ? String(idea.assessmentScore) : ""}
                  onChange={(v) => upd("assessmentScore")(v ? parseFloat(v) : null)}
                  type="number"
                  isAdmin={isAdmin}
                />
              ) : (
                <span style={{ fontSize: 14 }}>{idea.assessmentScore || "—"}</span>
              )}
            </div>
            {/* Navigate to TriumAssess full-screen */}
            <button
              onClick={onAssess}
              style={{
                display: "block", width: "100%", padding: "9px 12px",
                background: "var(--accentBg)", border: "none", borderRadius: 8,
                fontSize: 13, color: "var(--accent)", fontWeight: 600,
                textAlign: "center", cursor: "pointer", fontFamily: "inherit",
              }}
            >
              ◈ Open Assessment →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
