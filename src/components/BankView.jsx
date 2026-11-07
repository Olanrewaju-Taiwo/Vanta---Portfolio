import React, { useEffect, useMemo, useState } from "react";
import { fmt } from "../utils.js";
import { IS, btn } from "../styles.js";
import ImportButton from "./ui/ImportButton.jsx";
import Pagination, { PAGE_SIZE } from "./ui/Pagination.jsx";
import { RecordForm } from "./RecordManager.jsx";
import { confirmDialog } from "./ui/DialogHost.jsx";

/**
 * Lanes carry a semantic tone rather than a literal colour.
 *
 * Two things were wrong with the literals. They were light-theme values
 * hardcoded into a themed app — a peach lane and a white card do not move when
 * the theme does, which is what made these tiles white-on-white. And three of
 * the four lanes were the same orange, so a board whose entire purpose is to
 * separate outcomes rendered "Passed", "Declined" and "Awaiting review"
 * identically.
 *
 * Reserved is deliberately neutral rather than a fifth hue: it is a holding
 * state, not a verdict, and reading as quieter than the decided lanes is
 * correct. It also keeps the palette to the three semantic colours the design
 * system already defines, instead of introducing an off-brand violet.
 */
const LANES = [
  { key: "awaiting review", label: "Awaiting review", tone: "warning", icon: "schedule" },
  { key: "passed",          label: "Passed",          tone: "success", icon: "check_circle" },
  { key: "reserved",        label: "Reserved",        tone: "neutral", icon: "bookmark" },
  { key: "declined",        label: "Declined",        tone: "danger",  icon: "cancel" },
];

/** Theme-aware tone lookup. Every value resolves through a token, so both themes follow. */
const TONE = {
  warning: { fg: "var(--warning)",    bg: "var(--warningBg)", border: "var(--warningBorder)" },
  success: { fg: "var(--success)",    bg: "var(--successBg)", border: "var(--successBorder)" },
  danger:  { fg: "var(--danger)",     bg: "var(--dangerBg)",  border: "var(--dangerBorder)" },
  neutral: { fg: "var(--textMuted)",  bg: "var(--bgSub)",     border: "var(--cardBorder)" },
};
const toneOf = (lane) => TONE[lane.tone] ?? TONE.neutral;

function Icon({ name, size = 18, style }) {
  return <span className="material-symbols-outlined" style={{ fontSize: size, ...style }}>{name}</span>;
}

function normaliseResult(item) {
  const value = (item.assessmentResult || item.phase || "awaiting review").toLowerCase().trim();
  if (value.includes("pass")) return "passed";
  if (value.includes("reserve")) return "reserved";
  if (value.includes("declin")) return "declined";
  const grade = String(item.assessmentGrade || "").toUpperCase();
  if (grade === "A*" || grade === "A") return "passed";
  if (grade === "B" || grade === "C") return "reserved";
  if (grade === "D") return "declined";
  return "awaiting review";
}

function IdeaTile({ idea, lane, selected, onSelect }) {
  const [hover, setHover] = useState(false);
  const tone = toneOf(lane);
  const summary = idea.valueProposition || idea.description || "No summary has been recorded yet.";
  return (
    <button
      type="button"
      onClick={() => onSelect(idea)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        textAlign: "left", width: "100%", cursor: "pointer", fontFamily: "inherit",
        // Was rgba(255,255,255,.64) at rest — a hardcoded near-white card
        // carrying var(--text) as its type. In dark mode that is off-white ink
        // on an off-white tile, which is why these were invisible.
        background: "var(--card)",
        borderRadius: 12, padding: "14px 14px 13px", color: "var(--text)",
        boxShadow: selected ? "var(--cardShadow)" : hover ? "var(--cardShadowSm)" : "none",
        outline: selected ? `2px solid ${tone.fg}` : "none",
        outlineOffset: -2,
        transform: hover ? "translateY(-2px)" : "translateY(0)", transition: "all .16s ease",
        // A grid item defaults to min-width:auto, meaning it refuses to shrink
        // below the widest unbreakable thing inside it. One long title was
        // therefore forcing the whole tile wider than its lane, and the lane's
        // overflow:hidden was slicing the text off mid-word.
        minWidth: 0, maxWidth: "100%", overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", justifyContent: "space-between", minWidth: 0 }}>
        <span style={{
          fontSize: 13.5, lineHeight: 1.35, fontWeight: 800, minWidth: 0,
          // Two lines, then ellipsis. Titles here run to "Colllect Wise —
          // AI-driven consumer debt negotiation platform", which needs to wrap
          // rather than be cut, but not at the cost of ragged tile heights.
          display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
          overflow: "hidden", overflowWrap: "anywhere",
        }}>{idea.name || "Untitled idea"}</span>
        <span style={{ width: 8, height: 8, marginTop: 5, flexShrink: 0, borderRadius: "50%", background: toneOf(lane).fg }} />
      </div>
      <div style={{ fontSize: 11, color: "var(--textDim)", marginTop: 5, minHeight: 16 }}>
        {idea.sector || "Uncategorised"}
      </div>
      {/* Idea node decides whether a submission is ours to progress, so it
          belongs on the tile rather than one click away — triage is a scan,
          and a field you have to open a drawer to read is a field nobody
          filters on. */}
      {idea.ideaNode && (
        <div style={{
          display: "inline-block", marginTop: 7, padding: "2px 8px", borderRadius: 20,
          background: "rgba(249,115,22,0.12)", color: "var(--brandDark)",
          fontSize: 10, fontWeight: 700, maxWidth: "100%",
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          {idea.ideaNode}
        </div>
      )}
      <p style={{ fontSize: 11.5, lineHeight: 1.5, color: "var(--textMuted)", margin: "10px 0 12px", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere", minWidth: 0 }}>
        {summary}
      </p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, borderTop: "1px solid var(--cardBorder)", paddingTop: 10 }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--textMuted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              title={idea.submitterEmail || undefined}>
          {idea.submitterName || idea.lead || "Unassigned"}
        </span>
        {/* Queue state on the tile. Sending an idea for assessment is
            otherwise invisible from the board — the lane does not change until
            a verdict comes back, so without this the action looks as though it
            did nothing. */}
        {idea.assessmentStatus === "queued" ? (
          <span style={{
            fontSize: 9.5, fontWeight: 800, padding: "2px 7px", borderRadius: 20,
            background: "var(--warningBg)", color: "var(--warning)", whiteSpace: "nowrap",
          }}>IN ASSESSMENT</span>
        ) : idea.assessmentScore != null ? (
          <span style={{ fontSize: 10.5, fontWeight: 800, color: toneOf(lane).fg }}>{idea.assessmentScore}/100{idea.assessmentGrade ? ` · ${idea.assessmentGrade}` : ""}</span>
        ) : null}
      </div>
    </button>
  );
}

/**
 * Editable fields for an idea. A subset of the portfolio record: the columns
 * that mean something while a concept is still in the bank, rather than all
 * sixty, most of which only apply once it is a funded venture.
 */
const IDEA_FIELDS = [
  { key: "name",             label: "Idea name",         type: "text" },
  { key: "sector",           label: "Sector",            type: "text" },
  { key: "lead",             label: "Lead",              type: "text" },
  { key: "assessmentResult", label: "Assessment result", type: "select", options: ["passed", "reserved", "declined"] },
  { key: "assessmentScore",  label: "Score (0-100)",     type: "number" },
  { key: "capitalNeeded",    label: "Capital needed",    type: "money" },
  { key: "phase",            label: "Phase",             type: "text" },
  { key: "regulatoryFlag",   label: "Regulatory flag",   type: "text" },
  { key: "valueProposition", label: "Value proposition", type: "longtext" },
  { key: "targetCustomer",   label: "Target customer",   type: "longtext" },
  { key: "problem",          label: "Problem",           type: "longtext" },
  { key: "solution",         label: "Solution",          type: "longtext" },
  { key: "nextStep",         label: "Next step",         type: "longtext" },
  { key: "milestones",       label: "Milestones",        type: "longtext" },
];

export default function BankView({
  bank, isAdmin, isEditor, isSuperAdmin, isMobile,
  onMoveToDashboard, onSendToAssessment, onSendAllToAssessment, onImport, onUpdate, onDelete,
}) {
  const [search, setSearch] = useState("");
  const [sector, setSector] = useState("All");
  const [node, setNode]     = useState("All");
  const [sort, setSort]     = useState("name-asc");
  const [lanePages, setLanePages] = useState({});
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Esc closes the detail drawer.
  const closeDetail = () => { setSelected(null); setEditing(false); setConfirmDelete(false); };
  useEffect(() => {
    if (!selected) return;
    const onKey = (e) => { if (e.key === "Escape") closeDetail(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const sectors = useMemo(() => ["All", ...new Set(bank.map((idea) => (idea.sector || "").split("/")[0].trim()).filter(Boolean))], [bank]);
  const nodes   = useMemo(() => ["All", ...new Set(bank.map((idea) => (idea.ideaNode || "").trim()).filter(Boolean))].sort((a, b) => (a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b))), [bank]);

  const filtered = bank.filter((idea) => {
    const query = search.toLowerCase().trim();
    // Submitter details are searchable too — triage often starts from "who
    // sent this", and a name buried in a record you cannot search for is the
    // same as a name that was never captured.
    const haystack = [idea.name, idea.description, idea.valueProposition, idea.sector,
                      idea.ideaNode, idea.submitterName, idea.submitterEmail, idea.submitterTeam];
    return (!query || haystack.filter(Boolean).some((value) => value.toLowerCase().includes(query)))
      && (sector === "All" || (idea.sector || "").includes(sector))
      && (node === "All" || (idea.ideaNode || "").trim() === node);
  }).sort((a, b) => sort === "name-desc"
    ? String(b.name || "").localeCompare(String(a.name || ""))
    : sort === "newest"
      ? (b._creationTime || b.createdAt || 0) - (a._creationTime || a.createdAt || 0)
      : String(a.name || "").localeCompare(String(b.name || "")));
  useEffect(() => { setLanePages({}); }, [search, sector, node, sort]);
  /**
   * What the bulk send would actually act on.
   *
   * Anything already queued or already assessed is excluded, so pressing it
   * twice is harmless and the count on the button is the number of ideas that
   * will genuinely move — not a total that quietly includes work already done.
   */
  const sendableNow = useMemo(
    () => filtered.filter((idea) =>
      idea.assessmentStatus !== "queued" && idea.assessmentStatus !== "assessed"),
    [filtered],
  );

  const selectedIdea = selected && filtered.find((idea) => idea.id === selected.id) ? selected : null;
  const counts = Object.fromEntries(LANES.map((lane) => [lane.key, filtered.filter((idea) => normaliseResult(idea) === lane.key).length]));

  return (
    <div style={{ maxWidth: 1440, margin: "0 auto", padding: "28px 40px 56px" }}>
      <header style={{ display: "flex", gap: 20, justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", marginBottom: 22 }}>
        <div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 20, background: "var(--accentBg)", color: "var(--accent)", fontSize: 10, fontWeight: 800, letterSpacing: ".8px", textTransform: "uppercase" }}>
            <Icon name="lightbulb" size={14} /> Venture pipeline
          </div>
          <h1 className="font-display" style={{ margin: "10px 0 5px", fontSize: 32, letterSpacing: "-.8px", color: "var(--text)" }}>Idea Bank</h1>
          <p style={{ margin: 0, color: "var(--textMuted)", fontSize: 13.5, lineHeight: 1.55 }}>A decision-ready view of concepts progressing through incubation.</p>
        </div>
        {onImport && <ImportButton tab="bank" onImport={(data) => data.bank && onImport(data.bank)} label="Refresh ideas" />}
      </header>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 20 }}>
        {LANES.map((lane) => (
          <div key={lane.key} style={{ background: toneOf(lane).bg, borderRadius: 14, padding: "13px 15px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: toneOf(lane).fg }}>
              <Icon name={lane.icon} size={18} />
              <span style={{ fontSize: 22, fontWeight: 900 }}>{counts[lane.key]}</span>
            </div>
            <div style={{ color: toneOf(lane).fg, marginTop: 7, fontSize: 11, fontWeight: 800, letterSpacing: ".55px", textTransform: "uppercase" }}>{lane.label}</div>
          </div>
        ))}
      </section>

      <section style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: 12, borderRadius: 14, background: "var(--bgSub)", border: "1px solid var(--cardBorder)", marginBottom: 20 }}>
        <div style={{ position: "relative", minWidth: 220, flex: "1 1 260px" }}>
          <Icon name="search" size={17} style={{ position: "absolute", left: 12, top: 11, color: "var(--textDim)" }} />
          <input aria-label="Search idea bank" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search ideas, sectors or propositions" style={{ ...IS, paddingLeft: 38, margin: 0 }} />
        </div>
        <select aria-label="Filter ideas by sector" value={sector} onChange={(event) => setSector(event.target.value)} style={{ ...IS, width: "auto", margin: 0, cursor: "pointer" }}>
          {sectors.map((item) => <option key={item} value={item}>{item === "All" ? "All sectors" : item}</option>)}
        </select>
        {/* Idea node is the field that decides whether a submission is ours to
            progress at all, so it filters alongside sector rather than being
            buried in the detail drawer. */}
        <select aria-label="Filter ideas by idea node" value={node} onChange={(event) => setNode(event.target.value)} style={{ ...IS, width: "auto", margin: 0, cursor: "pointer" }}>
          {nodes.map((item) => <option key={item} value={item}>{item === "All" ? "All idea nodes" : item}</option>)}
        </select>
        <select aria-label="Sort ideas" value={sort} onChange={(event) => setSort(event.target.value)} style={{ ...IS, width: "auto", margin: 0, cursor: "pointer" }}>
          <option value="name-asc">Name A–Z</option>
          <option value="name-desc">Name Z–A</option>
          <option value="newest">Newest first</option>
        </select>
        <span style={{ color: "var(--textDim)", fontSize: 12, fontWeight: 700, padding: "0 6px" }}>{filtered.length} ideas</span>

        {/*
          Bulk send, scoped to what is on screen.

          It acts on the current filter rather than the whole bank, which is
          the point of having the filters: select a node, send that node's
          ideas. Sending all 117 regardless of what is being looked at would
          make the filters decorative and the button dangerous.
        */}
        {isEditor && onSendAllToAssessment && sendableNow.length > 0 && (
          <button
            type="button"
            onClick={async () => {
              const ok = await confirmDialog({
                title: `Send ${sendableNow.length} idea${sendableNow.length === 1 ? "" : "s"} to assessment?`,
                message: node === "All" && sector === "All" && !search
                  ? "This sends every idea in the bank that is not already queued or assessed."
                  : `This sends the ${sendableNow.length} shown under the current filters. Anything already queued or assessed is skipped.`,
                confirmLabel: "Send to assessment",
              });
              if (ok) onSendAllToAssessment(sendableNow);
            }}
            style={{ ...btn(true), fontSize: 12.5, padding: "7px 14px", marginLeft: "auto" }}
          >
            Send {sendableNow.length} to assessment
          </button>
        )}
      </section>

      {filtered.length === 0 ? (
        <div style={{ padding: "56px 24px", textAlign: "center", border: "1px dashed var(--inputBorder)", borderRadius: 16, color: "var(--textMuted)" }}>
          No ideas match these filters.
        </div>
      ) : (
        /*
         * auto-fill, not auto-fit.
         *
         * auto-fit collapses tracks that have no content, so on a narrow
         * screen the four lanes were squeezed into whatever fitted rather than
         * dropping to fewer columns cleanly. auto-fill keeps the track sizing
         * honest, and the wider floor stops a lane getting so narrow that a
         * two-word title needs three lines.
         */
        <section style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))",
          gap: 16, alignItems: "start",
        }}>
          {LANES.map((lane) => {
            const ideas = filtered.filter((idea) => normaliseResult(idea) === lane.key);
            const pageCount = Math.max(1, Math.ceil(ideas.length / PAGE_SIZE));
            const page = Math.min(lanePages[lane.key] || 0, pageCount - 1);
            const visibleIdeas = ideas.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
            return (
              // minWidth:0 for the same reason as the tile: without it the
              // lane inherits the widest thing inside it as a floor and the
              // 1fr track stops meaning anything.
              <div key={lane.key} style={{ background: toneOf(lane).bg, borderRadius: 16, padding: 12, minHeight: 180, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "3px 3px 12px" }}>
                  <span style={{ color: toneOf(lane).fg, fontSize: 12, fontWeight: 900 }}>{lane.label}</span>
                  <span style={{ color: toneOf(lane).fg, fontSize: 11, fontWeight: 800 }}>{ideas.length}</span>
                </div>
                <div style={{
                  display: "grid", gap: 10,
                  overflowX: "hidden",
                  paddingRight: 2,
                }}>
                  {visibleIdeas.map((idea) => <IdeaTile key={idea.id} idea={idea} lane={lane} selected={selectedIdea?.id === idea.id} onSelect={setSelected} />)}
                  {!ideas.length && <div style={{ fontSize: 12, color: "var(--textDim)", padding: "20px 10px", textAlign: "center" }}>No ideas in this lane</div>}
                </div>
                <Pagination
                  page={page}
                  pageCount={pageCount}
                  itemCount={ideas.length}
                  onPageChange={(nextPage) => setLanePages((previous) => ({ ...previous, [lane.key]: nextPage }))}
                />
              </div>
            );
          })}
        </section>
      )}

      {selectedIdea && (
        <>
          <div onClick={closeDetail} style={{ position: "fixed", inset: 0, background: "rgba(15,12,8,0.42)", backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)", zIndex: 400, animation: "bankFade .2s ease" }} />
          <aside role="dialog" aria-modal="true" style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: "min(560px,100vw)", background: "var(--card)", boxShadow: "-24px 0 60px rgba(0,0,0,0.28)", zIndex: 401, display: "flex", flexDirection: "column", animation: "bankSlide .3s cubic-bezier(0.22,1,0.36,1)" }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, padding: "20px 24px", borderBottom: "1px solid var(--cardBorder)", flexShrink: 0 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: "var(--accent)", letterSpacing: ".8px", textTransform: "uppercase", marginBottom: 5 }}>Idea brief</div>
                <h2 className="font-display" style={{ margin: 0, fontSize: 23, color: "var(--text)" }}>{selectedIdea.name || "Untitled idea"}</h2>
                <p style={{ margin: "5px 0 0", color: "var(--textMuted)", fontSize: 12.5 }}>{selectedIdea.sector || "Uncategorised"}{selectedIdea.lead ? ` · ${selectedIdea.lead}` : ""}</p>
              </div>
              <button type="button" onClick={closeDetail} style={{ ...btn(false, false, true), padding: "7px 9px" }} aria-label="Close idea brief"><Icon name="close" size={18} /></button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
          {/* Who sent this and on whose behalf. First, not last: these are the
              fields the decision to progress or discard is made on, and they
              were being captured and then never shown. */}
          {(selectedIdea.ideaNode || selectedIdea.submitterName || selectedIdea.submitterEmail
            || selectedIdea.submitterTeam || selectedIdea.submitterPhone) && (
            <div style={{
              display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 18,
              padding: "14px 16px", borderRadius: 12, background: "var(--bgSub)", marginBottom: 18,
            }}>
              <Detail label="Idea node" value={selectedIdea.ideaNode} accent />
              <Detail label="Origination" value={selectedIdea.origination} />
              <Detail label="Submitted by" value={selectedIdea.submitterName} />
              <Detail label="Email" value={selectedIdea.submitterEmail} />
              <Detail label="Team / group email" value={selectedIdea.submitterTeam} />
              <Detail label="Phone" value={selectedIdea.submitterPhone} />
              <Detail label="Source" value={selectedIdea.submissionType ? `Submitted via ${selectedIdea.submissionType}` : null} />
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 18 }}>
            <Detail label="Value proposition" value={selectedIdea.valueProposition || selectedIdea.description} />
            <Detail label="Target customer" value={selectedIdea.targetCustomer} />
            <Detail label="Next step" value={selectedIdea.nextStep} accent />
            <Detail label="Capital needed" value={selectedIdea.capitalNeeded ? fmt(selectedIdea.capitalNeeded) : null} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 18, marginTop: 18 }}>
            <Detail label="Problem" value={selectedIdea.problem} />
            <Detail label="Solution" value={selectedIdea.solution} />
            <Detail label="Similar solutions" value={selectedIdea.similarSolutions} />
            <Detail label="Go to market" value={selectedIdea.goToMarket} />
            <Detail label="Value drivers" value={selectedIdea.valueDrivers} />
            <Detail label="How it monetises" value={selectedIdea.expectedRevenue} />
          </div>

          {(selectedIdea.milestones || selectedIdea.regulatoryFlag) && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16, marginTop: 18, paddingTop: 18, borderTop: "1px solid var(--cardBorder)" }}>
            <Detail label="Current evidence / milestones" value={selectedIdea.milestones} />
            <Detail label="Regulatory consideration" value={selectedIdea.regulatoryFlag} />
          </div>}

          {/* The document this idea was parsed from, held in Convex storage.
              The extraction is a reading of it; being able to open the source
              is what makes the reading checkable. */}
          {selectedIdea.sourceFileUrl && (
            <div style={{ marginTop: 18, paddingTop: 18, borderTop: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: ".8px", textTransform: "uppercase", color: "var(--textDim)", marginBottom: 8 }}>
                Source document
              </div>
              <a href={selectedIdea.sourceFileUrl} target="_blank" rel="noreferrer"
                 style={{
                   display: "inline-flex", alignItems: "center", gap: 9, padding: "9px 12px",
                   borderRadius: 9, background: "var(--inputBg)", color: "var(--text)",
                   textDecoration: "none", fontSize: 12.5,
                 }}>
                <Icon name={/\.pdf$/i.test(selectedIdea.sourceFileName || "") ? "picture_as_pdf"
                  : /\.(pptx?|key)$/i.test(selectedIdea.sourceFileName || "") ? "slideshow" : "description"}
                  size={17} style={{ color: "#F97316" }} />
                {selectedIdea.sourceFileName || "Open the source document"}
              </a>
            </div>
          )}

          {/* Files from the submission form. Openable, which is the whole
              point — these used to be URLs inside a paragraph of notes. */}
          {selectedIdea.attachmentUrls?.length > 0 && (
            <div style={{ marginTop: 18, paddingTop: 18, borderTop: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: ".8px", textTransform: "uppercase", color: "var(--textDim)", marginBottom: 8 }}>
                Attachments
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {selectedIdea.attachmentUrls.map((url, i) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer"
                     style={{
                       display: "flex", alignItems: "center", gap: 9, padding: "9px 12px",
                       borderRadius: 9, background: "var(--inputBg)", color: "var(--text)",
                       textDecoration: "none", fontSize: 12.5,
                     }}>
                    <Icon name={/\.pdf($|\?)/i.test(url) ? "picture_as_pdf"
                      : /\.(pptx?|key)($|\?)/i.test(url) ? "slideshow"
                      : /\.(xlsx?|csv)($|\?)/i.test(url) ? "table"
                      : /\.(png|jpe?g|gif|webp)($|\?)/i.test(url) ? "image" : "attach_file"}
                      size={17} style={{ color: "#F97316", flexShrink: 0 }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {decodeURIComponent(url.split("/").pop().split("?")[0]) || `Attachment ${i + 1}`}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Everything the mapper could not claim, shown verbatim rather than
              discarded. A form question nobody wrote a rule for is still an
              answer somebody typed. */}
          {selectedIdea.additionalContext && (
            <div style={{ marginTop: 18, paddingTop: 18, borderTop: "1px solid var(--cardBorder)" }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: ".8px", textTransform: "uppercase", color: "var(--textDim)", marginBottom: 8 }}>
                Everything else from the form
              </div>
              <div style={{
                fontSize: 12.5, lineHeight: 1.75, color: "var(--textMuted)",
                whiteSpace: "pre-wrap", background: "var(--bgSub)",
                borderRadius: 10, padding: "12px 14px", wordBreak: "break-word",
              }}>
                {selectedIdea.additionalContext}
              </div>
            </div>
          )}
          {(isAdmin || isEditor) && (
            <div style={{ marginTop: 20, paddingTop: 18, borderTop: "1px solid var(--cardBorder)", display: "flex", gap: 8, flexWrap: "wrap" }}>
              {/*
                Assessment comes before the portfolio move, in reading order,
                because it is the step that comes first in the process. The
                previous drawer offered only "Move to portfolio", so the way to
                get something assessed was to put it in the portfolio first —
                which is the wrong way round and is what let unassessed items
                accumulate in the assessed book.
              */}
              {isEditor && onSendToAssessment && (() => {
                const result = normaliseResult(selectedIdea);
                const queued = selectedIdea.assessmentStatus === "queued";
                const declined = result === "declined";
                if (queued) {
                  return (
                    <span style={{
                      ...btn(false), cursor: "default", opacity: 0.75,
                      display: "inline-flex", alignItems: "center", gap: 7,
                    }}>
                      <Icon name="hourglass_top" size={15} /> In the assessment queue
                    </span>
                  );
                }
                return (
                  <button type="button" onClick={() => onSendToAssessment(selectedIdea)} style={btn(true)}>
                    {declined ? "Reopen for assessment" : "Send to assessment"}
                  </button>
                );
              })()}
              {isAdmin && (
                <button type="button" onClick={() => onMoveToDashboard(selectedIdea)} style={btn(false)}>
                  {normaliseResult(selectedIdea) === "passed" || normaliseResult(selectedIdea) === "reserved" ? "Send to investment committee" : "Move to portfolio"}
                </button>
              )}
              {isEditor && (
                <button type="button" onClick={() => setEditing((v) => !v)} style={btn(false)}>
                  {editing ? "Close editor" : "Edit idea"}
                </button>
              )}
              {isSuperAdmin && (
                confirmDelete ? (
                  <>
                    <span style={{ fontSize: 12.5, color: "var(--danger)", alignSelf: "center" }}>Delete this idea?</span>
                    <button type="button"
                      onClick={async () => { await onDelete?.(selectedIdea._id ?? selectedIdea.id); setConfirmDelete(false); setSelected(null); }}
                      style={{ ...btn(false), color: "var(--danger)", borderColor: "var(--danger)" }}>
                      Confirm
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(false)} style={btn(false)}>Cancel</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmDelete(true)} style={{ ...btn(false), color: "var(--danger)" }}>
                    Delete
                  </button>
                )
              )}
            </div>
          )}

          {editing && (
            <RecordForm
              embedded
              title={`Edit ${selectedIdea.name || "idea"}`}
              fields={IDEA_FIELDS}
              initial={selectedIdea}
              isMobile={isMobile}
              onCancel={() => setEditing(false)}
              onSave={async (payload) => { await onUpdate?.(selectedIdea._id ?? selectedIdea.id, payload); setEditing(false); }}
            />
          )}
            </div>
          </aside>
          <style>{`@keyframes bankFade{from{opacity:0}to{opacity:1}}@keyframes bankSlide{from{transform:translateX(100%)}to{transform:translateX(0)}}`}</style>
        </>
      )}
    </div>
  );
}

function Detail({ label, value, accent }) {
  if (!value) return null;
  return <div><div style={{ fontSize: 10, fontWeight: 800, letterSpacing: ".8px", textTransform: "uppercase", color: accent ? "var(--accent)" : "var(--textDim)", marginBottom: 5 }}>{label}</div><div style={{ fontSize: 13, lineHeight: 1.6, color: accent ? "var(--text)" : "var(--textMuted)" }}>{value}</div></div>;
}
