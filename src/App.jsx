import { useState, useEffect, useRef, useCallback } from "react";
import * as XLSX from "xlsx";
import { useQuery, useMutation } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";

// ── Vanta state helpers ───────────────────────────────────────────────────────
const VANTA_ONLY_FIELDS = ["rag","ragDriver","assessmentStatus","assessmentScore","burnRate","revenueMTD","source","daysInStage"];

function buildVantaState(portfolio) {
  const state = {};
  portfolio.forEach(p => {
    state[p.name] = {};
    VANTA_ONLY_FIELDS.forEach(f => { if (p[f] !== undefined) state[p.name][f] = p[f]; });
  });
  return state;
}

// ── Breakpoint hook ───────────────────────────────────────────────────────────
function useBreakpoint() {
  const [bp, setBp] = useState(() => window.innerWidth < 768 ? "mobile" : window.innerWidth < 1100 ? "tablet" : "desktop");
  useEffect(() => {
    const fn = () => setBp(window.innerWidth < 768 ? "mobile" : window.innerWidth < 1100 ? "tablet" : "desktop");
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);
  return bp;
}

// ── CONFIG ────────────────────────────────────────────────────────────────────
const ADMIN_PIN      = "trium2026";
const TRIASSESS_URL  = import.meta.env.VITE_TRIUMASSESS_URL || "";


// ── CRM DATA (placeholder — inactive) ────────────────────────────────────────
const CRM_CATEGORIES = [
  { name:"Venture Pipeline", weight:25, criteria:[
    { name:"Idea Pipeline Management",    weight:7,  desc:"Ability to capture, prioritise, stage, and track venture ideas from concept to incubation." },
    { name:"Idea Validation Workflow",    weight:7,  desc:"Support for hypothesis tracking, market validation, customer discovery, and go/no-go gates." },
    { name:"Stage-Gate / Funnel Visibility",weight:6,desc:"Define venture stages with movement rules and dashboards." },
    { name:"Deal / Opportunity Management",weight:5, desc:"Track partnerships, venture opportunities, inbound proposals, and strategic deals." },
  ]},
  { name:"Investment & Strategy", weight:20, criteria:[
    { name:"Investment Tracking",         weight:6,  desc:"Track internal investments, funding rounds, tranche releases, and capital deployment." },
    { name:"Portfolio Monitoring",        weight:5,  desc:"Track venture KPIs, milestones, risks, and progress across portfolio companies." },
    { name:"Strategic Planning Support",  weight:5,  desc:"Support for OKRs, strategic initiatives, venture objectives, and review cadence." },
    { name:"Scenario / Decision Support", weight:4,  desc:"Scorecards, investment memos, and decision workflows." },
  ]},
  { name:"Investor Relations", weight:20, criteria:[
    { name:"Investor Database",           weight:5,  desc:"Centralised investor and LP contact management with relationship history." },
    { name:"Investor Engagement Tracking",weight:5,  desc:"Track meetings, touchpoints, fundraising discussions, and follow-ups." },
    { name:"Investor Reporting",          weight:5,  desc:"Periodic updates, reporting packs, and segmented LP communications." },
    { name:"Fundraising Pipeline",        weight:5,  desc:"Visibility into capital raise pipeline, stage, probability, and next actions." },
  ]},
  { name:"Fund Accounting", weight:4, criteria:[
    { name:"Capital Call & Distribution", weight:2,  desc:"Manage capital calls, LP commitments, distributions, and financial reporting." },
    { name:"Fund Performance Tracking",   weight:2,  desc:"Track fund-level metrics: NAV, IRR, capital calls, distributions." },
  ]},
  { name:"Integration & Data", weight:9, criteria:[
    { name:"API / Integration Capability",weight:4,  desc:"Ability to integrate with email, calendar, and other internal tools." },
    { name:"Third-Party Ecosystem",       weight:3,  desc:"Available integrations for Outlook, Calendar, BI, and finance tools." },
    { name:"Data Structure Flexibility",  weight:2,  desc:"Customisable to Trium and portfolio company brand and workflows." },
  ]},
  { name:"Usability", weight:4, criteria:[
    { name:"Ease of Use",                 weight:3,  desc:"Simple UI, fast adoption, desktop notifications, minimal admin burden." },
    { name:"Mobile / Remote Access",      weight:1,  desc:"Quality of mobile access and remote usability." },
  ]},
  { name:"Security & Compliance", weight:5, criteria:[
    { name:"Security Controls",           weight:3,  desc:"Encryption, roles/permissions, SSO, audit trails, data privacy." },
    { name:"Compliance",                  weight:2,  desc:"Support for NDPC and relevant enterprise compliance expectations." },
  ]},
  { name:"Implementation & Support", weight:6, criteria:[
    { name:"Implementation Effort",       weight:3,  desc:"Ease and speed of deployment, migration, and configuration." },
    { name:"Vendor Support & Training",   weight:3,  desc:"Responsiveness, onboarding, training, help centre, and customer success." },
  ]},
  { name:"Cost", weight:5, criteria:[
    { name:"Licensing Cost",              weight:3,  desc:"Subscription cost relative to expected value." },
    { name:"Implementation / Customisation Cost",weight:2,desc:"One-time setup, migration, and customisation cost." },
  ]},
  { name:"Vendor Strength", weight:2, criteria:[
    { name:"Market Reputation",           weight:1,  desc:"Track record, references, and credibility in relevant sectors." },
    { name:"Product Roadmap",             weight:1,  desc:"Evidence of continued innovation and roadmap fit." },
  ]},
];

// ── STAGE / STYLE CONSTANTS ───────────────────────────────────────────────────
const STAGES = ["Idea","Pretotype","MVP","Venture/Platform (Built)","Venture/Platform (Invested)"];
const STAGE_META = {
  "Idea":                        { short:"Idea",     color:"#7F77DD", lightBg:"#EEEDFE", lightText:"#3C3489", darkBg:"#1e0a3c", darkText:"#c4b5fd" },
  "Pretotype":                   { short:"Pretotype",color:"#BA7517", lightBg:"#FAEEDA", lightText:"#633806", darkBg:"#1c1509", darkText:"#fbbf24" },
  "MVP":                         { short:"MVP",      color:"#1D9E75", lightBg:"#E1F5EE", lightText:"#085041", darkBg:"#052e16", darkText:"#34d399" },
  "Venture/Platform (Built)":    { short:"Venture",  color:"#185FA5", lightBg:"#E6F1FB", lightText:"#0C447C", darkBg:"#0c1a2e", darkText:"#38bdf8" },
  "Venture/Platform (Invested)": { short:"Invested", color:"#534AB7", lightBg:"#EEEDFE", lightText:"#3C3489", darkBg:"#1e0a3c", darkText:"#a78bfa" },
  "Sunsetted":                   { short:"Sunsetted",color:"#888780", lightBg:"#F1EFE8", lightText:"#5F5E5A", darkBg:"#111827", darkText:"#9ca3af" },
};
const RAG_META = {
  Green:{ dot:"#1D9E75", lightBg:"#E1F5EE", lightText:"#085041", darkBg:"#052e16", darkText:"#34d399" },
  Amber:{ dot:"#BA7517", lightBg:"#FAEEDA", lightText:"#633806", darkBg:"#1c1509", darkText:"#fbbf24" },
  Red:  { dot:"#E24B4A", lightBg:"#FCEBEB", lightText:"#791F1F", darkBg:"#1c0a0a", darkText:"#f87171" },
};

// ── HELPERS ───────────────────────────────────────────────────────────────────
const fmt = (n) => { if (!n||n===0||n==="N/A") return "—"; if (n>=1e9) return `₦${(n/1e9).toFixed(1)}bn`; if (n>=1e6) return `₦${(n/1e6).toFixed(1)}m`; if (n>=1e3) return `₦${(n/1e3).toFixed(0)}k`; return `₦${n}`; };
const daysDue = (d) => d ? Math.ceil((new Date(d)-new Date())/86400000) : null;
const isOverdue = (d) => d && new Date(d) < new Date();
const LS = { get:(k)=>{ try{const v=localStorage.getItem(k);return v?JSON.parse(v):null;}catch{return null;} }, set:(k,v)=>{ try{localStorage.setItem(k,JSON.stringify(v));}catch{} } };
const newAudit = (field,oldVal,newVal,ideaId) => ({ id:Date.now(), timestamp:new Date().toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}), field, oldVal:String(oldVal||"").slice(0,80), newVal:String(newVal||"").slice(0,80), ideaId });

async function callClaude(prompt, maxTokens=1200) {
  const res = await fetch("/api/claude",{ method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ model:"claude-sonnet-4-20250514", max_tokens:maxTokens, messages:[{role:"user",content:prompt}] }) });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message||"API error");
  return data.content?.map(b=>b.text||"").join("")||"";
}
function parseJSON(t) { const c=t.replace(/```json|```/g,"").trim(); try{return JSON.parse(c);}catch{const m=c.match(/[\[{][\s\S]*[\]}]/);if(m)return JSON.parse(m[0]);throw new Error("Parse error");} }

function healthScore(p) {
  const active=p.filter(x=>x.phase?.toLowerCase()!=="sunsetted");
  const advanced=active.filter(x=>["MVP","Venture/Platform (Built)","Venture/Platform (Invested)"].includes(x.stage));
  const pretotypes=active.filter(x=>x.stage==="Pretotype");
  const deployed=active.filter(x=>x.capitalDeployed>0);
  const sectors=new Set(active.map(x=>(x.sector||"").split("/")[0].trim()));
  let s=Math.round((advanced.length/Math.max(active.length,1))*35);
  s+=Math.min(25,pretotypes.length*5);
  s+=Math.round((deployed.length/Math.max(active.length,1))*20);
  s+=Math.min(10,sectors.size*1.5);
  s+=10;
  return Math.min(100,Math.round(s));
}

// ── THEME HOOK ────────────────────────────────────────────────────────────────
function useTheme() {
  const [theme,setTheme]=useState(()=>LS.get("vanta_theme")||"light");
  useEffect(()=>{ document.documentElement.setAttribute("data-theme",theme); LS.set("vanta_theme",theme); },[theme]);
  return { dark:theme==="dark", toggle:()=>setTheme(t=>t==="dark"?"light":"dark") };
}

// ── STYLE HELPERS ─────────────────────────────────────────────────────────────
const card   = { background:"var(--card)", border:"1px solid var(--cardBorder)", borderRadius:14, padding:"26px 28px", boxShadow:"var(--cardShadow)" };
const cardSm = { ...card, borderRadius:10, padding:"18px 20px" };
const lbl    = { fontSize:11, fontWeight:700, color:"var(--textMuted)", marginBottom:8, display:"block", letterSpacing:"1px", textTransform:"uppercase" };
const IS     = { width:"100%", background:"var(--inputBg)", border:"1px solid var(--cardBorder)", borderRadius:8, padding:"10px 14px", fontSize:15, color:"var(--text)", fontFamily:"inherit", outline:"none", resize:"vertical", transition:"border-color 0.15s, box-shadow 0.15s" };
const btn = (primary,danger) => ({
  background: danger?"var(--redBg)":primary?"var(--accent)":"var(--inputBg)",
  color: danger?"var(--red)":primary?"#fff":"var(--textMuted)",
  border: "none",
  borderRadius:8, padding:primary?"10px 20px":"9px 18px", fontSize:14, fontWeight:700, cursor:"pointer", fontFamily:"inherit", letterSpacing: primary?"0.3px":"0",
});

// ── UI PRIMITIVES ─────────────────────────────────────────────────────────────
function StageBadge({stage,dark}) {
  const m=STAGE_META[stage]||STAGE_META["Sunsetted"];
  return <span style={{background:dark?m.darkBg:m.lightBg,color:dark?m.darkText:m.lightText,fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20,display:"inline-block"}}>{m.short}</span>;
}
function RagBadge({rag,dark}) {
  const r=RAG_META[rag]||RAG_META["Amber"];
  return <span style={{background:dark?r.darkBg:r.lightBg,color:dark?r.darkText:r.lightText,fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20,display:"inline-block"}}>{rag||"—"}</span>;
}
function RatingDots({rating}) {
  return <span style={{display:"inline-flex",gap:3}}>{[1,2,3,4,5].map(i=><span key={i} style={{width:7,height:7,borderRadius:"50%",display:"inline-block",background:i<=(rating||0)?"var(--gold)":"var(--cardBorder)"}}/>)}</span>;
}
function AssessmentBadge({status,score}) {
  if (status==="assessed"&&score) return <span style={{background:"var(--tealBg)",color:"var(--teal)",fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:20}}>Assessed · {score}</span>;
  if (status==="awaiting") return <span style={{background:"var(--goldBg)",color:"var(--gold)",fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:20}}>⏳ Awaiting Assessment</span>;
  return <span style={{background:"var(--inputBg)",color:"var(--textMuted)",fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:20}}>Not assessed</span>;
}

function StatCard({label,value,sub,color}) {
  return <div style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"18px 20px",textAlign:"center"}}>
    <div style={{fontSize:12,fontWeight:600,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase",marginBottom:8}}>{label}</div>
    <div style={{fontSize:28,fontWeight:700,color:color||"var(--text)",lineHeight:1}}>{value}</div>
    {sub&&<div style={{fontSize:13,color:"var(--textMuted)",marginTop:6}}>{sub}</div>}
  </div>;
}

function EditableCell({value,onChange,type="text",options,isAdmin}) {
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState(value||"");
  if (!isAdmin) return <span style={{fontSize:14,color:"var(--text)"}}>{value||"—"}</span>;
  if (!editing) return <span onClick={()=>{setDraft(value||"");setEditing(true);}} style={{cursor:"pointer",fontSize:14,color:"var(--text)",borderBottom:"1px dashed var(--cardBorder)"}}>
    {value||<em style={{color:"var(--textMuted)"}}>click to edit</em>}
  </span>;
  return <span style={{display:"inline-flex",gap:6,alignItems:"center"}}>
    {options?<select value={draft} onChange={e=>setDraft(e.target.value)} style={{...IS,width:"auto",padding:"4px 8px",fontSize:13}}>
      {options.map(o=><option key={o} value={o}>{o}</option>)}
    </select>:<input value={draft} onChange={e=>setDraft(e.target.value)} type={type} style={{...IS,width:160,padding:"4px 8px",fontSize:13,resize:"none"}} autoFocus/>}
    <button onClick={()=>{onChange(draft);setEditing(false);}} style={{...btn(true),padding:"3px 10px",fontSize:12}}>✓</button>
    <button onClick={()=>setEditing(false)} style={{...btn(false),padding:"3px 8px",fontSize:12,opacity:0.6}}>✕</button>
  </span>;
}

// ── ORIGINATION CHART ────────────────────────────────────────────────────────
function OriginationChart({ portfolio, compact = false }) {
  const SEGMENTS = [
    { key:"venture",  label:"Venture", color:"#185FA5", test: p => p.stage?.includes("Venture") || p.stage?.includes("Platform") },
    { key:"mvp",      label:"MVP",     color:"#1D9E75", test: p => p.stage === "MVP" },
    { key:"pretotype",label:"Pretotype",color:"#BA7517",test: p => p.stage === "Pretotype" },
    { key:"idea",     label:"Idea",    color:"#7F77DD", test: p => p.stage === "Idea" },
    { key:"sunsetted",label:"Sunsetted",color:"#888780",test: p => p.stage === "Sunsetted" },
  ];

  const channels = [...new Set(portfolio.map(p => p.origination).filter(Boolean))];
  const rows = channels.map(ch => {
    const items = portfolio.filter(p => p.origination === ch);
    const counts = {};
    SEGMENTS.forEach(s => { counts[s.key] = items.filter(s.test).length; });
    return { ch, counts, total: items.length };
  }).filter(r => r.total > 0).sort((a, b) => b.total - a.total);

  if (rows.length === 0) return null;
  const maxTotal = Math.max(...rows.map(r => r.total));
  const barH = compact ? 22 : 28;
  const gap   = compact ? 10 : 14;

  return (
    <div>
      {/* Legend */}
      <div style={{ display:"flex", gap:14, flexWrap:"wrap", marginBottom:compact?10:14 }}>
        {SEGMENTS.filter(s => rows.some(r => r.counts[s.key] > 0)).map(s => (
          <div key={s.key} style={{ display:"flex", alignItems:"center", gap:5, fontSize:compact?11:12, color:"var(--textMuted)" }}>
            <div style={{ width:10, height:10, borderRadius:2, background:s.color }}/>
            {s.label}
          </div>
        ))}
      </div>

      {/* Bars */}
      <div style={{ display:"grid", gap:gap }}>
        {rows.map(r => (
          <div key={r.ch}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:4 }}>
              <span style={{ fontSize:compact?11:13, fontWeight:600, color:"var(--text)" }}>{r.ch}</span>
              <span style={{ fontSize:compact?10:12, color:"var(--textMuted)" }}>{r.total} initiative{r.total !== 1 ? "s" : ""}</span>
            </div>
            {/* Stacked bar */}
            <div style={{ display:"flex", height:barH, borderRadius:6, overflow:"hidden", background:"var(--inputBg)", width:"100%" }}>
              {SEGMENTS.map(s => {
                const count = r.counts[s.key];
                if (!count) return null;
                const pct = (count / maxTotal) * 100;
                return (
                  <div key={s.key} title={`${s.label}: ${count}`}
                    style={{ width:`${pct}%`, background:s.color, display:"flex", alignItems:"center", justifyContent:"center", minWidth: count > 0 ? 20 : 0, transition:"width 0.3s" }}>
                    {count > 0 && pct > 5 && (
                      <span style={{ fontSize:compact?9:11, fontWeight:700, color:"#fff" }}>{count}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Total row */}
      {!compact && (
        <div style={{ marginTop:14, paddingTop:10, borderTop:"1px solid var(--cardBorder)", display:"flex", gap:16, flexWrap:"wrap" }}>
          {SEGMENTS.filter(s => rows.some(r => r.counts[s.key] > 0)).map(s => {
            const total = rows.reduce((sum, r) => sum + r.counts[s.key], 0);
            const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
            return (
              <div key={s.key} style={{ fontSize:12, color:"var(--textMuted)" }}>
                <span style={{ fontWeight:700, color:s.color }}>{total}</span> {s.label}
                <span style={{ fontSize:11, marginLeft:4 }}>({Math.round((total/grandTotal)*100)}%)</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── DASHBOARD ─────────────────────────────────────────────────────────────────
const PIPELINE_PHASE_META = {
  "Awaiting Review": { color:"#BA7517", bg:"rgba(186,117,23,0.12)", text:"#BA7517" },
  "Passed":          { color:"#1D9E75", bg:"rgba(29,158,117,0.12)", text:"#1D9E75" },
  "Declined":        { color:"#E24B4A", bg:"rgba(226,75,74,0.12)",  text:"#E24B4A" },
  "Reserved":        { color:"#7F77DD", bg:"rgba(127,119,221,0.12)",text:"#7F77DD" },
};

function Dashboard({portfolio,bank,dark,decisions,actions,onSelectIdea,onNav,onImport,isMobile,bp,isAdmin,onDeleteItem,onMoveToBank}) {
  const isTablet = bp === "tablet";
  const [fStage,setFStage]   = useState("All");
  const [fLead,setFLead]     = useState("All");
  const [fRag,setFRag]       = useState("All");
  const [sortBy,setSortBy]   = useState("default");
  const [showSunset,setShowSunset] = useState(true);
  const [search,setSearch]   = useState("");
  const [showManager, setShowManager] = useState(false);
  const [mgrSelected, setMgrSelected] = useState(new Set());

  const bankList = bank || [];
  const isSunset = p => p.phase?.toLowerCase()==="sunsetted";
  const active   = portfolio.filter(p=>!isSunset(p));
  const totalDep = portfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);
  const totalNeed= portfolio.reduce((s,p)=>s+(p.capitalNeeded||0),0);
  const ventureCount = portfolio.filter(p=>p.stage?.includes("Venture")||p.stage?.includes("Platform")).length;
  const leads = ["All",...new Set(portfolio.map(p=>p.lead).filter(Boolean))];

  // Normalise bank phases into exactly 4 canonical buckets
  const normBankPhase = (phase) => {
    const p = (phase || "").toLowerCase().trim();
    if (p === "passed") return "Passed";
    if (p === "declined") return "Declined";
    if (p === "reserved" || p === "passed - reserve") return "Reserved";
    return "Awaiting Review";
  };
  const pipelineByPhase = ["Awaiting Review","Passed","Declined","Reserved"]
    .map(ph => ({ phase:ph, count:bankList.filter(b=>normBankPhase(b.phase)===ph).length, meta:PIPELINE_PHASE_META[ph] }))
    .filter(({count}) => count > 0);

  const filtered = portfolio.filter(p=>{
    if (!showSunset && isSunset(p)) return false;
    const q=search.toLowerCase();
    return (!q||p.name.toLowerCase().includes(q)||(p.description||"").toLowerCase().includes(q))
      &&(fStage==="All"||p.stage===fStage)
      &&(fLead==="All"||p.lead===fLead)
      &&(fRag==="All"||p.rag===fRag);
  });

  const sortedFiltered = [...filtered].sort((a,b)=>{
    if(sortBy==="name")    return a.name.localeCompare(b.name);
    if(sortBy==="capital") return (b.capitalDeployed||0)-(a.capitalDeployed||0);
    if(sortBy==="rating")  return (b.rating||0)-(a.rating||0);
    return 0;
  });

  // Group by stage
  const byStage = STAGES.map(stage=>({
    stage, meta:STAGE_META[stage],
    ideas: sortedFiltered.filter(p=>p.stage===stage),
  })).filter(g=>g.ideas.length>0);

  const stageFinancials = STAGES.map(s=>({
    stage:s, meta:STAGE_META[s],
    count:   portfolio.filter(p=>p.stage===s).length,
    activeCount: portfolio.filter(p=>p.stage===s&&!isSunset(p)).length,
    deployed:portfolio.filter(p=>p.stage===s).reduce((t,p)=>t+(p.capitalDeployed||0),0),
    needed:  portfolio.filter(p=>p.stage===s).reduce((t,p)=>t+(p.capitalNeeded||0),0),
  })).filter(s=>s.count>0);

  // Brief description helper — short tagline from valueProposition or description
  const tagline = p => {
    const raw = p.valueProposition || p.description || "";
    if (!raw) return "";
    const first = raw.split(/[.;\n]/)[0].trim();
    return first.slice(0, 50) + (first.length > 50 ? "…" : "");
  };

  return <div>
    {/* Header */}
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16,flexWrap:"wrap",gap:12}}>
      <div>
        <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px"}}>Portfolio Dashboard</div>
        <div style={{fontSize:13,color:"var(--textMuted)",marginTop:2}}>Trium Limited · {new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"long",year:"numeric"})}</div>
      </div>
      {onImport&&<ImportButton tab="portfolio" onImport={onImport} label="Refresh Portfolio"/>}
    </div>

    {/* Portfolio Manager modal */}
    {showManager && (
      <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",zIndex:500,display:"flex",alignItems:"center",justifyContent:"center",padding:20}} onClick={e=>{if(e.target===e.currentTarget){setShowManager(false);setMgrSelected(new Set());}}}>
        <div style={{background:"var(--card)",borderRadius:16,width:"100%",maxWidth:720,maxHeight:"82vh",display:"flex",flexDirection:"column",overflow:"hidden",boxShadow:"0 8px 48px rgba(0,0,0,0.4)"}}>
          <div style={{padding:"18px 24px",borderBottom:"1px solid var(--cardBorder)",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}>
            <div>
              <div style={{fontWeight:700,fontSize:16}}>Active Portfolio — {portfolio.length} items</div>
              <div style={{fontSize:12,color:"var(--textMuted)",marginTop:2}}>Select items to move to bank or permanently delete</div>
            </div>
            <button onClick={()=>{setShowManager(false);setMgrSelected(new Set());}} style={{background:"none",border:"none",fontSize:18,cursor:"pointer",color:"var(--textMuted)",lineHeight:1}}>✕</button>
          </div>
          <div style={{overflowY:"auto",flex:1}}>
            {portfolio.map(p=>(
              <div key={p.id} style={{display:"flex",alignItems:"center",gap:12,padding:"11px 24px",borderBottom:"1px solid var(--cardBorder)",background:mgrSelected.has(p.id)?"var(--inputBg)":"transparent"}}>
                <input type="checkbox" checked={mgrSelected.has(p.id)} onChange={e=>{setMgrSelected(prev=>{const s=new Set(prev);e.target.checked?s.add(p.id):s.delete(p.id);return s;});}} style={{width:15,height:15,cursor:"pointer",flexShrink:0}}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:600,fontSize:14,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{p.name}</div>
                  <div style={{fontSize:12,color:"var(--textMuted)",marginTop:1}}>
                    Stage: <b>{p.stage||"—"}</b> · Phase: <b>{p.phase||"—"}</b> · Tab: <b>{p.portfolioTab||"active"}</b>
                  </div>
                </div>
                <div style={{display:"flex",gap:6,flexShrink:0}}>
                  <button onClick={()=>onMoveToBank(p)} style={{...btn(false),fontSize:12,padding:"4px 12px"}}>→ Bank</button>
                  <button onClick={()=>{if(window.confirm("Permanently delete '"+p.name+"'?"))onDeleteItem(p._id||p.id);}} style={{...btn(false,true),fontSize:12,padding:"4px 12px"}}>Delete</button>
                </div>
              </div>
            ))}
          </div>
          {mgrSelected.size>0&&(
            <div style={{padding:"14px 24px",borderTop:"1px solid var(--cardBorder)",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
              <span style={{fontSize:13,fontWeight:600,color:"var(--text)"}}>{mgrSelected.size} selected</span>
              <button onClick={()=>{[...mgrSelected].forEach(id=>{const p=portfolio.find(x=>x.id===id);if(p)onMoveToBank(p);});setMgrSelected(new Set());}} style={{...btn(false),fontSize:13}}>Move all to Bank</button>
              <button onClick={()=>{if(window.confirm("Permanently delete "+mgrSelected.size+" items?")){[...mgrSelected].forEach(id=>onDeleteItem(id));setMgrSelected(new Set());setShowManager(false);}}} style={{...btn(false,true),fontSize:13}}>Delete selected</button>
            </div>
          )}
        </div>
      </div>
    )}

    {/* Stat cards */}
    <div style={{display:"grid",gridTemplateColumns:isMobile?"repeat(2,1fr)":"repeat(5,minmax(0,1fr))",gap:10,marginBottom:12}}>
      {[
        ["Active Portfolio",   portfolio.length, active.length+" active · "+(portfolio.length-active.length)+" sunsetted","var(--text)", isAdmin],
        ["Idea Bank",          bankList.length,  bankList.length+" ideas in pipeline","var(--gold)", false],
        ["Ventures",           ventureCount,     "Built & invested",             "var(--accent)", false],
        ["Capital Deployed",   fmt(totalDep),    "Lifetime",                     "var(--accent)", false],
        ["Capital Pipeline",   fmt(totalNeed),   "Target raise",                 "var(--gold)", false],
      ].map(([label,value,sub,color,clickable])=>(
        <div key={label} onClick={clickable?()=>setShowManager(true):undefined}
          style={{background:"var(--card)",border:`1px solid ${clickable?"var(--accent)":"var(--cardBorder)"}`,borderRadius:10,padding:"11px 13px",cursor:clickable?"pointer":"default",transition:"box-shadow 0.15s"}}
          onMouseEnter={e=>{if(clickable)e.currentTarget.style.boxShadow="0 2px 12px rgba(37,99,235,0.18)";}}
          onMouseLeave={e=>{e.currentTarget.style.boxShadow="none";}}>
          <div style={{fontSize:10,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.5px",textTransform:"uppercase",marginBottom:4}}>{label}{clickable&&<span style={{fontSize:10,color:"var(--accent)",marginLeft:6}}>Manage →</span>}</div>
          <div style={{fontSize:19,fontWeight:700,color,lineHeight:1.1}}>{value}</div>
          <div style={{fontSize:11,color:"var(--textDim)",marginTop:2}}>{sub}</div>
        </div>
      ))}
    </div>

    {/* Idea Bank — section header, no box */}
    {bankList.length > 0 && (
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"8px 0 10px",borderBottom:"1px solid var(--cardBorder)",marginBottom:14,flexWrap:"wrap",gap:8}}>
        <div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}>
          <span style={{fontSize:11,fontWeight:700,color:"var(--textMuted)",letterSpacing:"1px",textTransform:"uppercase"}}>Idea Bank</span>
          <span style={{fontSize:13,fontWeight:700,color:"var(--text)"}}>{bankList.length} initiatives</span>
          <span style={{width:1,height:14,background:"var(--cardBorder)",display:"inline-block"}}/>
          {pipelineByPhase.map(({phase,count,meta})=>(
            <span key={phase} style={{display:"flex",alignItems:"center",gap:4,fontSize:12}}>
              <span style={{width:7,height:7,borderRadius:"50%",background:meta.color,flexShrink:0,display:"inline-block"}}/>
              <span style={{color:"var(--textMuted)"}}>{phase}</span>
              <span style={{fontWeight:700,color:"var(--text)"}}>{count}</span>
            </span>
          ))}
        </div>
        <button onClick={()=>onNav("bank_view")} style={{fontSize:11,color:"var(--accent)",background:"none",border:"none",cursor:"pointer",fontWeight:600,padding:0}}>View Idea Bank →</button>
      </div>
    )}

    {/* Stage distribution — compact */}
    <div style={{...card,marginBottom:12,padding:"10px 14px"}}>
      <div style={{display:"flex",height:6,borderRadius:3,overflow:"hidden",gap:1,marginBottom:6}}>
        {STAGES.map(s=>{const c=portfolio.filter(p=>p.stage===s).length;const pct=(c/portfolio.length)*100;const m=STAGE_META[s];return pct>0?<div key={s} title={s+": "+c} style={{width:pct+"%",background:m.color}}/>:null;})}
      </div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        {stageFinancials.map(({stage,meta,count,deployed})=>(
          <div key={stage} style={{display:"flex",alignItems:"center",gap:4,fontSize:11}}>
            <div style={{width:6,height:6,borderRadius:"50%",background:meta.color,flexShrink:0}}/>
            <span style={{color:"var(--textMuted)"}}>{meta.short}</span>
            <span style={{fontWeight:700,color:"var(--text)"}}>{count}</span>
            {deployed>0&&<span style={{color:"var(--accent)"}}>· {fmt(deployed)}</span>}
          </div>
        ))}
      </div>
    </div>

    {/* Filters */}
    <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap",alignItems:"center"}}>
      <input style={{...IS,width:180,resize:"none",padding:"5px 10px",fontSize:12}} placeholder="Search…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select value={fStage} onChange={e=>setFStage(e.target.value)} style={{...IS,width:"auto",fontSize:12,cursor:"pointer",resize:"none",padding:"5px 10px"}}>
        <option value="All">All stages</option>
        {STAGES.map(s=><option key={s} value={s}>{STAGE_META[s]?.short||s}</option>)}
      </select>
      <select value={fLead} onChange={e=>setFLead(e.target.value)} style={{...IS,width:"auto",fontSize:12,cursor:"pointer",resize:"none",padding:"5px 10px"}}>
        {leads.map(l=><option key={l} value={l}>{l==="All"?"All leads":l}</option>)}
      </select>
      <select value={fRag} onChange={e=>setFRag(e.target.value)} style={{...IS,width:"auto",fontSize:12,cursor:"pointer",resize:"none",padding:"5px 10px"}}>
        {["All","Green","Amber","Red"].map(r=><option key={r} value={r}>{r==="All"?"All RAG":r}</option>)}
      </select>
      <select value={sortBy} onChange={e=>setSortBy(e.target.value)} style={{...IS,width:"auto",fontSize:12,cursor:"pointer",resize:"none",padding:"5px 10px"}}>
        <option value="default">Default</option><option value="name">Name A–Z</option>
        <option value="capital">Capital ↓</option><option value="rating">Rating ↓</option>
      </select>
      <button onClick={()=>setShowSunset(s=>!s)} style={{...btn(showSunset),fontSize:12,padding:"5px 12px"}}>{showSunset?"Hide sunsetted":"Show sunsetted"}</button>
      {(search||fStage!=="All"||fLead!=="All"||fRag!=="All")&&<button onClick={()=>{setSearch("");setFStage("All");setFLead("All");setFRag("All");}} style={{...btn(false),fontSize:12,padding:"4px 10px",opacity:0.6}}>Clear</button>}
      <span style={{fontSize:12,color:"var(--textMuted)",marginLeft:"auto"}}>{filtered.length} initiatives</span>
    </div>

    {/* Empty state */}
    {filtered.length===0&&<div style={{textAlign:"center",padding:"60px 20px"}}>
      <div style={{fontSize:36,marginBottom:14,opacity:0.3}}>◈</div>
      <div style={{fontSize:18,fontWeight:700,marginBottom:8,color:"var(--text)"}}>
        {portfolio.length===0?"No initiatives yet":"No initiatives match your filters"}
      </div>
      <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:24}}>
        {portfolio.length===0
          ?"Start by submitting your first idea through Idea Intake."
          :"Try adjusting your filters or search term."}
      </div>
      {portfolio.length===0
        ?<button onClick={()=>onNav("intake")} style={{...btn(true),fontSize:14,padding:"10px 24px"}}>+ Add your first idea</button>
        :<button onClick={()=>{setSearch("");setFStage("All");setFLead("All");setFRag("All");}} style={{...btn(false),fontSize:14,padding:"10px 24px"}}>Clear all filters</button>}
    </div>}

    {/* Initiatives — one column per stage, all side by side */}
    {filtered.length>0&&<div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":isTablet?"repeat("+Math.min(byStage.length,2)+",minmax(0,1fr))":"repeat("+byStage.length+",minmax(0,1fr))",gap:10,marginBottom:16,alignItems:"start"}}>
      {STAGES.map(stage=>{
        const meta  = STAGE_META[stage];
        const ideas = sortedFiltered.filter(p=>p.stage===stage);
        if (ideas.length===0) return null;
        return <div key={stage}>
          {/* Stage column header */}
          <div style={{background:meta.color,borderRadius:"9px 9px 0 0",padding:"9px 12px"}}>
            <div style={{fontSize:13,fontWeight:700,color:"#fff"}}>{meta.short}</div>
            <div style={{fontSize:10,color:"rgba(255,255,255,0.7)",marginTop:1}}>
              {ideas.filter(p=>!isSunset(p)).length} active
              {ideas.filter(p=>isSunset(p)).length>0?" · "+ideas.filter(p=>isSunset(p)).length+" sunsetted":""}
            </div>
          </div>
          {/* Initiative rows */}
          <div style={{border:"1px solid var(--cardBorder)",borderTop:"none",borderRadius:"0 0 9px 9px",overflow:"hidden"}}>
            {ideas.map((idea,idx)=>{
              const r      = RAG_META[idea.rag]||RAG_META["Amber"];
              const sunset = isSunset(idea);
              const tag    = tagline(idea);
              return <div key={idea.id}
                onClick={()=>onSelectIdea(idea)}
                style={{padding:"14px 16px",borderBottom:idx<ideas.length-1?"1px solid var(--cardBorder)":"none",
                  cursor:"pointer",opacity:sunset?0.5:1,
                  borderLeft:"3px solid "+meta.color,background:"var(--card)"}}
                onMouseEnter={e=>e.currentTarget.style.background="var(--inputBg)"}
                onMouseLeave={e=>e.currentTarget.style.background="var(--card)"}>
                {/* Name — inline tagline + RAG dot */}
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,marginBottom:8}}>
                  <div style={{fontSize:14,lineHeight:1.4,flex:1,overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"}}>
                    <span style={{fontWeight:700,color:"var(--text)"}}>{idea.name}</span>
                    {tag&&<span style={{color:"var(--textMuted)",fontWeight:400}}> — {tag}</span>}
                  </div>
                  <div style={{width:8,height:8,borderRadius:"50%",background:r.dot,flexShrink:0}}/>
                </div>
                {/* Phase + lead tags */}
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
                  {idea.phase&&<span style={{fontSize:11,fontWeight:600,background:"var(--inputBg)",color:"var(--textMuted)",padding:"2px 9px",borderRadius:20}}>{idea.phase}</span>}
                  {sunset&&<span style={{fontSize:11,fontWeight:700,background:"#F1EFE8",color:"#888780",padding:"2px 9px",borderRadius:20}}>Sunsetted</span>}
                  {idea.lead&&<span style={{fontSize:11,color:"var(--textMuted)"}}>Lead: {idea.lead}</span>}
                  {idea.capitalDeployed>0&&<span style={{fontSize:11,fontWeight:700,color:"var(--accent)",marginLeft:"auto"}}>{fmt(idea.capitalDeployed)}</span>}
                </div>
                {/* Update + Next update */}
                {idea.milestones&&<div style={{fontSize:13,color:"var(--textMuted)",marginBottom:6,lineHeight:1.5}}>
                  <span style={{fontWeight:700,color:"var(--text)"}}>Update: </span>{idea.milestones.slice(0,90)}{idea.milestones.length>90?"…":""}
                </div>}
                {idea.nextStep&&<div style={{fontSize:13,color:"var(--accent)",lineHeight:1.5}}>
                  <span style={{fontWeight:700}}>Next: </span>{idea.nextStep.slice(0,75)}{idea.nextStep.length>75?"…":""}
                </div>}
              </div>;
            })}
          </div>
        </div>;
      })}
    </div>}


    {/* Financial summary — BELOW initiatives */}
    <div style={{...card,padding:"11px 14px"}}>
      <div style={{fontWeight:700,fontSize:13,marginBottom:10}}>Financial summary by stage</div>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
        <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
          {["Stage","Total","Active","Deployed","Needed","Gap"].map(h=>(
            <th key={h} style={{padding:"5px 10px",textAlign:"left",fontSize:10,fontWeight:700,color:"var(--textMuted)",textTransform:"uppercase",letterSpacing:"0.4px"}}>{h}</th>
          ))}
        </tr></thead>
        <tbody>
          {stageFinancials.map(({stage,meta,count,activeCount,deployed,needed})=>(
            <tr key={stage} style={{borderBottom:"1px solid var(--cardBorder)"}}>
              <td style={{padding:"6px 10px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><div style={{width:7,height:7,borderRadius:"50%",background:meta.color}}/><span style={{fontWeight:600}}>{meta.short}</span></div></td>
              <td style={{padding:"6px 10px",fontWeight:700}}>{count}</td>
              <td style={{padding:"6px 10px",color:"var(--teal)"}}>{activeCount}</td>
              <td style={{padding:"6px 10px",color:"var(--accent)",fontWeight:600}}>{deployed>0?fmt(deployed):"—"}</td>
              <td style={{padding:"6px 10px",color:"var(--gold)",fontWeight:600}}>{needed>0?fmt(needed):"—"}</td>
              <td style={{padding:"6px 10px",color:"var(--textMuted)"}}>{needed>deployed&&needed>0?fmt(needed-deployed):"—"}</td>
            </tr>
          ))}
          <tr style={{borderTop:"2px solid var(--cardBorder)",fontWeight:700}}>
            <td style={{padding:"7px 10px"}}>Total</td>
            <td style={{padding:"7px 10px"}}>{portfolio.length}</td>
            <td style={{padding:"7px 10px",color:"var(--teal)"}}>{active.length}</td>
            <td style={{padding:"7px 10px",color:"var(--accent)"}}>{fmt(totalDep)}</td>
            <td style={{padding:"7px 10px",color:"var(--gold)"}}>{fmt(totalNeed)}</td>
            <td style={{padding:"7px 10px",color:"var(--textMuted)"}}>{totalNeed>totalDep?fmt(totalNeed-totalDep):"—"}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>;
}


// ── PER-TAB IMPORT BUTTON ─────────────────────────────────────────────────────
function ImportButton({ tab, onImport, label }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const doImport = async () => {
    setLoading(true); setStatus("");
    try {
      const res = await fetch(`/api/state?tab=${tab}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      onImport(data);
      const count = data.portfolio?.length || data.bank?.length || data.services?.length || 0;
      setStatus(`✓ ${count} items loaded`);
      setTimeout(() => setStatus(""), 3000);
    } catch(e) { setStatus("✕ " + e.message); }
    setLoading(false);
  };
  return (
    <div style={{display:"flex",alignItems:"center",gap:8}}>
      <button onClick={doImport} disabled={loading}
        style={{...btn(false),fontSize:12,padding:"6px 14px",color:"var(--accent)",border:"1px solid var(--accent)40"}}>
        {loading ? "Loading…" : `↻ ${label || "Refresh from Sheet"}`}
      </button>
      {status && <span style={{fontSize:12,color:status.startsWith("✓")?"var(--teal)":"var(--red)"}}>{status}</span>}
    </div>
  );
}

// ── BANK VIEW ────────────────────────────────────────────────────────────────
function BankView({bank,isAdmin,onMoveToDashboard,onImport}) {
  const [search,setSearch]=useState("");
  const [fSector,setFSector]=useState("All");
  const [expanded,setExpanded]=useState(null);
  const sectors=["All",...new Set(bank.map(p=>(p.sector||"").split("/")[0].trim()).filter(Boolean))];
  const filtered=bank.filter(p=>{
    const q=search.toLowerCase();
    return (!q||p.name.toLowerCase().includes(q)||(p.description||"").toLowerCase().includes(q)||(p.sector||"").toLowerCase().includes(q))
      &&(fSector==="All"||(p.sector||"").includes(fSector));
  });
  return <div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:18,flexWrap:"wrap",gap:12}}>
      <div>
        <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px"}}>Idea Bank</div>
        <div style={{fontSize:13,color:"var(--textMuted)",marginTop:3}}>{bank.length} ideas in reserve — loaded from Bank tab in Google Sheets</div>
      </div>
      <ImportButton tab="bank" onImport={d=>{if(d.bank)onImport(d.bank);}} label="Refresh Bank"/>
    </div>
    <div style={{display:"flex",gap:8,marginBottom:16,flexWrap:"wrap"}}>
      <input style={{...IS,width:220,resize:"none"}} placeholder="Search ideas…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select value={fSector} onChange={e=>setFSector(e.target.value)} style={{...IS,width:"auto",cursor:"pointer",resize:"none"}}>
        {sectors.map(o=><option key={o} value={o}>{o==="All"?"All sectors":o}</option>)}
      </select>
      <span style={{fontSize:12,color:"var(--textMuted)",alignSelf:"center",marginLeft:"auto"}}>{filtered.length} results</span>
    </div>
    <div style={{display:"grid",gap:12}}>
      {filtered.map(b=>{
        const isExp=expanded===b.id;
        return <div key={b.id} style={{...card,borderLeft:"3px solid var(--purple)",cursor:"pointer"}} onClick={()=>setExpanded(isExp?null:b.id)}>
          {/* Header row */}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
            <div>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:3}}>
                <span style={{fontWeight:700,fontSize:15}}>{b.name}</span>
                {b.phase&&<span style={{fontSize:10,fontWeight:600,background:"var(--inputBg)",color:"var(--textMuted)",padding:"1px 8px",borderRadius:20}}>{b.phase}</span>}
              </div>
              <div style={{fontSize:12,color:"var(--textMuted)"}}>{b.sector}</div>
            </div>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              {b.origination&&<span style={{fontSize:11,color:"var(--textMuted)",background:"var(--inputBg)",padding:"2px 9px",borderRadius:20}}>{b.origination}</span>}
              <span style={{fontSize:11,color:"var(--textMuted)"}}>{isExp?"▲":"▼"}</span>
            </div>
          </div>
          {/* Always visible — tagline */}
          <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.5,marginBottom:isExp?10:0}}>
            {(b.valueProposition||b.description||"").slice(0,120)}{(b.valueProposition||b.description||"").length>120?"…":""}
          </div>
          {/* Expanded full details */}
          {isExp&&<div style={{borderTop:"1px solid var(--cardBorder)",paddingTop:14,marginTop:8}}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12,marginBottom:12}}>
              {[["Lead",b.lead],["Inception Year",b.inceptionYear],["Rating",b.rating?b.rating+"/5":"—"],
                ["Capital Needed",b.capitalNeeded?fmt(b.capitalNeeded):"—"],["Capital Source",b.capitalSource],
                ["Origination",b.origination]].filter(([,v])=>v).map(([l,v])=>(
                <div key={l}><div style={lbl}>{l}</div><div style={{fontSize:13}}>{v}</div></div>
              ))}
            </div>
            {b.description&&<div style={{marginBottom:10}}><div style={lbl}>Problem Statement</div><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{b.description}</div></div>}
            {b.valueProposition&&<div style={{marginBottom:10}}><div style={lbl}>Value Proposition</div><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{b.valueProposition}</div></div>}
            {b.targetCustomer&&<div style={{marginBottom:10}}><div style={lbl}>Target Customer</div><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{b.targetCustomer}</div></div>}
            {b.expectedRevenue&&<div style={{marginBottom:10}}><div style={lbl}>Expected Path to Value</div><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{b.expectedRevenue}</div></div>}
            {b.strategicPartnerDependency&&<div style={{marginBottom:10}}><div style={lbl}>Strategic Partner Dependency</div><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{b.strategicPartnerDependency}</div></div>}
            {b.regulatoryFlag&&<div style={{marginBottom:10,padding:"8px 12px",background:"var(--goldBg)",borderRadius:7}}><div style={{...lbl,color:"var(--gold)"}}>Regulatory / Compliance Flag</div><div style={{fontSize:13,color:"var(--gold)"}}>{b.regulatoryFlag}</div></div>}
            {(b.milestones||b.nextStep)&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginBottom:12}}>
              {b.milestones&&<div><div style={lbl}>Milestones</div><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.5}}>{b.milestones}</div></div>}
              {b.nextStep&&<div><div style={{...lbl,color:"var(--accent)"}}>Next Step</div><div style={{fontSize:13,color:"var(--accent)",lineHeight:1.5}}>{b.nextStep}</div></div>}
            </div>}
            {isAdmin&&<button onClick={e=>{e.stopPropagation();onMoveToDashboard(b);}}
              style={{...btn(true),fontSize:13,padding:"7px 18px",marginTop:6}}>
              Move to Portfolio →
            </button>}
          </div>}
        </div>;
      })}
      {filtered.length===0&&<div style={{fontSize:14,color:"var(--textMuted)",padding:"20px 0",textAlign:"center"}}>No ideas match your filters</div>}
    </div>
  </div>;
}


// ── INITIATIVE PROFILE ────────────────────────────────────────────────────────
function InitiativeProfile({idea,dark,isAdmin,isMobile,onBack,onUpdate,onHide,onMoveToBank,onEdit,auditLog,onAssess}) {
  const [promoting,setPromoting]=useState(false);
  const [demoting,setDemoting]=useState(false);
  const [confirmRemove,setConfirmRemove]=useState(false);
  const [sending,setSending]=useState(false);
  const [sendStatus,setSendStatus]=useState({err:"",ok:""});
  const m=STAGE_META[idea.stage]||STAGE_META["Sunsetted"];
  const idx=STAGES.indexOf(idea.stage);
  const nextStage=idx>=0&&idx<STAGES.length-1?STAGES[idx+1]:null;
  const prevStage=idx>0?STAGES[idx-1]:null;
  const ideaAudit=auditLog.filter(e=>e.ideaId===idea.id).slice(-5).reverse();

  const upd=(field)=>(val)=>onUpdate(idea.id,{[field]:val},field,idea[field],val);

  const sendToTriumAssess=async()=>{
    setSending(true);setSendStatus({err:"",ok:""});
    try{
      const res=await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idea})});
      const data=await res.json();
      if (!res.ok) throw new Error(data.error||"Failed");
      onUpdate(idea.id,{assessmentStatus:"awaiting"},"assessmentStatus",idea.assessmentStatus,"awaiting");
      setSendStatus({err:"",ok:"✓ Sent to TriumAssess — assessors will see it in the dropdown."});
    }catch(e){setSendStatus({err:"Failed: "+e.message,ok:""});}
    setSending(false);
  };

  return <div>
    <button onClick={onBack} style={{...btn(false),marginBottom:20,fontSize:13}}>← Back to repository</button>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:22,flexWrap:"wrap",gap:12}}>
      <div>
        <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:8,flexWrap:"wrap"}}>
          <StageBadge stage={idea.stage} dark={dark}/>
          <span style={{fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20,border:`1px solid ${idea.phase==="Live"?"var(--teal)":"var(--gold)"}`,color:idea.phase==="Live"?"var(--teal)":"var(--gold)"}}>{idea.phase||"—"}</span>
          <AssessmentBadge status={idea.assessmentStatus} score={idea.assessmentScore}/>
          {idea.source==="external"&&<span style={{background:"var(--purpleBg)",color:"var(--purple)",fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20}}>External idea</span>}
        </div>
        <div style={{fontSize:22,fontWeight:900,letterSpacing:"-0.3px",marginBottom:4}}>{idea.fullName||idea.name}</div>
        <div style={{fontSize:14,color:"var(--textMuted)"}}>{idea.sector} · {idea.origination} · Est. {idea.inceptionYear}</div>
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        {isAdmin&&<button onClick={onEdit} style={{...btn(true),fontSize:13}}>✎ Edit all fields</button>}
        {isAdmin&&nextStage&&<button onClick={()=>setPromoting(true)} style={{...btn(false),fontSize:13}}>Promote to {STAGE_META[nextStage]?.short} →</button>}
          {isAdmin&&prevStage&&<button onClick={()=>setDemoting(true)} style={{...btn(false),fontSize:13}}>← Demote to {STAGE_META[prevStage]?.short}</button>}
          {isAdmin&&onMoveToBank&&<button onClick={()=>onMoveToBank(idea)} style={{...btn(false),fontSize:13,color:"var(--purple)",border:"1px solid var(--purple)40"}}>Move to Bank</button>}
          {isAdmin&&<button onClick={()=>setConfirmRemove(true)} style={{...btn(false,true),fontSize:13}}>Remove</button>}
        {isAdmin&&idea.assessmentStatus!=="awaiting"&&<button onClick={sendToTriumAssess} disabled={sending} style={{...btn(false),fontSize:13,color:"var(--teal)",border:"1px solid var(--teal)40"}}>{sending?"Sending…":"Send to TriumAssess ↗"}</button>}
      </div>
    </div>

    {promoting&&<div style={{...card,marginBottom:18,background:dark?m.darkBg:m.lightBg,border:`1px solid ${m.color}40`}}>
      <div style={{fontSize:15,fontWeight:700,marginBottom:6}}>Promote {idea.name} to {nextStage}?</div>
      <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:12}}>Ensure all phase gate requirements are met before promoting.</div>
      <div style={{display:"flex",gap:8}}>
        <button onClick={()=>{upd("stage")(nextStage);setPromoting(false);}} style={{...btn(true),fontSize:14}}>Confirm</button>
        <button onClick={()=>setPromoting(false)} style={{...btn(false),fontSize:14}}>Cancel</button>
      </div>
    </div>}
    {demoting&&prevStage&&<div style={{...card,marginBottom:18,background:"var(--goldBg)",border:"1px solid var(--gold)40"}}>
      <div style={{fontSize:15,fontWeight:700,marginBottom:6,color:"var(--gold)"}}>Demote {idea.name} to {STAGE_META[prevStage]?.short}?</div>
      <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:12}}>This moves the initiative back one stage. Confirm this is intentional.</div>
      <div style={{display:"flex",gap:8}}>
        <button onClick={()=>{upd("stage")(prevStage);setDemoting(false);}} style={{...btn(false),fontSize:14,color:"var(--gold)",border:"1px solid var(--gold)"}}>Confirm Demote</button>
        <button onClick={()=>setDemoting(false)} style={{...btn(false),fontSize:14}}>Cancel</button>
      </div>
    </div>}
    {confirmRemove&&<div style={{...card,marginBottom:18,background:"var(--redBg)",border:"1px solid var(--red)40"}}>
      <div style={{fontSize:15,fontWeight:700,marginBottom:6,color:"var(--red)"}}>Remove {idea.name} from Vanta?</div>
      <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:12}}>This hides the initiative from Vanta. The row in Google Sheets is preserved.</div>
      <div style={{display:"flex",gap:8}}>
        <button onClick={()=>{onHide&&onHide(idea);setConfirmRemove(false);}} style={{...btn(false,true),fontSize:14}}>Yes, remove</button>
        <button onClick={()=>setConfirmRemove(false)} style={{...btn(false),fontSize:14}}>Cancel</button>
      </div>
    </div>}

    {sendStatus.ok&&<div style={{fontSize:13,color:"var(--teal)",background:"var(--tealBg)",padding:"10px 14px",borderRadius:8,marginBottom:14}}>{sendStatus.ok}</div>}
    {sendStatus.err&&<div style={{fontSize:13,color:"var(--red)",background:"var(--redBg)",padding:"10px 14px",borderRadius:8,marginBottom:14}}>{sendStatus.err}</div>}

    <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"minmax(0,2fr) minmax(0,1fr)",gap:16}}>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:16,fontSize:16}}>Core Details</div>
          <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:14}}>
            {[["lead","Lead"],["origination","Origination"],["inceptionYear","Inception Year"],["sector","Sector"],["targetCustomer","Target Customer"],["expectedRevenue","Expected Revenue"]].map(([f,l])=>(
              <div key={f}><span style={lbl}>{l}</span><EditableCell value={idea[f]||""} onChange={upd(f)} isAdmin={isAdmin}/></div>
            ))}
          </div>
        </div>
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:12,fontSize:16}}>Description</div>
          <div style={{fontSize:15,color:"var(--textMuted)",lineHeight:1.8}}>{idea.description||"—"}</div>
        </div>
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:14,fontSize:16}}>Progress & Next Steps</div>
          <div style={{marginBottom:14}}><span style={lbl}>Current Milestones</span><EditableCell value={idea.milestones||""} onChange={upd("milestones")} isAdmin={isAdmin}/></div>
          <span style={lbl}>Next Step</span><EditableCell value={idea.nextStep||""} onChange={upd("nextStep")} isAdmin={isAdmin}/>
        </div>
        {ideaAudit.length>0&&<div style={card}>
          <div style={{fontWeight:700,marginBottom:12,fontSize:16}}>Audit Trail</div>
          {ideaAudit.map((e,i)=><div key={i} style={{fontSize:12,color:"var(--textMuted)",padding:"5px 0",borderBottom:"1px solid var(--cardBorder)"}}>
            <span style={{fontWeight:600,color:"var(--text)"}}>{e.field}</span> changed to "<span style={{color:"var(--accent)"}}>{e.newVal.slice(0,40)}</span>" · {e.timestamp}
          </div>)}
        </div>}
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:14,fontSize:16}}>Financials</div>
          <div style={{marginBottom:12}}><span style={lbl}>Capital Deployed (₦)</span><EditableCell value={idea.capitalDeployed>0?String(idea.capitalDeployed):""} onChange={v=>upd("capitalDeployed")(parseFloat(v)||0)} type="number" isAdmin={isAdmin}/></div>
          <div style={{marginBottom:12}}><span style={lbl}>Monthly Burn (₦)</span><EditableCell value={idea.burnRate?String(idea.burnRate):""} onChange={v=>upd("burnRate")(parseFloat(v)||null)} type="number" isAdmin={isAdmin}/></div>
          <div><span style={lbl}>Revenue MTD (₦000)</span><EditableCell value={idea.revenueMTD?String(idea.revenueMTD):""} onChange={v=>upd("revenueMTD")(parseFloat(v)||null)} type="number" isAdmin={isAdmin}/></div>
          {idea.burnRate>0&&idea.capitalDeployed>0&&<div style={{marginTop:10,padding:"8px 11px",background:"var(--accentBg)",borderRadius:7,fontSize:13,color:"var(--accent)"}}>Runway: ~{Math.round(idea.capitalDeployed/idea.burnRate)} months at current burn</div>}
        </div>
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:14,fontSize:16}}>Status</div>
          <div style={{marginBottom:12}}><span style={lbl}>RAG Status</span><EditableCell value={idea.rag||"Amber"} onChange={upd("rag")} options={["Green","Amber","Red"]} isAdmin={isAdmin}/></div>
          <div style={{marginBottom:12}}><span style={lbl}>RAG Driver</span><EditableCell value={idea.ragDriver||""} onChange={upd("ragDriver")} options={["Product","Tech","GTM","People","Legal/Regulatory","Other"]} isAdmin={isAdmin}/></div>
          <div style={{marginBottom:12}}><span style={lbl}>Phase</span><EditableCell value={idea.phase||""} onChange={upd("phase")} options={["IC","In-development","Live","Sunsetted","Reserved","Awaiting Review"]} isAdmin={isAdmin}/></div>
          <div>
            <span style={lbl}>Internal Rating</span>
            {isAdmin?<div style={{display:"flex",gap:8,marginTop:4}}>
              {[1,2,3,4,5].map(i=><div key={i} onClick={()=>upd("rating")(i)} style={{width:30,height:30,borderRadius:"50%",background:i<=(idea.rating||0)?"var(--gold)":"var(--inputBg)",border:`1px solid ${i<=(idea.rating||0)?"var(--gold)":"var(--cardBorder)"}`,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,color:i<=(idea.rating||0)?"#fff":"var(--textMuted)",fontWeight:600}}>{i}</div>)}
            </div>:<RatingDots rating={idea.rating}/>}
          </div>
        </div>
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:12,fontSize:16}}>Assessment</div>
          <div style={{marginBottom:10}}><span style={lbl}>Assessment Status</span>
            {isAdmin?<EditableCell value={idea.assessmentStatus||"not_assessed"} onChange={upd("assessmentStatus")} options={["not_assessed","awaiting","assessed"]} isAdmin={isAdmin}/>:<AssessmentBadge status={idea.assessmentStatus} score={idea.assessmentScore}/>}
          </div>
          <div style={{marginBottom:12}}><span style={lbl}>Assessment Score</span>
            {isAdmin?<EditableCell value={idea.assessmentScore?String(idea.assessmentScore):""} onChange={v=>upd("assessmentScore")(v?parseFloat(v):null)} type="number" isAdmin={isAdmin}/>:<span style={{fontSize:14}}>{idea.assessmentScore||"—"}</span>}
          </div>
          <button onClick={onAssess} style={{display:"block",width:"100%",padding:"9px 12px",background:"var(--accentBg)",border:"none",borderRadius:8,fontSize:13,color:"var(--accent)",fontWeight:600,textAlign:"center",cursor:"pointer",fontFamily:"inherit"}}>◈ Assess in TriumAssess →</button>
        </div>
      </div>
    </div>
  </div>;
}

// ── INTAKE ────────────────────────────────────────────────────────────────────
function Intake({onAdd}) {
  const IDEA_NODES   = ["Trium Internal","Access Holdings","Coronation Group","OSAPT","External Submission","Ecosystem Referral","Other"];
  const CATEGORIES   = ["Financial Services","Healthcare","Agriculture","Education","Logistics & Supply Chain","Real Estate","Technology","Energy","Retail & Commerce","Insurance","Other"];
  const VALUE_DRIVERS= ["Revenue Generation","Cost Reduction","Customer Acquisition","Market Expansion","Financial Inclusion","Digital Transformation","Strategic Partnership","Innovation","Social Impact","Regulatory Compliance"];

  const EMPTY = { submitterName:"",submissionType:"",ideaNode:"",ideaName:"",ideaDescription:"",category:"",problem:"",solution:"",similarSolutions:"",targetCustomer:"",goToMarket:"",valueDrivers:[],monetization:"",additionalDetails:"" };
  const [form,   setForm]   = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [file,   setFile]   = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [extractErr, setExtractErr] = useState("");
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const fileRef = useRef();

  const sf = (k) => (e) => { setForm(f=>({...f,[k]:e.target.value})); setErrors(er=>({...er,[k]:""})); };
  const charLeft = (k) => 2000 - (form[k]||"").length;

  const REQUIRED = ["submitterName","submissionType","ideaNode","ideaName","ideaDescription","category","problem","solution","similarSolutions","targetCustomer","goToMarket","monetization"];

  // Claude extraction prompt (for both text content and file)
  const EXTRACT_PROMPT = (content) => `Extract structured information from this business idea submission. Reply ONLY with a JSON object using these exact keys:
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
Content:\n${content.slice(0,5000)}`;

  const applyExtracted = (raw) => {
    const d = parseJSON(raw);
    setForm(f => ({
      ...f,
      ideaName:        d.ideaName        || f.ideaName,
      ideaDescription: d.ideaDescription || f.ideaDescription,
      category:        CATEGORIES.includes(d.category) ? d.category : (f.category || ""),
      problem:         d.problem         || f.problem,
      solution:        d.solution        || f.solution,
      similarSolutions:d.similarSolutions|| f.similarSolutions,
      targetCustomer:  d.targetCustomer  || f.targetCustomer,
      goToMarket:      d.goToMarket      || f.goToMarket,
      monetization:    d.monetization    || f.monetization,
      additionalDetails:d.additionalDetails||f.additionalDetails,
    }));
    setErrors({});
  };

  const handleFile = async (f) => {
    if (!f) return;
    setFile(f); setExtractErr(""); setExtracting(true);
    try {
      const isPDF = f.type==="application/pdf" || f.name.endsWith(".pdf");
      if (isPDF) {
        const ab  = await f.arrayBuffer();
        const b64 = btoa(String.fromCharCode(...new Uint8Array(ab)));
        const res = await fetch("/api/claude",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:1500,messages:[{role:"user",content:[
            {type:"document",source:{type:"base64",media_type:"application/pdf",data:b64}},
            {type:"text",text:EXTRACT_PROMPT("")}
          ]}]})});
        const data = await res.json();
        if (data.error) throw new Error(data.error.message||"Extraction failed");
        applyExtracted(data.content?.map(b=>b.text||"").join("")||"");
      } else {
        const text = await f.text();
        applyExtracted(await callClaude(EXTRACT_PROMPT(text)));
      }
    } catch(e) { setExtractErr("Could not extract from file: "+e.message); }
    setExtracting(false);
  };

  const validate = () => {
    const errs = {};
    REQUIRED.forEach(k => { if (!form[k]?.trim()) errs[k] = "This field is required."; });
    if (!form.valueDrivers.length) errs.valueDrivers = "Select at least one value driver.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (sendNow) => {
    if (!validate()) { window.scrollTo({top:0,behavior:"smooth"}); return; }
    const idea = {
      id:"ext_"+Date.now(),
      name:form.ideaName, fullName:form.ideaName,
      origination:form.ideaNode,
      lead:form.submitterName,
      submissionType:form.submissionType,
      inceptionYear:new Date().getFullYear(),
      stage:"Idea", phase:"Awaiting Review", rating:null, capitalDeployed:0,
      sector:form.category,
      description:form.ideaDescription,
      targetCustomer:form.targetCustomer,
      expectedRevenue:form.monetization,
      solution:form.solution,
      similarSolutions:form.similarSolutions,
      goToMarket:form.goToMarket,
      valueDrivers:form.valueDrivers.join(", "),
      additionalContext:form.additionalDetails,
      problem:form.problem,
      milestones:"Submitted via Idea Intake", nextStep:"Review and assess in TriumAssess",
      source:"external", rag:"Amber", burnRate:null, runway:null, revenueMTD:null,
      assessmentStatus: sendNow?"awaiting":"not_assessed", assessmentScore:null,
    };
    onAdd(idea);
    setSaving(true);
    try {
      await fetch("/api/state",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"addToBank",item:idea})});
      if (sendNow) {
        const res = await fetch("/api/sheets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idea,target:"bank"})});
        const data = await res.json();
        if (!res.ok) throw new Error(data.error||"Failed");
        setSaveMsg("✓ Idea saved to Bank tab in Google Sheets and queued for TriumAssess.");
      } else {
        setSaveMsg("✓ Idea saved to Bank tab in Google Sheets.");
      }
    } catch(e) { setSaveMsg("Added locally — sheet sync failed: "+e.message); }
    setSaving(false);
    setSaved(true);
    setForm(EMPTY); setFile(null); setErrors({});
  };

  const Field = ({k, label, hint, required=true, type="textarea", options=null}) => {
    const hasErr = !!errors[k];
    return (
      <div style={{marginBottom:24}}>
        <div style={{display:"flex",alignItems:"baseline",gap:6,marginBottom:4}}>
          <label style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>{label}</label>
          {required&&<span style={{fontSize:12,color:"var(--red)",fontWeight:700}}>*</span>}
        </div>
        {required&&<div style={{fontSize:11,color:"var(--textMuted)",marginBottom:2}}>Required</div>}
        {hint&&<div style={{fontSize:12,color:"var(--textMuted)",marginBottom:6,lineHeight:1.5}}>{hint}</div>}
        {type==="input"&&(
          <input value={form[k]||""} onChange={sf(k)} style={{...IS,borderColor:hasErr?"var(--red)":undefined}}/>
        )}
        {type==="select"&&(
          <select value={form[k]||""} onChange={sf(k)} style={{...IS,cursor:"pointer",borderColor:hasErr?"var(--red)":undefined}}>
            <option value="">Please select one.</option>
            {options.map(o=><option key={o} value={o}>{o}</option>)}
          </select>
        )}
        {type==="textarea"&&(
          <div style={{position:"relative"}}>
            <textarea value={form[k]||""} onChange={sf(k)} maxLength={2000}
              style={{...IS,minHeight:90,lineHeight:1.65,borderColor:hasErr?"var(--red)":undefined}}/>
            <div style={{fontSize:11,color:"var(--textDim)",textAlign:"right",marginTop:2}}>
              {(form[k]||"").length}/2000
            </div>
          </div>
        )}
        {hasErr&&<div style={{fontSize:12,color:"var(--red)",marginTop:4}}>{errors[k]}</div>}
      </div>
    );
  };

  if (saved) return (
    <div>
      <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Idea Intake</div>
      <div style={{...card,marginTop:20,padding:"32px",textAlign:"center"}}>
        <div style={{fontSize:32,marginBottom:12}}>✓</div>
        <div style={{fontSize:18,fontWeight:700,color:"var(--teal)",marginBottom:8}}>Idea submitted successfully</div>
        <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:24,lineHeight:1.6}}>{saveMsg}</div>
        <button onClick={()=>setSaved(false)} style={{...btn(true),fontSize:14}}>Submit another idea</button>
      </div>
    </div>
  );

  return (
    <div style={{maxWidth:720}}>
      <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Idea Intake</div>
      <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:28}}>Submit a new idea into the Trium venture pipeline. All fields marked * are required.</div>

      <div style={card}>
        <Field k="submitterName" type="input" label="Your Name"
          hint="All great ideas have originators. Tell us your name." />

        {/* Individual or Team */}
        <div style={{marginBottom:24}}>
          <div style={{display:"flex",alignItems:"baseline",gap:6,marginBottom:4}}>
            <label style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Are you submitting as an Individual or a Team?</label>
            <span style={{fontSize:12,color:"var(--red)",fontWeight:700}}>*</span>
          </div>
          <div style={{fontSize:11,color:"var(--textMuted)",marginBottom:6}}>Required</div>
          <div style={{fontSize:12,color:"var(--textMuted)",marginBottom:8}}>Please indicate whether you're an Individual or Team.</div>
          <div style={{display:"flex",gap:20}}>
            {["Individual","Team"].map(opt=>(
              <label key={opt} style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",fontSize:14,color:"var(--text)"}}>
                <input type="radio" name="submissionType" value={opt} checked={form.submissionType===opt}
                  onChange={()=>{setForm(f=>({...f,submissionType:opt}));setErrors(er=>({...er,submissionType:""}));}}
                  style={{accentColor:"var(--accent)",width:16,height:16}}/>
                {opt}
              </label>
            ))}
          </div>
          {errors.submissionType&&<div style={{fontSize:12,color:"var(--red)",marginTop:4}}>{errors.submissionType}</div>}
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
          hint="List the relevant customer segment(s) — middle class, SMEs, large corporates, etc. — and how they will derive value when your idea is implemented." />

        <Field k="goToMarket" label="How will we go to market with this idea?"
          hint="Outline the channel(s) through which the solution will be accessed — agents, branches, digital, partnerships, etc." />

        {/* Value drivers multi-select */}
        <div style={{marginBottom:24}}>
          <div style={{display:"flex",alignItems:"baseline",gap:6,marginBottom:4}}>
            <label style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>What are the main value drivers for our ecosystem from this idea?</label>
            <span style={{fontSize:12,color:"var(--red)",fontWeight:700}}>*</span>
          </div>
          <div style={{fontSize:11,color:"var(--textMuted)",marginBottom:6}}>Required</div>
          <div style={{fontSize:12,color:"var(--textMuted)",marginBottom:10}}>Please select all that apply.</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:8}}>
            {VALUE_DRIVERS.map(d=>(
              <label key={d} style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",fontSize:13,color:"var(--text)",padding:"6px 10px",borderRadius:6,background:form.valueDrivers.includes(d)?"var(--accentBg)":"var(--inputBg)",border:`1px solid ${form.valueDrivers.includes(d)?"var(--accent)":"var(--cardBorder)"}`}}>
                <input type="checkbox" checked={form.valueDrivers.includes(d)}
                  onChange={()=>{
                    setForm(f=>({...f,valueDrivers:f.valueDrivers.includes(d)?f.valueDrivers.filter(x=>x!==d):[...f.valueDrivers,d]}));
                    setErrors(er=>({...er,valueDrivers:""}));
                  }}
                  style={{accentColor:"var(--accent)",width:14,height:14}}/>
                {d}
              </label>
            ))}
          </div>
          {errors.valueDrivers&&<div style={{fontSize:12,color:"var(--red)",marginTop:6}}>{errors.valueDrivers}</div>}
        </div>

        <Field k="monetization" label="How will we monetize this solution?"
          hint="Describe how your idea will generate revenue or create value for each participating entity and partner organization." />

        <Field k="additionalDetails" required={false} label="Any additional details you'd like to share?"
          hint="Please provide additional details if any." />

        {/* File upload */}
        <div style={{marginBottom:24}}>
          <label style={{fontSize:14,fontWeight:700,color:"var(--text)",display:"block",marginBottom:4}}>Upload file</label>
          <div style={{fontSize:12,color:"var(--textMuted)",marginBottom:10}}>Upload a document with relevant details. Claude will read it and pre-fill the form fields above.</div>
          <div style={{border:`2px dashed var(--cardBorder)`,borderRadius:10,padding:"20px",textAlign:"center",cursor:"pointer",background:"var(--inputBg)"}}
            onClick={()=>fileRef.current?.click()}>
            {extracting?(
              <div style={{fontSize:13,color:"var(--accent)"}}>Reading document and filling form…</div>
            ):file?(
              <div>
                <div style={{fontSize:13,fontWeight:600,color:"var(--text)",marginBottom:4}}>{file.name}</div>
                <div style={{fontSize:12,color:"var(--teal)"}}>✓ Form pre-filled from document. Review fields above.</div>
              </div>
            ):(
              <div>
                <div style={{fontSize:13,fontWeight:600,color:"var(--text)",marginBottom:4}}>Click to upload</div>
                <div style={{fontSize:12,color:"var(--textMuted)"}}>PDF, Word (.docx), or plain text</div>
              </div>
            )}
          </div>
          {extractErr&&<div style={{fontSize:12,color:"var(--red)",marginTop:6}}>{extractErr}</div>}
          <input ref={fileRef} type="file" accept=".txt,.pdf,.docx" style={{display:"none"}}
            onChange={e=>handleFile(e.target.files?.[0])}/>
        </div>

        {Object.keys(errors).length>0&&(
          <div style={{padding:"10px 14px",background:"var(--redBg)",border:"1px solid var(--red)40",borderRadius:8,marginBottom:16,fontSize:13,color:"var(--red)"}}>
            Please fill in all required fields before submitting.
          </div>
        )}

        <div style={{display:"flex",gap:12,flexWrap:"wrap",paddingTop:8,borderTop:"1px solid var(--cardBorder)"}}>
          <button onClick={()=>handleSubmit(false)} disabled={saving} style={{...btn(false),fontSize:14,flex:1,minWidth:160}}>
            {saving?"Saving…":"Save to pipeline only"}
          </button>
          <button onClick={()=>handleSubmit(true)} disabled={saving} style={{...btn(true),fontSize:14,flex:1,minWidth:200}}>
            {saving?"Saving…":"Save + Send to TriumAssess →"}
          </button>
        </div>
        <div style={{fontSize:11,color:"var(--textMuted)",marginTop:8}}>"Save + Send to TriumAssess" immediately queues the idea for scoring by assessors.</div>
      </div>
    </div>
  );
}

// ── FINANCIAL SUMMARY ─────────────────────────────────────────────────────────
function FinancialSummary({portfolio,isAdmin,onUpdate}) {
  const totalDep=portfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);
  const totalRev=portfolio.reduce((s,p)=>s+(p.revenueMTD||0),0);
  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Financial Summary</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:20}}>Capital deployment, burn rates, and revenue tracking</div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:14,marginBottom:20}}>
      <StatCard label="Total Capital Deployed" value={fmt(totalDep)} color="var(--accent)"/>
      <StatCard label="Revenue MTD" value={totalRev>0?fmt(totalRev*1000):"—"} color="var(--teal)"/>
      <StatCard label="Active Initiatives" value={portfolio.filter(p=>p.phase?.toLowerCase()!=="sunsetted").length}/>
    </div>
    <div style={{...card,padding:0,overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:14,minWidth:600}}>
        <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
          {["Initiative","Stage","Capital Deployed","Monthly Burn","Runway","Revenue MTD","RAG"].map(h=><th key={h} style={{padding:"12px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase",whiteSpace:"nowrap"}}>{h}</th>)}
        </tr></thead>
        <tbody>{portfolio.filter(p=>p.phase?.toLowerCase()!=="sunsetted").map(p=>{
          const runway=p.burnRate>0&&p.capitalDeployed>0?Math.round(p.capitalDeployed/p.burnRate):null;
          return <tr key={p.id} style={{borderBottom:"1px solid var(--cardBorder)"}}>
            <td style={{padding:"12px 16px",fontWeight:700,fontSize:14}}>{p.name}</td>
            <td style={{padding:"12px 16px"}}><StageBadge stage={p.stage} dark={false}/></td>
            <td style={{padding:"12px 16px",color:p.capitalDeployed>0?"var(--accent)":"var(--textDim)",fontWeight:p.capitalDeployed>0?700:400}}>{p.capitalDeployed>0?fmt(p.capitalDeployed):"—"}</td>
            <td style={{padding:"12px 16px",color:"var(--textMuted)"}}>{p.burnRate>0?fmt(p.burnRate):"N/A"}</td>
            <td style={{padding:"12px 16px",color:runway!==null&&runway<3?"var(--red)":runway!==null&&runway<6?"var(--gold)":"var(--textMuted)"}}>{runway!==null?`${runway}mo`:"N/A"}</td>
            <td style={{padding:"12px 16px",color:"var(--textMuted)"}}>{p.revenueMTD>0?`₦${p.revenueMTD}k`:"N/A"}</td>
            <td style={{padding:"12px 16px"}}><RagBadge rag={p.rag} dark={false}/></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </div>;
}

// ── RISK RADAR ────────────────────────────────────────────────────────────────
function RiskRadar({portfolio,decisions,actions}) {
  const flags=[];
  portfolio.forEach(p=>{
    if (p.rag==="Red") flags.push({name:p.name,type:"Red RAG",sev:"critical",detail:"Marked Red — requires immediate attention"});
    if (p.daysInStage>180) flags.push({name:p.name,type:"Stalled",sev:"high",detail:`${p.daysInStage} days in ${STAGE_META[p.stage]?.short||p.stage} with no movement`});
    if (p.capitalDeployed>0&&p.burnRate>0&&(p.capitalDeployed/p.burnRate)<3) flags.push({name:p.name,type:"Low runway",sev:"critical",detail:`Only ~${Math.round(p.capitalDeployed/p.burnRate)} months runway remaining`});
    if (p.stage!=="Sunsetted"&&(!p.lead||p.lead==="—")) flags.push({name:p.name,type:"No lead",sev:"medium",detail:"No lead assigned — accountability gap"});
  });
  actions.forEach(a=>{ if (isOverdue(a.dueDate)&&a.status!=="Closed") flags.push({name:a.venture,type:"Overdue action",sev:"high",detail:`"${a.action.slice(0,55)}…" — overdue`}); });
  decisions.forEach(d=>{ if (isOverdue(d.deadline)&&d.status==="Pending") flags.push({name:d.venture,type:"Overdue decision",sev:"critical",detail:`"${d.decision}" — overdue`}); });
  const sevColor={critical:"var(--red)",high:"var(--gold)",medium:"var(--accent)"};
  const sevBg={critical:"var(--redBg)",high:"var(--goldBg)",medium:"var(--accentBg)"};
  const sorted=[...flags].sort((a,b)=>["critical","high","medium"].indexOf(a.sev)-["critical","high","medium"].indexOf(b.sev));
  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Risk Radar</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:20}}>All portfolio risk flags in one place — updated in real time</div>
    {sorted.length===0&&<div style={{textAlign:"center",padding:"40px 0",color:"var(--textMuted)",fontSize:15}}><div style={{fontSize:20,marginBottom:8}}>✓ No risk flags</div>Portfolio looks healthy across all monitored dimensions.</div>}
    <div style={{display:"grid",gap:10}}>
      {sorted.map((f,i)=><div key={i} style={{...cardSm,borderLeft:`3px solid ${sevColor[f.sev]}`,display:"flex",alignItems:"flex-start",gap:14}}>
        <div style={{background:sevBg[f.sev],color:sevColor[f.sev],fontSize:10,fontWeight:700,padding:"3px 9px",borderRadius:20,flexShrink:0,textTransform:"uppercase",letterSpacing:"0.3px"}}>{f.sev}</div>
        <div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:3,flexWrap:"wrap"}}>
            <span style={{fontWeight:700,fontSize:14}}>{f.name}</span>
            <span style={{fontSize:12,color:"var(--textMuted)",background:"var(--inputBg)",padding:"1px 8px",borderRadius:20}}>{f.type}</span>
          </div>
          <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.5}}>{f.detail}</div>
        </div>
      </div>)}
    </div>
  </div>;
}

// ── MONTHLY REPORT ────────────────────────────────────────────────────────────
function MonthlyReport({portfolio,decisions,actions}) {
  const [report,setReport]=useState("");const [loading,setLoading]=useState(false);const [err,setErr]=useState("");
  const generate=async()=>{
    setLoading(true);setErr("");
    try{
      const active=portfolio.filter(p=>p.phase?.toLowerCase()!=="sunsetted");
      const totalDep=portfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);
      const summary=portfolio.map(p=>`${p.name} | ${p.stage} | ${p.rag} | Lead:${p.lead||"—"} | Deployed:${fmt(p.capitalDeployed)} | ${p.milestones?.slice(0,80)||""}`).join("\n");
      const text=await callClaude(`You are writing the monthly portfolio review for Trium Limited, a Nigerian venture builder. Write a professional MPR narrative for ${new Date().toLocaleDateString("en-GB",{month:"long",year:"numeric"})}.

Data: Active initiatives: ${active.length}. Total capital deployed: ${fmt(totalDep)}.
Portfolio:\n${summary}
Pending decisions: ${decisions.map(d=>`${d.venture}: ${d.decision} (${d.status})`).join("; ")}
Open actions: ${actions.filter(a=>a.status!=="Closed").slice(0,5).map(a=>`${a.venture}: ${a.action.slice(0,60)}`).join("; ")}

Structure: 1. Portfolio Health Summary  2. Stage Movements & Progress  3. Capital Deployment Status  4. Key Decisions Required  5. Risks & Items Requiring Attention  6. Recommended Actions

Write in formal professional English. Be specific about initiative names. 3-4 sentences per section.`,2048);
      setReport(text);
    }catch(e){setErr("Could not generate: "+e.message);}
    setLoading(false);
  };
  const download=()=>{ const blob=new Blob([report],{type:"text/plain"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`Trium_Portfolio_Report_${new Date().toISOString().slice(0,7)}.txt`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);document.body.removeChild(a);},1000); };
  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Monthly Portfolio Report</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:20}}>AI-generated narrative based on your current portfolio data</div>
    <div style={{display:"flex",gap:10,marginBottom:20}}>
      <button onClick={generate} disabled={loading} style={{...btn(true),fontSize:14}}>{loading?"Generating…":report?"↻ Regenerate":"Generate report →"}</button>
      {report&&<button onClick={download} style={{...btn(false),fontSize:14}}>Download .txt</button>}
    </div>
    {err&&<div style={{fontSize:13,color:"var(--red)",padding:"10px 14px",background:"var(--redBg)",borderRadius:8,marginBottom:14}}>{err}</div>}
    {report&&<div style={{...card,lineHeight:1.8}}>{report.split("\n").map((l,i)=><p key={i} style={{marginBottom:l.trim()?8:4,fontSize:14,color:l.match(/^\d\./)||l.match(/^#+/)?"var(--text)":"var(--textMuted)",fontWeight:l.match(/^\d\./)||l.match(/^#+/)?700:400}}>{l}</p>)}</div>}
  </div>;
}

// ── AI ASK ────────────────────────────────────────────────────────────────────
function AiAsk({portfolio,decisions,actions}) {
  const [question,setQuestion]=useState("");const [answer,setAnswer]=useState("");const [loading,setLoading]=useState(false);const [history,setHistory]=useState([]);
  const SUGGESTIONS=["Which ideas have been in Pretotype the longest?","What is our total capital exposure?","Which initiatives have no lead assigned?","Summarise all Red RAG initiatives","Which decisions are most overdue?","What is our sector concentration?"];
  const ask=async(q)=>{
    if (!q.trim()) return;setLoading(true);setAnswer("");
    const ctx=portfolio.map(p=>`${p.name}|${p.stage}|${p.rag}|Lead:${p.lead||"—"}|Sector:${p.sector}|Rating:${p.rating||"—"}|Deployed:${fmt(p.capitalDeployed)}|Days:${p.daysInStage||"—"}|Milestones:${(p.milestones||"").slice(0,80)}`).join("\n");
    try{const r=await callClaude(`You are a venture portfolio analyst for Trium Limited. Answer this question using ONLY the portfolio data. Be specific, factual, and concise. Reference initiative names.\n\nPortfolio:\n${ctx}\n\nPending decisions: ${decisions.map(d=>`${d.venture}:${d.decision}(${d.status})`).join("; ")}\n\nQuestion: ${q}\n\nAnswer in 3-6 sentences.`);setHistory(h=>[{q,a:r,time:new Date().toLocaleTimeString()},...h.slice(0,9)]);setAnswer(r);}
    catch(e){setAnswer("Error: "+e.message);}
    setLoading(false);
  };
  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>AI Portfolio Assistant</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:20}}>Ask any question about your portfolio — AI answers using your actual data</div>
    <div style={{...card,marginBottom:16}}>
      <div style={{display:"flex",gap:10,marginBottom:14}}>
        <input style={{...IS,resize:"none",flex:1}} value={question} onChange={e=>setQuestion(e.target.value)} onKeyDown={e=>e.key==="Enter"&&!loading&&ask(question)} placeholder="Ask anything about your portfolio…"/>
        <button onClick={()=>ask(question)} disabled={loading||!question.trim()} style={{...btn(true),whiteSpace:"nowrap",fontSize:14}}>{loading?"Thinking…":"Ask →"}</button>
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        {SUGGESTIONS.slice(0,4).map((s,i)=><button key={i} onClick={()=>{setQuestion(s);ask(s);}} style={{fontSize:12,padding:"4px 11px",background:"var(--inputBg)",border:"1px solid var(--cardBorder)",borderRadius:20,cursor:"pointer",color:"var(--textMuted)"}}>{s.slice(0,42)}{s.length>42?"…":""}</button>)}
      </div>
    </div>
    {answer&&<div style={{...card,marginBottom:16,borderLeft:"3px solid var(--accent)"}}><div style={{fontSize:11,fontWeight:700,color:"var(--textMuted)",marginBottom:8,textTransform:"uppercase",letterSpacing:"0.4px"}}>Answer</div><div style={{fontSize:14,lineHeight:1.7}}>{answer}</div></div>}
    {history.length>0&&<div style={card}><div style={{fontWeight:700,marginBottom:14,fontSize:16}}>Recent questions</div>{history.slice(0,5).map((h,i)=><div key={i} style={{marginBottom:12,paddingBottom:12,borderBottom:i<history.length-1?"1px solid var(--cardBorder)":"none"}}><div style={{fontSize:13,color:"var(--accent)",fontWeight:600,marginBottom:4,cursor:"pointer"}} onClick={()=>{setQuestion(h.q);setAnswer(h.a);}}>Q: {h.q}</div><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{h.a.slice(0,200)}{h.a.length>200?"…":""}</div></div>)}</div>}
  </div>;
}

// ── DECISIONS ─────────────────────────────────────────────────────────────────
function Decisions({decisions,actions,isAdmin,onUpdateDecision,onUpdateAction}) {
  const urgColor=(d)=>{const dd=daysDue(d);return dd!==null&&dd<=0?"var(--red)":dd!==null&&dd<=7?"var(--gold)":"var(--textMuted)";};
  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Decisions & Actions</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:22}}>Leadership decisions required and portfolio action items</div>
    <div style={{fontWeight:700,marginBottom:14,fontSize:16}}>Decisions Required from Leadership / IC</div>
    <div style={{...card,padding:0,marginBottom:24,overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:14,minWidth:600}}>
        <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
          {["Venture","Decision","Deadline","Owner","Status",""].map(h=><th key={h} style={{padding:"12px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase"}}>{h}</th>)}
        </tr></thead>
        <tbody>{decisions.map(d=>{const dd=daysDue(d.deadline);return <tr key={d.id} style={{borderBottom:"1px solid var(--cardBorder)"}}>
          <td style={{padding:"12px 16px",fontWeight:700,fontSize:14}}>{d.venture}</td>
          <td style={{padding:"12px 16px",color:"var(--textMuted)",maxWidth:200,fontSize:14}}>{d.decision}</td>
          <td style={{padding:"12px 16px",color:urgColor(d.deadline),whiteSpace:"nowrap",fontWeight:dd!==null&&dd<=0?700:400,fontSize:14}}>{d.deadline?new Date(d.deadline).toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"—"}{dd!==null&&dd<=0&&<span style={{fontSize:11,marginLeft:4}}>OVERDUE</span>}</td>
          <td style={{padding:"12px 16px",color:"var(--textMuted)",fontSize:14}}>{d.owner}</td>
          <td style={{padding:"12px 16px"}}><span style={{fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20,background:d.status==="Approved"?"var(--tealBg)":d.status==="Declined"?"var(--redBg)":"var(--goldBg)",color:d.status==="Approved"?"var(--teal)":d.status==="Declined"?"var(--red)":"var(--gold)"}}>{d.status}</span></td>
          <td style={{padding:"12px 16px"}}>{isAdmin&&d.status==="Pending"&&<div style={{display:"flex",gap:6}}><button onClick={()=>onUpdateDecision(d.id,"Approved")} style={{...btn(true),padding:"5px 12px",fontSize:12}}>Approve</button><button onClick={()=>onUpdateDecision(d.id,"Declined")} style={{...btn(false,true),padding:"5px 12px",fontSize:12}}>Decline</button></div>}</td>
        </tr>;})}
        </tbody>
      </table>
    </div>
    <div style={{fontWeight:700,marginBottom:14,fontSize:16}}>Action Items & Follow-ups</div>
    <div style={{...card,padding:0,overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:14,minWidth:600}}>
        <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
          {["Action Item","Venture","Owner","Due","Priority","Status",""].map(h=><th key={h} style={{padding:"12px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase"}}>{h}</th>)}
        </tr></thead>
        <tbody>{actions.map(a=>{const dd=daysDue(a.dueDate);return <tr key={a.id} style={{borderBottom:"1px solid var(--cardBorder)"}}>
          <td style={{padding:"12px 16px",color:"var(--textMuted)",maxWidth:260,lineHeight:1.4,fontSize:14}}>{a.action}</td>
          <td style={{padding:"12px 16px",fontWeight:700,fontSize:14}}>{a.venture}</td>
          <td style={{padding:"12px 16px",color:"var(--textMuted)",fontSize:14}}>{a.owner}</td>
          <td style={{padding:"12px 16px",color:urgColor(a.dueDate),whiteSpace:"nowrap",fontWeight:dd!==null&&dd<=0?700:400,fontSize:14}}>{a.dueDate?new Date(a.dueDate).toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"—"}{dd!==null&&dd<=0&&<span style={{fontSize:11,marginLeft:4}}>OVERDUE</span>}</td>
          <td style={{padding:"12px 16px"}}><span style={{fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20,background:a.priority==="High"?"var(--redBg)":a.priority==="Medium"?"var(--goldBg)":"var(--tealBg)",color:a.priority==="High"?"var(--red)":a.priority==="Medium"?"var(--gold)":"var(--teal)"}}>{a.priority}</span></td>
          <td style={{padding:"12px 16px"}}><span style={{fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20,background:a.status==="On Track"?"var(--tealBg)":a.status==="Closed"?"var(--inputBg)":"var(--goldBg)",color:a.status==="On Track"?"var(--teal)":a.status==="Closed"?"var(--textMuted)":"var(--gold)"}}>{a.status}</span></td>
          <td style={{padding:"12px 16px"}}>{isAdmin&&a.status!=="Closed"&&<button onClick={()=>onUpdateAction(a.id,"Closed")} style={{...btn(false),padding:"5px 12px",fontSize:12,opacity:0.7}}>Close</button>}</td>
        </tr>;})}
        </tbody>
      </table>
    </div>
  </div>;
}

// ── SERVICES ──────────────────────────────────────────────────────────────────
function ServicesView({services,dark,isAdmin,onImport}) {
  const [search,setSearch]=useState("");
  const [fType,setFType]=useState("All");
  const [fStage,setFStage]=useState("All");
  const [expanded,setExpanded]=useState(null);
  const types=["All",...new Set(services.map(s=>s.engagementType).filter(Boolean))];
  const stages=["All",...new Set(services.map(s=>s.stage).filter(Boolean))];
  const totalDeal=services.reduce((t,s)=>t+(parseFloat((s.dealValue||"").replace(/[,\s]/g,""))||0),0);

  const filtered=services.filter(s=>{
    const q=search.toLowerCase();
    return (!q||s.name.toLowerCase().includes(q)||(s.client||"").toLowerCase().includes(q)||(s.description||"").toLowerCase().includes(q))
      &&(fType==="All"||s.engagementType===fType)
      &&(fStage==="All"||s.stage===fStage);
  });

  return <div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:18,flexWrap:"wrap",gap:12}}>
      <div>
        <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px"}}>Services Portfolio</div>
        <div style={{fontSize:13,color:"var(--textMuted)",marginTop:3}}>Client engagements and co-build partnerships</div>
      </div>
      {onImport&&<ImportButton tab="services" onImport={onImport} label="Refresh Services"/>}
    </div>

    {/* Summary cards */}
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12,marginBottom:16}}>
      {[["Total Engagements",services.length,""],["Total Deal Value","₦"+totalDeal.toLocaleString()+"k","Combined"],["Active",services.filter(s=>s.stage&&s.stage!=="Completed"&&s.stage!=="Closed").length,"engagements"]].map(([l,v,s])=>(
        <div key={l} style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"12px 14px",textAlign:"center"}}>
          <div style={{fontSize:10,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.5px",textTransform:"uppercase",marginBottom:5}}>{l}</div>
          <div style={{fontSize:20,fontWeight:700,color:"var(--accent)"}}>{v}</div>
          {s&&<div style={{fontSize:11,color:"var(--textDim)",marginTop:3}}>{s}</div>}
        </div>
      ))}
    </div>

    {/* Filters */}
    <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
      <input style={{...IS,width:200,resize:"none",padding:"6px 10px",fontSize:12}} placeholder="Search…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select value={fType} onChange={e=>setFType(e.target.value)} style={{...IS,width:"auto",fontSize:12,cursor:"pointer",resize:"none",padding:"6px 10px"}}>
        {types.map(t=><option key={t} value={t}>{t==="All"?"All types":t}</option>)}
      </select>
      <select value={fStage} onChange={e=>setFStage(e.target.value)} style={{...IS,width:"auto",fontSize:12,cursor:"pointer",resize:"none",padding:"6px 10px"}}>
        {stages.map(t=><option key={t} value={t}>{t==="All"?"All stages":t}</option>)}
      </select>
      <div style={{fontSize:12,color:"var(--textMuted)",alignSelf:"center",marginLeft:"auto"}}>{filtered.length} results</div>
    </div>

    {/* Service cards */}
    <div style={{display:"grid",gap:14}}>
      {filtered.map(s=>{
        const isExp=expanded===s.id;
        return <div key={s.id} style={{...card,cursor:"pointer"}} onClick={()=>setExpanded(isExp?null:s.id)}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12,flexWrap:"wrap",gap:10}}>
            <div>
              <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:5,flexWrap:"wrap"}}>
                {s.stage&&<span style={{fontSize:11,fontWeight:700,background:"var(--accentBg)",color:"var(--accent)",padding:"2px 9px",borderRadius:20}}>{s.stage}</span>}
                {s.engagementType&&<span style={{fontSize:11,color:"var(--textMuted)",background:"var(--inputBg)",padding:"2px 9px",borderRadius:20}}>{s.engagementType}</span>}
              </div>
              <div style={{fontSize:18,fontWeight:700}}>{s.name}</div>
              {s.client&&<div style={{fontSize:13,color:"var(--textMuted)",marginTop:3}}>Client: <span style={{fontWeight:600,color:"var(--text)"}}>{s.client}</span></div>}
            </div>
            <div style={{textAlign:"right"}}>
              {s.dealValue&&<><span style={lbl}>Deal Value</span><div style={{fontSize:18,fontWeight:700,color:"var(--accent)"}}>₦{s.dealValue}k</div></>}
              <div style={{fontSize:11,color:"var(--textMuted)",marginTop:4}}>{isExp?"▲ Collapse":"▼ Expand"}</div>
            </div>
          </div>

          {/* Always visible summary */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12,marginBottom:s.monthlyUpdate||s.milestones?12:0}}>
            {[["Trium Lead",s.triumLead||s.lead],["Fee Structure",s.feeStructure],["Phase",s.phase]].map(([l,v])=>(
              <div key={l}><span style={lbl}>{l}</span><div style={{fontSize:13}}>{v||"—"}</div></div>
            ))}
          </div>

          {s.monthlyUpdate&&<div style={{borderTop:"1px solid var(--cardBorder)",paddingTop:10,marginBottom:8}}>
            <span style={lbl}>Monthly Update</span>
            <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{isExp?s.monthlyUpdate:(s.monthlyUpdate||"").slice(0,120)+(s.monthlyUpdate?.length>120?"…":"")}</div>
          </div>}

          {/* Expanded details */}
          {isExp&&<div style={{borderTop:"1px solid var(--cardBorder)",paddingTop:12,marginTop:4}}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12,marginBottom:12}}>
              {[["Client Contact",s.clientContact],["Origination",s.origination],["Engagement Type",s.engagementType]].map(([l,v])=>(
                <div key={l}><span style={lbl}>{l}</span><div style={{fontSize:13}}>{v||"—"}</div></div>
              ))}
            </div>
            {s.description&&<div style={{marginBottom:10}}><span style={lbl}>Scope Summary</span><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{s.description}</div></div>}
            {s.milestones&&<div style={{marginBottom:10}}><span style={lbl}>Key Deliverables Achieved</span><div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{s.milestones}</div></div>}
            {s.nextStep&&<div style={{marginBottom:10}}><span style={lbl}>Next Deliverables</span><div style={{fontSize:13,color:"var(--accent)",lineHeight:1.6}}>{s.nextStep}</div></div>}
            {s.blockers&&<div style={{padding:"8px 12px",background:"var(--redBg)",borderRadius:7}}><span style={{...lbl,color:"var(--red)"}}>Blockers / Dependencies</span><div style={{fontSize:13,color:"var(--red)",lineHeight:1.6}}>{s.blockers}</div></div>}
          </div>}
        </div>;
      })}
      {filtered.length===0&&<div style={{textAlign:"center",padding:"32px",color:"var(--textMuted)",fontSize:13}}>No services match your filters</div>}
    </div>
  </div>;
}


// ── IDEA BANK ─────────────────────────────────────────────────────────────────
function IdeaBank({bank,isAdmin,onRevive}) {
  const [search,setSearch]=useState("");
  const filtered=bank.filter(b=>!search||b.name.toLowerCase().includes(search.toLowerCase())||b.sector.toLowerCase().includes(search.toLowerCase())||b.description.toLowerCase().includes(search.toLowerCase()));
  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Idea Bank</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:8}}>{bank.length} reserved ideas — parked, not discarded</div>
    <div style={{...cardSm,marginBottom:18,background:"var(--purpleBg)",border:"1px solid var(--purple)30"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}><div style={{width:8,height:8,borderRadius:"50%",background:"var(--purple)"}}/><div style={{fontSize:13,fontWeight:700,color:"var(--purple)"}}>AI Revival Scanner — Phase 2</div><span style={{fontSize:10,background:"var(--purple)",color:"#fff",padding:"1px 7px",borderRadius:20,fontWeight:600}}>Coming soon</span></div>
      <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>Will scan the Bank against portfolio gaps and flag ideas worth revisiting.</div>
    </div>
    <input style={{...IS,width:300,resize:"none",marginBottom:18}} placeholder="Search reserved ideas…" value={search} onChange={e=>setSearch(e.target.value)}/>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:14}}>
      {filtered.map(b=><div key={b.id} style={{...card,borderLeft:"3px solid var(--cardBorder)"}}>
        <div style={{fontWeight:700,marginBottom:3,fontSize:14}}>{b.name}</div>
        <div style={{fontSize:12,color:"var(--textMuted)",marginBottom:8}}>{b.sector}</div>
        <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.5,marginBottom:12}}>{b.description}</div>
        {isAdmin&&<button onClick={()=>onRevive(b)} style={{...btn(false),fontSize:12,padding:"5px 14px",color:"var(--accent)",border:"1px solid var(--accent)40"}}>Revive idea →</button>}
      </div>)}
    </div>
  </div>;
}

// ── INVESTOR DATABASE ─────────────────────────────────────────────────────────
function InvestorDB({investors,setInvestors,isAdmin}) {
  const [search,setSearch]=useState("");
  const [fType,setFType]=useState("All");
  const [fWarmth,setFWarmth]=useState("All");
  const [selected,setSelected]=useState(null);
  const [addingNew,setAddingNew]=useState(false);
  const [newContact,setNewContact]=useState({name:"",type:"Strategic Partner",contactPerson:"",email:"",phone:"",relationship:"Prospect",stage:"Prospect",warmth:"Cold",notes:"",ventures:[],totalCommitted:0});

  const types=["All",...new Set(investors.map(i=>i.type))];
  const filtered=investors.filter(i=>{
    const q=search.toLowerCase();
    return (!q||i.name.toLowerCase().includes(q)||i.contactPerson.toLowerCase().includes(q))
      &&(fType==="All"||i.type===fType)
      &&(fWarmth==="All"||i.warmth===fWarmth);
  });
  const warmthColor={Hot:"var(--red)",Warm:"var(--gold)",Cold:"var(--accent)"};
  const warmthBg={Hot:"var(--redBg)",Warm:"var(--goldBg)",Cold:"var(--accentBg)"};
  const save=()=>{ setInvestors(prev=>[...prev,{...newContact,id:"i_"+Date.now()}]); setAddingNew(false); setNewContact({name:"",type:"Strategic Partner",contactPerson:"",email:"",phone:"",relationship:"Prospect",stage:"Prospect",warmth:"Cold",notes:"",ventures:[],totalCommitted:0}); };

  if (selected) return <div>
    <button onClick={()=>setSelected(null)} style={{...btn(false),marginBottom:20,fontSize:13}}>← Back to Investor Database</button>
    <div style={{...card,marginBottom:16}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16,flexWrap:"wrap",gap:12}}>
        <div>
          <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
            <span style={{background:warmthBg[selected.warmth],color:warmthColor[selected.warmth],fontSize:12,fontWeight:700,padding:"3px 10px",borderRadius:20}}>{selected.warmth}</span>
            <span style={{background:"var(--accentBg)",color:"var(--accent)",fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20}}>{selected.type}</span>
          </div>
          <div style={{fontSize:22,fontWeight:900,letterSpacing:"-0.3px"}}>{selected.name}</div>
          <div style={{fontSize:14,color:"var(--textMuted)",marginTop:4}}>{selected.contactPerson} · {selected.stage}</div>
        </div>
        {selected.totalCommitted>0&&<div style={{textAlign:"right"}}><span style={lbl}>Capital committed</span><div style={{fontSize:20,fontWeight:700,color:"var(--accent)"}}>{fmt(selected.totalCommitted)}</div></div>}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:14,marginBottom:16}}>
        {[["Contact Person",selected.contactPerson],["Email",selected.email],["Phone",selected.phone],["Relationship",selected.relationship],["Last Contact",selected.lastContact?new Date(selected.lastContact).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}):"—"],["Stage",selected.stage]].map(([l,v])=>(
          <div key={l}><span style={lbl}>{l}</span><div style={{fontSize:14}}>{v||"—"}</div></div>
        ))}
      </div>
      {selected.ventures?.length>0&&<div style={{marginBottom:14}}><span style={lbl}>Associated ventures</span><div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:4}}>{selected.ventures.map(v=><span key={v} style={{fontSize:13,background:"var(--accentBg)",color:"var(--accent)",padding:"2px 10px",borderRadius:20}}>{v}</span>)}</div></div>}
      <div><span style={lbl}>Notes</span><div style={{fontSize:15,color:"var(--textMuted)",lineHeight:1.8}}>{selected.notes||"—"}</div></div>
    </div>
  </div>;

  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Investor & Partner Database</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:20}}>{investors.length} contacts — investors, partners, regulators, and co-builders</div>
    <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap",alignItems:"center"}}>
      <input style={{...IS,width:240,resize:"none"}} placeholder="Search contacts…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select value={fType} onChange={e=>setFType(e.target.value)} style={{...IS,width:"auto",cursor:"pointer",resize:"none"}}>{types.map(o=><option key={o} value={o}>{o==="All"?"All types":o}</option>)}</select>
      <select value={fWarmth} onChange={e=>setFWarmth(e.target.value)} style={{...IS,width:"auto",cursor:"pointer",resize:"none"}}>{["All","Hot","Warm","Cold"].map(o=><option key={o} value={o}>{o==="All"?"All warmth":o}</option>)}</select>
      <div style={{fontSize:13,color:"var(--textMuted)",marginLeft:"auto"}}>{filtered.length} results</div>
      {isAdmin&&<button onClick={()=>setAddingNew(true)} style={{...btn(true),fontSize:13}}>+ Add contact</button>}
    </div>
    {addingNew&&isAdmin&&<div style={{...card,marginBottom:16,border:"1px solid var(--accent)40"}}>
      <div style={{fontWeight:700,marginBottom:14,fontSize:15}}>New Contact</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
        {[["name","Organisation / Name"],["contactPerson","Contact Person"],["email","Email"],["phone","Phone"]].map(([k,l])=>(
          <div key={k}><label style={lbl}>{l}</label><input style={{...IS,resize:"none"}} value={newContact[k]||""} onChange={e=>setNewContact(p=>({...p,[k]:e.target.value}))}/></div>
        ))}
        <div><label style={lbl}>Type</label><select value={newContact.type} onChange={e=>setNewContact(p=>({...p,type:e.target.value}))} style={{...IS,cursor:"pointer",resize:"none"}}>{["Strategic Partner","Technology Partner","Investor","Government Agency","Regulator","Co-builder","Other"].map(o=><option key={o} value={o}>{o}</option>)}</select></div>
        <div><label style={lbl}>Warmth</label><select value={newContact.warmth} onChange={e=>setNewContact(p=>({...p,warmth:e.target.value}))} style={{...IS,cursor:"pointer",resize:"none"}}>{["Hot","Warm","Cold"].map(o=><option key={o} value={o}>{o}</option>)}</select></div>
      </div>
      <div style={{marginBottom:12}}><label style={lbl}>Notes</label><textarea style={{...IS,minHeight:60}} value={newContact.notes||""} onChange={e=>setNewContact(p=>({...p,notes:e.target.value}))}/></div>
      <div style={{display:"flex",gap:8}}><button onClick={save} style={{...btn(true),fontSize:13}}>Save contact</button><button onClick={()=>setAddingNew(false)} style={{...btn(false),fontSize:13,opacity:0.6}}>Cancel</button></div>
    </div>}
    <div style={{...card,padding:0,overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:14,minWidth:600}}>
        <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
          {["Organisation","Contact Person","Type","Ventures","Warmth","Last Contact",""].map(h=><th key={h} style={{padding:"12px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",whiteSpace:"nowrap",letterSpacing:"0.4px",textTransform:"uppercase"}}>{h}</th>)}
        </tr></thead>
        <tbody>{filtered.map(inv=><tr key={inv.id} style={{borderBottom:"1px solid var(--cardBorder)",cursor:"pointer"}} onMouseEnter={e=>e.currentTarget.style.background="var(--inputBg)"} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
          <td style={{padding:"12px 16px"}}><div style={{fontWeight:700,fontSize:14}}>{inv.name}</div>{inv.totalCommitted>0&&<div style={{fontSize:12,color:"var(--accent)"}}>{fmt(inv.totalCommitted)}</div>}</td>
          <td style={{padding:"12px 16px",fontSize:14,color:"var(--textMuted)"}}>{inv.contactPerson}</td>
          <td style={{padding:"12px 16px"}}><span style={{fontSize:12,background:"var(--accentBg)",color:"var(--accent)",padding:"2px 8px",borderRadius:20,fontWeight:600}}>{inv.type}</span></td>
          <td style={{padding:"12px 16px",fontSize:13,color:"var(--textMuted)"}}>{(inv.ventures||[]).slice(0,2).join(", ")}{(inv.ventures||[]).length>2?` +${inv.ventures.length-2}`:""}</td>
          <td style={{padding:"12px 16px"}}><span style={{background:warmthBg[inv.warmth],color:warmthColor[inv.warmth],fontSize:12,fontWeight:700,padding:"2px 9px",borderRadius:20}}>{inv.warmth}</span></td>
          <td style={{padding:"12px 16px",fontSize:13,color:"var(--textMuted)"}}>{inv.lastContact?new Date(inv.lastContact).toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"—"}</td>
          <td style={{padding:"12px 16px"}}><button onClick={()=>setSelected(inv)} style={{...btn(false),padding:"5px 12px",fontSize:12}}>View →</button></td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

// ── ENGAGEMENT TRACKER ────────────────────────────────────────────────────────
function EngagementTracker({engagements,setEngagements,isAdmin}) {
  const [search,setSearch]=useState("");
  const [fStatus,setFStatus]=useState("All");
  const [addingNew,setAddingNew]=useState(false);
  const [newEng,setNewEng]=useState({contact:"",contactPerson:"",type:"Meeting",date:"",venture:"",summary:"",outcome:"",nextAction:"",nextDate:"",status:"Pending",triumpLead:""});
  const filtered=engagements.filter(e=>(!search||e.contact.toLowerCase().includes(search.toLowerCase())||(e.venture||"").toLowerCase().includes(search.toLowerCase()))&&(fStatus==="All"||e.status===fStatus));
  const statusColor={Completed:"var(--teal)",Pending:"var(--gold)","In Progress":"var(--accent)"};
  const statusBg={Completed:"var(--tealBg)",Pending:"var(--goldBg)","In Progress":"var(--accentBg)"};
  const save=()=>{ setEngagements(prev=>[...prev,{...newEng,id:"e_"+Date.now()}]); setAddingNew(false); };
  const markDone=(id)=>setEngagements(prev=>prev.map(e=>e.id===id?{...e,status:"Completed"}:e));

  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Engagement Tracker</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:20}}>Meetings, touchpoints, and follow-ups across all investor and partner relationships</div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:14,marginBottom:20}}>
      {[["Total Engagements",engagements.length,"var(--text)"],["Pending Follow-ups",engagements.filter(e=>e.status==="Pending").length,"var(--gold)"],["Completed",engagements.filter(e=>e.status==="Completed").length,"var(--teal)"]].map(([l,v,c])=>(
        <div key={l} style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"16px 18px",textAlign:"center"}}><div style={{fontSize:12,fontWeight:600,color:"var(--textMuted)",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.4px"}}>{l}</div><div style={{fontSize:28,fontWeight:700,color:c}}>{v}</div></div>
      ))}
    </div>
    <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap",alignItems:"center"}}>
      <input style={{...IS,width:220,resize:"none"}} placeholder="Search contacts or ventures…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select value={fStatus} onChange={e=>setFStatus(e.target.value)} style={{...IS,width:"auto",cursor:"pointer",resize:"none"}}>{["All","Pending","In Progress","Completed"].map(o=><option key={o} value={o}>{o==="All"?"All statuses":o}</option>)}</select>
      <div style={{marginLeft:"auto"}}>{isAdmin&&<button onClick={()=>setAddingNew(true)} style={{...btn(true),fontSize:13}}>+ Log engagement</button>}</div>
    </div>
    {addingNew&&isAdmin&&<div style={{...card,marginBottom:16,border:"1px solid var(--accent)40"}}>
      <div style={{fontWeight:700,marginBottom:14,fontSize:15}}>Log New Engagement</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
        {[["contact","Organisation"],["contactPerson","Contact Person"],["venture","Venture"],["triumpLead","Trium Lead"],["date","Date"],["type","Engagement Type"]].map(([k,l])=>(
          <div key={k}><label style={lbl}>{l}</label>
            {k==="type"?<select value={newEng[k]} onChange={e=>setNewEng(p=>({...p,[k]:e.target.value}))} style={{...IS,cursor:"pointer",resize:"none"}}>{["Meeting","Call","Email","Workshop","Regulatory Meeting","Follow-up Call","Board Meeting","Working Session","Discovery Call","Other"].map(o=><option key={o} value={o}>{o}</option>)}</select>
            :<input style={{...IS,resize:"none"}} type={k==="date"?"date":"text"} value={newEng[k]||""} onChange={e=>setNewEng(p=>({...p,[k]:e.target.value}))}/>}
          </div>
        ))}
      </div>
      {[["summary","Summary"],["outcome","Outcome"],["nextAction","Next Action"]].map(([k,l])=>(
        <div key={k} style={{marginBottom:10}}><label style={lbl}>{l}</label><textarea style={{...IS,minHeight:50}} value={newEng[k]||""} onChange={e=>setNewEng(p=>({...p,[k]:e.target.value}))}/></div>
      ))}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
        <div><label style={lbl}>Next Action Date</label><input type="date" style={{...IS,resize:"none"}} value={newEng.nextDate||""} onChange={e=>setNewEng(p=>({...p,nextDate:e.target.value}))}/></div>
        <div><label style={lbl}>Status</label><select value={newEng.status} onChange={e=>setNewEng(p=>({...p,status:e.target.value}))} style={{...IS,cursor:"pointer",resize:"none"}}>{["Pending","In Progress","Completed"].map(o=><option key={o} value={o}>{o}</option>)}</select></div>
      </div>
      <div style={{display:"flex",gap:8}}><button onClick={save} style={{...btn(true),fontSize:13}}>Save</button><button onClick={()=>setAddingNew(false)} style={{...btn(false),fontSize:13,opacity:0.6}}>Cancel</button></div>
    </div>}
    <div style={{display:"grid",gap:12}}>
      {filtered.map(e=>{
        const overdue=e.nextDate&&new Date(e.nextDate)<new Date()&&e.status!=="Completed";
        return <div key={e.id} style={{...card,borderLeft:`3px solid ${statusColor[e.status]||"var(--cardBorder)"}`,opacity:e.status==="Completed"?0.75:1}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10,flexWrap:"wrap",gap:8}}>
            <div>
              <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:4,flexWrap:"wrap"}}>
                <span style={{fontSize:13,fontWeight:700}}>{e.contact}</span>
                <span style={{fontSize:12,color:"var(--textMuted)"}}>· {e.type}</span>
                {e.venture&&<span style={{fontSize:11,background:"var(--accentBg)",color:"var(--accent)",padding:"1px 7px",borderRadius:20}}>{e.venture}</span>}
              </div>
              <div style={{fontSize:12,color:"var(--textMuted)"}}>{e.contactPerson} · {e.date?new Date(e.date).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}):"—"} · Lead: {e.triumpLead||"—"}</div>
            </div>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <span style={{background:statusBg[e.status],color:statusColor[e.status],fontSize:12,fontWeight:600,padding:"2px 9px",borderRadius:20}}>{e.status}</span>
              {isAdmin&&e.status!=="Completed"&&<button onClick={()=>markDone(e.id)} style={{...btn(false),padding:"4px 10px",fontSize:11,opacity:0.7}}>Mark done</button>}
            </div>
          </div>
          {e.summary&&<div style={{fontSize:13,color:"var(--textMuted)",marginBottom:6,lineHeight:1.5}}><span style={{fontWeight:600,color:"var(--text)"}}>Summary: </span>{e.summary}</div>}
          {e.outcome&&<div style={{fontSize:13,color:"var(--textMuted)",marginBottom:6}}><span style={{fontWeight:600,color:"var(--text)"}}>Outcome: </span>{e.outcome}</div>}
          {e.nextAction&&<div style={{fontSize:13,color:overdue?"var(--red)":"var(--accent)",display:"flex",alignItems:"center",gap:6}}>
            <span style={{fontWeight:600}}>Next: </span>{e.nextAction}
            {e.nextDate&&<span style={{fontSize:11,color:overdue?"var(--red)":"var(--textMuted)",marginLeft:4}}>{overdue?"OVERDUE — ":""}{new Date(e.nextDate).toLocaleDateString("en-GB",{day:"2-digit",month:"short"})}</span>}
          </div>}
        </div>;
      })}
    </div>
    {filtered.length===0&&<div style={{textAlign:"center",padding:"32px",color:"var(--textMuted)",fontSize:14}}>No engagements match your filters</div>}
  </div>;
}

// ── FUNDRAISING PIPELINE ──────────────────────────────────────────────────────
function FundraisingPipeline({fundraising,setFundraising,isAdmin}) {
  const [addingNew,setAddingNew]=useState(false);
  const [newDeal,setNewDeal]=useState({venture:"",round:"Seed",targetAmount:0,raisedAmount:0,stage:"Pipeline",lead:"Trium",investors:"TBD",probability:30,expectedClose:"",notes:"",status:"Pipeline"});
  const totalTarget=fundraising.reduce((s,f)=>s+(f.targetAmount||0),0);
  const totalRaised=fundraising.reduce((s,f)=>s+(f.raisedAmount||0),0);
  const active=fundraising.filter(f=>f.status==="Active");
  const stageOrder=["Pipeline","In Progress","IC Review","Negotiation","Closed","On Hold"];
  const stageColor={"Pipeline":"var(--textMuted)","In Progress":"var(--accent)","IC Review":"var(--gold)","Negotiation":"var(--teal)","Closed":"var(--green)","On Hold":"var(--red)"};
  const stageBg={"Pipeline":"var(--inputBg)","In Progress":"var(--accentBg)","IC Review":"var(--goldBg)","Negotiation":"var(--tealBg)","Closed":"var(--greenBg)","On Hold":"var(--redBg)"};
  const save=()=>{ setFundraising(prev=>[...prev,{...newDeal,id:"f_"+Date.now()}]); setAddingNew(false); };

  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>Fundraising Pipeline</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:20}}>Capital raise pipeline across all active and planned funding rounds</div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:14,marginBottom:20}}>
      <div style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"16px 18px",textAlign:"center"}}><div style={{fontSize:11,fontWeight:600,color:"var(--textMuted)",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.4px"}}>Total Target</div><div style={{fontSize:22,fontWeight:700,color:"var(--accent)"}}>{fmt(totalTarget)}</div></div>
      <div style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"16px 18px",textAlign:"center"}}><div style={{fontSize:11,fontWeight:600,color:"var(--textMuted)",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.4px"}}>Total Raised</div><div style={{fontSize:22,fontWeight:700,color:"var(--teal)"}}>{fmt(totalRaised)}</div></div>
      <div style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"16px 18px",textAlign:"center"}}><div style={{fontSize:11,fontWeight:600,color:"var(--textMuted)",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.4px"}}>Active Rounds</div><div style={{fontSize:22,fontWeight:700}}>{active.length}</div></div>
      <div style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"16px 18px",textAlign:"center"}}><div style={{fontSize:11,fontWeight:600,color:"var(--textMuted)",marginBottom:6,textTransform:"uppercase",letterSpacing:"0.4px"}}>Remaining Gap</div><div style={{fontSize:22,fontWeight:700,color:"var(--gold)"}}>{fmt(totalTarget-totalRaised)}</div></div>
    </div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
      <div style={{fontWeight:700,fontSize:16}}>All Funding Rounds</div>
      {isAdmin&&<button onClick={()=>setAddingNew(true)} style={{...btn(true),fontSize:13}}>+ Add round</button>}
    </div>
    {addingNew&&isAdmin&&<div style={{...card,marginBottom:16,border:"1px solid var(--accent)40"}}>
      <div style={{fontWeight:700,marginBottom:14,fontSize:15}}>New Funding Round</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
        {[["venture","Venture"],["round","Round type"],["lead","Lead"],["investors","Investors"],["expectedClose","Expected Close"],["probability","Success probability (%)"]].map(([k,l])=>(
          <div key={k}><label style={lbl}>{l}</label>
            {k==="round"?<select value={newDeal[k]} onChange={e=>setNewDeal(p=>({...p,[k]:e.target.value}))} style={{...IS,cursor:"pointer",resize:"none"}}>{["Pre-seed","Seed","Series A","Series B","Co-development","Strategic Investment","Grant","Other"].map(o=><option key={o} value={o}>{o}</option>)}</select>
            :<input style={{...IS,resize:"none"}} type={k.includes("Amount")||k==="probability"?"number":"text"} value={newDeal[k]||""} onChange={e=>setNewDeal(p=>({...p,[k]:k.includes("Amount")||k==="probability"?parseFloat(e.target.value)||0:e.target.value}))}/>}
          </div>
        ))}
        <div><label style={lbl}>Target Amount (₦)</label><input type="number" style={{...IS,resize:"none"}} value={newDeal.targetAmount||""} onChange={e=>setNewDeal(p=>({...p,targetAmount:parseFloat(e.target.value)||0}))}/></div>
        <div><label style={lbl}>Amount Raised (₦)</label><input type="number" style={{...IS,resize:"none"}} value={newDeal.raisedAmount||""} onChange={e=>setNewDeal(p=>({...p,raisedAmount:parseFloat(e.target.value)||0}))}/></div>
      </div>
      <div style={{marginBottom:12}}><label style={lbl}>Notes</label><textarea style={{...IS,minHeight:50}} value={newDeal.notes||""} onChange={e=>setNewDeal(p=>({...p,notes:e.target.value}))}/></div>
      <div style={{display:"flex",gap:8}}><button onClick={save} style={{...btn(true),fontSize:13}}>Save</button><button onClick={()=>setAddingNew(false)} style={{...btn(false),fontSize:13,opacity:0.6}}>Cancel</button></div>
    </div>}
    <div style={{...card,padding:0,overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:14,minWidth:700}}>
        <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
          {["Venture","Round","Target","Raised","Stage","Lead","Probability","Close",""].map(h=><th key={h} style={{padding:"12px 16px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",whiteSpace:"nowrap",letterSpacing:"0.4px",textTransform:"uppercase"}}>{h}</th>)}
        </tr></thead>
        <tbody>{fundraising.map(f=>{
          const pct=f.targetAmount>0?Math.round((f.raisedAmount/f.targetAmount)*100):0;
          return <tr key={f.id} style={{borderBottom:"1px solid var(--cardBorder)"}}>
            <td style={{padding:"12px 16px",fontWeight:700}}>{f.venture}</td>
            <td style={{padding:"12px 16px",color:"var(--textMuted)"}}>{f.round}</td>
            <td style={{padding:"12px 16px",color:"var(--accent)",fontWeight:600}}>{fmt(f.targetAmount)}</td>
            <td style={{padding:"12px 16px"}}>
              <div style={{fontSize:13,fontWeight:600,color:"var(--teal)",marginBottom:3}}>{fmt(f.raisedAmount)}</div>
              <div style={{height:4,background:"var(--inputBg)",borderRadius:2,width:80}}><div style={{height:"100%",width:`${pct}%`,background:"var(--teal)",borderRadius:2}}/></div>
              <div style={{fontSize:10,color:"var(--textMuted)",marginTop:2}}>{pct}%</div>
            </td>
            <td style={{padding:"12px 16px"}}><span style={{background:stageBg[f.stage]||"var(--inputBg)",color:stageColor[f.stage]||"var(--textMuted)",fontSize:12,fontWeight:600,padding:"2px 9px",borderRadius:20}}>{f.stage}</span></td>
            <td style={{padding:"12px 16px",color:"var(--textMuted)"}}>{f.lead}</td>
            <td style={{padding:"12px 16px"}}><div style={{display:"flex",alignItems:"center",gap:6}}><div style={{width:`${f.probability}%`,height:5,background:"var(--accentBg)",borderRadius:2,position:"relative",flex:1}}><div style={{height:"100%",width:`${f.probability}%`,background:"var(--accent)",borderRadius:2}}/></div><span style={{fontSize:12,color:"var(--textMuted)",whiteSpace:"nowrap"}}>{f.probability}%</span></div></td>
            <td style={{padding:"12px 16px",color:"var(--textMuted)",fontSize:13}}>{f.expectedClose||"—"}</td>
            <td style={{padding:"12px 16px",color:"var(--textMuted)",fontSize:13,maxWidth:200,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{f.notes||""}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </div>;
}

// ── CRM EVALUATION (reference framework) ─────────────────────────────────────
function CRMView() {
  return <div>
    <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px",marginBottom:4}}>CRM Evaluation Framework</div>
    <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:8}}>27 criteria · 9 categories · 100-point weighted framework</div>
    <div style={{...cardSm,marginBottom:20,background:"var(--accentBg)",border:"1px solid var(--accent)30"}}>
      <div style={{fontSize:14,fontWeight:600,color:"var(--accent)",marginBottom:6}}>Score CRM tools in the dedicated Trium CRM Assessor</div>
      <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6,marginBottom:10}}>The framework below shows what a venture studio CRM should support. Use the dedicated assessor app to score and compare Affinity, Decile Hub, 9point8, and others.</div>
      <a href="https://trium-crm.vercel.app" target="_blank" rel="noreferrer" style={{...btn(true),fontSize:13,display:"inline-block"}}>Open CRM Assessor ↗</a>
    </div>
    <div style={{display:"grid",gap:14}}>
      {CRM_CATEGORIES.map(cat=><div key={cat.name} style={card}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
          <div style={{fontSize:15,fontWeight:700}}>{cat.name}</div>
          <span style={{fontSize:12,fontWeight:600,padding:"3px 10px",borderRadius:20,background:"var(--accentBg)",color:"var(--accent)"}}>{cat.weight}% weight</span>
        </div>
        <div style={{display:"grid",gap:8}}>
          {cat.criteria.map(c=><div key={c.name} style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",padding:"8px 0",borderBottom:"1px solid var(--cardBorder)"}}>
            <div><div style={{fontSize:14,fontWeight:600}}>{c.name}</div><div style={{fontSize:12,color:"var(--textMuted)",marginTop:2,lineHeight:1.5,maxWidth:500}}>{c.desc}</div></div>
            <span style={{fontSize:12,fontWeight:600,color:"var(--textMuted)",whiteSpace:"nowrap",marginLeft:12}}>{c.weight}%</span>
          </div>)}
        </div>
      </div>)}
    </div>
  </div>;
}

// ── SINGLE VIEW (presentation mode) ─────────────────────────────────────────
function MPRView({portfolio,decisions,actions,isAdmin,onExitMPR}) {
  const [mprDark,setMprDark]           = useState(false);
  const [presentStyle,setPresentStyle] = useState("table");
  const [showBuilder,setShowBuilder]   = useState(false);
  const [selectedIdea,setSelectedIdea] = useState(null);
  const [fPhase,setFPhase]             = useState("All");
  const [config,setConfig] = useState(()=>{
    try { return JSON.parse(localStorage.getItem("vanta_sv_config")||"{}"); } catch { return {}; }
  });
  const defaultConfig = {
    showFinancials:true, showSummary:true, showDistribution:true,
    showSunsetted:false,
    stageTabs:Object.fromEntries(STAGES.map(s=>[s,true])),
    stats:{ total:true, ideas:true, pretotypes:true, mvp:true, ventures:true, capitalDeployed:true },
    fields:{ phase:true, lead:true, capitalDeployed:true, milestones:true, nextStep:true, rag:true }
  };
  const cfg = {...defaultConfig,...config, stageTabs:{...defaultConfig.stageTabs,...(config.stageTabs||{})}, stats:{...defaultConfig.stats,...(config.stats||{})}, fields:{...defaultConfig.fields,...(config.fields||{})}};
  const saveConfig = c => { setConfig(c); try{localStorage.setItem("vanta_sv_config",JSON.stringify(c));}catch{} };

  const isSunset = p => p.phase?.toLowerCase()==="sunsetted";

  // Derive displayed portfolio based on config
  const allPhases = ["All",...new Set(portfolio.map(p=>p.phase).filter(Boolean))];
  const displayPortfolio = (cfg.showSunsetted ? portfolio : portfolio.filter(p=>!isSunset(p)))
    .filter(p => fPhase==="All" || p.phase===fPhase);
  const total    = displayPortfolio.length;
  const visibleStages = STAGES.filter(s=>cfg.stageTabs[s]);
  const visiblePortfolio = displayPortfolio.filter(p=>visibleStages.includes(p.stage));
  const visibleTotal = visiblePortfolio.length;
  const ideaCount = displayPortfolio.filter(p=>p.stage==="Idea").length;
  const pretotypeCount = displayPortfolio.filter(p=>p.stage==="Pretotype").length;
  const mvpCount = displayPortfolio.filter(p=>p.stage==="MVP").length;
  const ventureCount = displayPortfolio.filter(p=>p.stage==="Venture/Platform (Built)"||p.stage==="Venture/Platform (Invested)").length;
  const totalDep = displayPortfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);

  const MC = mprDark ? {
    bg:"#0a0f1e", hdr:"rgba(0,0,0,0.4)", text:"#e2e8f0", textSub:"#64748b", textDim:"#374151",
    card:"rgba(255,255,255,0.05)", cardBorder:"rgba(255,255,255,0.08)",
    tableBorder:"rgba(255,255,255,0.06)", input:"rgba(255,255,255,0.08)", inputText:"#e2e8f0", btn:"rgba(255,255,255,0.1)",
  } : {
    bg:"#f0f0ed", hdr:"rgba(255,255,255,0.95)", text:"#1a1a18", textSub:"#6b6b6b", textDim:"#d0d0cc",
    card:"#ffffff", cardBorder:"rgba(0,0,0,0.08)",
    tableBorder:"rgba(0,0,0,0.07)", input:"#f5f5f2", inputText:"#1a1a18", btn:"rgba(0,0,0,0.06)",
  };

  const stageSubLabel = s => {
    if (s==="Idea") return "IC stage";
    if (s==="Pretotype") return "Active validation";
    if (s==="MVP") return "Min. viable product";
    if (s==="Venture/Platform (Built)") return "Built";
    if (s==="Venture/Platform (Invested)") return "Invested";
    return "";
  };

  const stageColumnLabel = s => {
    if (s==="Venture/Platform (Built)"||s==="Venture/Platform (Invested)") return "Venture";
    return STAGE_META[s]?.short||s;
  };

  // Stage columns — no "Sunsetted" as a column
  const SV_COLS = visibleStages.map(s=>({
    key:s, label:stageColumnLabel(s),
    sub: stageSubLabel(s),
    color: STAGE_META[s]?.color||"#888780",
    ideas: displayPortfolio.filter(p=>p.stage===s),
  })).filter(c=>c.ideas.length>0);

  const phaseTag = (stage,phase) => {
    if (stage?.includes("Built"))    return {label:"Built",       bg:"#E6F1FB",color:"#185FA5"};
    if (stage?.includes("Invested")) return {label:"Invested",    bg:"#EEEDFE",color:"#534AB7"};
    const map={
      "Live":           {label:"Live",            bg:"#E1F5EE",color:"#0F6E56"},
      "IC":             {label:"IC",              bg:"#FAEEDA",color:"#854F0B"},
      "In-development": {label:"In-development",  bg:"#E6F1FB",color:"#185FA5"},
      "Sunsetted":      {label:"Sunsetted",       bg:"#F1EFE8",color:"#888780"},
    };
    return map[phase]||{label:phase||"—",bg:"#F1EFE8",color:"#5F5E5A"};
  };

  const tagline = p => {
    const raw = p.valueProposition || p.description || "";
    if (!raw) return "";
    const first = raw.split(/[.;\n]/)[0].trim();
    return first.slice(0, 50) + (first.length > 50 ? "…" : "");
  };

  const cardTitle = p => {
    const raw = (p.fullName || p.name || "").trim();
    return raw || "Untitled initiative";
  };

  return <div style={{position:"fixed",inset:0,background:MC.bg,zIndex:200,display:"flex",flexDirection:"column",fontFamily:"'Lato',sans-serif",overflow:"hidden"}}>
    {/* Header */}
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 16px",borderBottom:"1px solid "+MC.cardBorder,flexShrink:0,background:MC.hdr,backdropFilter:"blur(8px)"}}>
      <div>
        <div style={{fontSize:9,color:MC.textSub,letterSpacing:"2px",textTransform:"uppercase",marginBottom:1}}>TRIUM LIMITED · CONFIDENTIAL</div>
        <div style={{fontSize:16,fontWeight:900,letterSpacing:"0.2px",color:MC.text}}>Single View — {new Date().toLocaleDateString("en-GB",{month:"long",year:"numeric"})}</div>
      </div>
      <div style={{display:"flex",gap:5,alignItems:"center",flexWrap:"wrap"}}>
        <div style={{display:"inline-flex",gap:1,background:MC.btn,borderRadius:6,padding:2}}>
          {[["table","Table"],["cards","Cards"]].map(([id,lbl])=>(
            <button key={id} onClick={()=>setPresentStyle(id)} style={{background:presentStyle===id?(mprDark?"rgba(255,255,255,0.15)":"#fff"):"transparent",color:presentStyle===id?MC.text:MC.textSub,border:"none",borderRadius:4,padding:"3px 10px",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>{lbl}</button>
          ))}
        </div>
        <select value={fPhase} onChange={e=>setFPhase(e.target.value)}
          style={{background:MC.input,color:MC.text,border:"1px solid "+MC.cardBorder,borderRadius:6,padding:"3px 8px",fontSize:11,cursor:"pointer",fontFamily:"inherit",outline:"none"}}>
          {allPhases.map(p=><option key={p} value={p}>{p==="All"?"All phases":p}</option>)}
        </select>
        <button onClick={()=>setMprDark(d=>!d)} style={{background:MC.btn,color:MC.text,border:"none",borderRadius:6,padding:"4px 10px",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>{mprDark?"☀ Light":"◐ Dark"}</button>
        <button onClick={()=>setShowBuilder(b=>!b)} style={{background:MC.btn,color:MC.text,border:"none",borderRadius:6,padding:"4px 10px",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>{showBuilder?"Close":"Customise"}</button>
        <button onClick={()=>window.print()} style={{background:MC.btn,color:MC.text,border:"none",borderRadius:6,padding:"4px 10px",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>⎙ Print PDF</button>
        <button onClick={onExitMPR} style={{background:"transparent",color:MC.textSub,border:"1px solid "+MC.cardBorder,borderRadius:6,padding:"4px 10px",fontSize:11,cursor:"pointer",fontFamily:"inherit"}}>Exit</button>
      </div>
    </div>

    <div style={{flex:1,display:"flex",overflow:"hidden"}}>
      {/* Customise panel — all users */}
      {showBuilder&&<div style={{width:200,borderRight:"1px solid "+MC.cardBorder,padding:"10px 12px",overflowY:"auto",background:mprDark?"rgba(255,255,255,0.03)":"#fff",flexShrink:0,fontSize:12}}>
        <div style={{fontSize:10,fontWeight:700,color:MC.textSub,marginBottom:10,textTransform:"uppercase",letterSpacing:"0.5px"}}>Customise</div>
        {[["showFinancials","Financials"],["showSummary","Summary counts"],["showDistribution","Stage bar"],["showSunsetted","Include sunsetted"]].map(([k,lbl])=>(
          <label key={k} style={{display:"flex",alignItems:"center",gap:6,marginBottom:7,cursor:"pointer"}}>
            <input type="checkbox" checked={!!cfg[k]} onChange={()=>saveConfig({...cfg,[k]:!cfg[k]})} style={{cursor:"pointer"}}/>
            <span style={{color:MC.textSub}}>{lbl}</span>
          </label>
        ))}
        <div style={{borderTop:"1px solid "+MC.cardBorder,marginTop:10,paddingTop:10}}>
          <div style={{fontSize:10,fontWeight:700,color:MC.textSub,marginBottom:8,textTransform:"uppercase"}}>Summary metrics</div>
          {[["total","Total initiatives"],["ideas","Ideas"],["pretotypes","Pretotypes"],["mvp","MVPs"],["ventures","Ventures"],["capitalDeployed","Capital deployed"]].map(([k,lbl])=>(
            <label key={k} style={{display:"flex",alignItems:"center",gap:6,marginBottom:7,cursor:"pointer"}}>
              <input type="checkbox" checked={!!cfg.stats[k]} onChange={()=>saveConfig({...cfg,stats:{...cfg.stats,[k]:!cfg.stats[k]}})} style={{cursor:"pointer"}}/>
              <span style={{color:MC.textSub}}>{lbl}</span>
            </label>
          ))}
        </div>
        <div style={{borderTop:"1px solid "+MC.cardBorder,marginTop:10,paddingTop:10}}>
          <div style={{fontSize:10,fontWeight:700,color:MC.textSub,marginBottom:8,textTransform:"uppercase"}}>Stage tabs</div>
          {STAGES.map(s=>(
            <label key={s} style={{display:"flex",alignItems:"center",gap:6,marginBottom:7,cursor:"pointer"}}>
              <input type="checkbox" checked={!!cfg.stageTabs[s]} onChange={()=>saveConfig({...cfg,stageTabs:{...cfg.stageTabs,[s]:!cfg.stageTabs[s]}})} style={{cursor:"pointer"}}/>
              <span style={{color:MC.textSub}}>{STAGE_META[s]?.short||s}</span>
            </label>
          ))}
        </div>
        <div style={{borderTop:"1px solid "+MC.cardBorder,marginTop:10,paddingTop:10}}>
          <div style={{fontSize:10,fontWeight:700,color:MC.textSub,marginBottom:8,textTransform:"uppercase"}}>Card fields</div>
          {[["rag","RAG status"],["phase","Phase tag"],["lead","Lead"],["capitalDeployed","Capital"],["milestones","Update"],["nextStep","Next Milestone"]].map(([k,lbl])=>(
            <label key={k} style={{display:"flex",alignItems:"center",gap:6,marginBottom:7,cursor:"pointer"}}>
              <input type="checkbox" checked={!!cfg.fields[k]} onChange={()=>saveConfig({...cfg,fields:{...cfg.fields,[k]:!cfg.fields[k]}})} style={{cursor:"pointer"}}/>
              <span style={{color:MC.textSub}}>{lbl}</span>
            </label>
          ))}
        </div>
      </div>}

      {/* Main */}
      <div style={{flex:1,overflowY:"auto",padding:"10px 14px"}}>
        {/* Financials */}
        {cfg.showFinancials&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:8,marginBottom:10}}>
          {[
            cfg.stats.total&&["Total initiatives",total,"var(--text)"],
            cfg.stats.ideas&&["Ideas",ideaCount,"var(--purple)"],
            cfg.stats.pretotypes&&["Pretotypes",pretotypeCount,"var(--gold)"],
            cfg.stats.mvp&&["MVPs",mvpCount,"#1D9E75"],
            cfg.stats.ventures&&["Ventures",ventureCount,"var(--teal)"],
            cfg.stats.capitalDeployed&&["Capital deployed",fmt(totalDep),"var(--accent)"],
          ].filter(Boolean).map(([l,v,c])=>(
            <div key={l} style={{background:MC.card,borderRadius:8,padding:"9px 12px",border:"1px solid "+MC.cardBorder,textAlign:"center"}}>
              <div style={{fontSize:9,fontWeight:700,color:MC.textSub,letterSpacing:"0.5px",textTransform:"uppercase",marginBottom:3}}>{l}</div>
              <div style={{fontSize:20,fontWeight:700,color:c}}>{v}</div>
            </div>
          ))}
        </div>}

        {/* Stage bar */}
        {cfg.showDistribution&&<div style={{background:MC.card,borderRadius:8,padding:"8px 12px",border:"1px solid "+MC.cardBorder,marginBottom:10}}>
          <div style={{display:"flex",height:5,borderRadius:3,overflow:"hidden",gap:1,marginBottom:5}}>
            {visibleStages.map(s=>{const c=displayPortfolio.filter(p=>p.stage===s).length;if(!c||!visibleTotal)return null;const pct=(c/visibleTotal)*100;const m=STAGE_META[s];return <div key={s} title={s+": "+c} style={{width:pct+"%",background:m.color}}/>;  })}
          </div>
          <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
            {visibleStages.map(s=>{const c=displayPortfolio.filter(p=>p.stage===s).length;if(!c)return null;const m=STAGE_META[s];return <div key={s} style={{display:"flex",alignItems:"center",gap:3,fontSize:10,color:MC.textSub}}><div style={{width:5,height:5,borderRadius:"50%",background:m.color}}/>{m.short} <span style={{fontWeight:700,color:MC.text}}>{c}</span></div>;})}
          </div>
        </div>}

        {/* TABLE VIEW — each stage is a column, auto-split if too many */}
        {presentStyle==="table"&&<div style={{display:"grid",gridTemplateColumns:"repeat("+Math.min(SV_COLS.length,5)+",minmax(160px,1fr))",gap:8,overflowX:"auto"}}>
          {SV_COLS.map(col=>{
            const sunset_ideas = col.ideas.filter(p=>isSunset(p));
            // Auto-split: if > 6 ideas, use 2-col grid within the column
            const useMultiCol = col.ideas.length > 5;
            const cols = col.ideas.length > 10 ? 3 : col.ideas.length > 5 ? 2 : 1;
            return <div key={col.key}>
              {/* Column header */}
              <div style={{background:col.color,borderRadius:"7px 7px 0 0",padding:"8px 10px"}}>
                <div style={{fontSize:12,fontWeight:700,color:"#fff"}}>{col.label}</div>
                <div style={{fontSize:9,color:"rgba(255,255,255,0.65)",marginTop:1}}>{col.sub} · {col.ideas.length} initiatives{sunset_ideas.length>0?" · "+sunset_ideas.length+" sunsetted":""}</div>
              </div>
              <div style={{border:"1px solid "+MC.cardBorder,borderTop:"none",borderRadius:"0 0 7px 7px",overflow:"hidden"}}>
                {col.ideas.length===0&&<div style={{padding:"12px",textAlign:"center",fontSize:11,color:MC.textSub}}>—</div>}
                <div style={{display:useMultiCol?"grid":"block",gridTemplateColumns:useMultiCol?"repeat("+cols+",1fr)":"none"}}>
                  {col.ideas.map((idea,idx)=>{
                    const pt  = phaseTag(idea.stage,idea.phase);
                    const r   = RAG_META[idea.rag]||RAG_META["Amber"];
                    const sun = isSunset(idea);
                    const isExp = selectedIdea?.id===idea.id;
                    return <div key={idea.id} onClick={()=>setSelectedIdea(isExp?null:idea)}
                      style={{borderBottom:idx<col.ideas.length-1?"1px solid "+MC.tableBorder:"none",
                        padding:"12px 12px",cursor:"pointer",borderLeft:"3px solid "+col.color,
                        opacity:sun?0.4:1,background:isExp?(mprDark?"rgba(255,255,255,0.07)":col.color+"12"):"transparent"}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:4,marginBottom:6}}>
                        <div style={{fontSize:13,lineHeight:1.5,flex:1}}>
                          <span style={{fontWeight:700,color:MC.text}}>{cardTitle(idea)}</span>
                        </div>
                        {cfg.fields.rag&&<div style={{width:8,height:8,borderRadius:"50%",background:r.dot,flexShrink:0,marginTop:3}}/>}
                      </div>
                      <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:6}}>
                        {cfg.fields.phase&&<span style={{fontSize:10,fontWeight:700,background:pt.bg,color:pt.color,padding:"2px 7px",borderRadius:20}}>{pt.label}</span>}
                        {cfg.fields.lead&&idea.lead&&<span style={{fontSize:10,color:MC.textSub}}>{idea.lead}</span>}
                      </div>
                      {cfg.fields.capitalDeployed&&idea.capitalDeployed>0&&<div style={{fontSize:11,fontWeight:700,color:"#E85D04",marginBottom:5}}>{fmt(idea.capitalDeployed)}</div>}
                      {cfg.fields.milestones&&idea.milestones&&<div style={{fontSize:11,color:MC.textSub,lineHeight:1.5,marginBottom:5}}><span style={{fontWeight:700,color:mprDark?MC.textSub:"#444"}}>Update: </span>{idea.milestones}</div>}
                      {cfg.fields.nextStep&&idea.nextStep&&<div style={{fontSize:11,color:mprDark?"rgba(251,146,60,0.9)":col.color,lineHeight:1.5}}><span style={{fontWeight:700}}>Next: </span>{idea.nextStep}</div>}
                      {isExp&&<div style={{marginTop:8,paddingTop:8,borderTop:"1px solid "+MC.tableBorder}}>
                        {(idea.description||idea.valueProposition)&&<div style={{fontSize:11,color:MC.textSub,lineHeight:1.6,marginBottom:6}}><span style={{fontWeight:700,color:mprDark?MC.textSub:"#444"}}>Summary: </span>{idea.description}{idea.description&&idea.valueProposition?" ":""}{idea.valueProposition}</div>}
                        {idea.capitalNeeded>0&&<div style={{fontSize:11,color:"var(--gold)",fontWeight:600}}>Capital Needed: {fmt(idea.capitalNeeded)}</div>}
                      </div>}
                    </div>;
                  })}
                </div>
              </div>
            </div>;
          })}
        </div>}

        {/* CARDS VIEW */}
        {presentStyle==="cards"&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:10}}>
          {visiblePortfolio.map(idea=>{
            const m   = STAGE_META[idea.stage]||STAGE_META["Idea"];
            const r   = RAG_META[idea.rag]||RAG_META["Amber"];
            const sun = isSunset(idea);
            const isExp = selectedIdea?.id===idea.id;
            const pt  = phaseTag(idea.stage,idea.phase);
            return <div key={idea.id} onClick={()=>setSelectedIdea(isExp?null:idea)}
              style={{background:MC.card,borderRadius:9,padding:"14px 14px",border:"1px solid "+(isExp?m.color+"80":MC.cardBorder),
                cursor:"pointer",opacity:sun?0.4:1,borderLeft:"3px solid "+m.color}}>
              <div style={{display:"flex",justifyContent:"space-between",gap:4,marginBottom:7}}>
                <div style={{fontSize:13,lineHeight:1.5,flex:1}}>
                  <span style={{fontWeight:700,color:MC.text}}>{cardTitle(idea)}</span>
                </div>
                {cfg.fields.rag&&<div style={{width:8,height:8,borderRadius:"50%",background:r.dot,flexShrink:0,marginTop:3}}/>}
              </div>
              <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:7}}>
                <span style={{background:mprDark?m.darkBg:m.lightBg,color:mprDark?m.darkText:m.lightText,fontSize:10,fontWeight:700,padding:"2px 7px",borderRadius:20}}>{m.short}</span>
                {cfg.fields.phase&&<span style={{fontSize:10,fontWeight:700,background:pt.bg,color:pt.color,padding:"2px 6px",borderRadius:20}}>{pt.label}</span>}
              </div>
              {cfg.fields.lead&&idea.lead&&<div style={{fontSize:11,color:MC.textSub,marginBottom:5}}>{idea.lead}</div>}
              {cfg.fields.capitalDeployed&&idea.capitalDeployed>0&&<div style={{fontSize:11,fontWeight:700,color:"#E85D04",marginBottom:5}}>{fmt(idea.capitalDeployed)}</div>}
              {cfg.fields.milestones&&idea.milestones&&<div style={{fontSize:11,color:MC.textSub,lineHeight:1.5,marginBottom:5}}><span style={{fontWeight:700}}>Update: </span>{idea.milestones}</div>}
              {cfg.fields.nextStep&&idea.nextStep&&<div style={{fontSize:11,color:mprDark?"rgba(251,146,60,0.9)":m.color,lineHeight:1.5}}><span style={{fontWeight:700}}>Next: </span>{idea.nextStep}</div>}
              {isExp&&<div style={{marginTop:8,paddingTop:8,borderTop:"1px solid "+MC.tableBorder}}>
                {(idea.description||idea.valueProposition)&&<div style={{fontSize:11,color:MC.textSub,lineHeight:1.6,marginBottom:6}}><span style={{fontWeight:700,color:mprDark?MC.textSub:"#444"}}>Summary: </span>{idea.description}{idea.description&&idea.valueProposition?" ":""}{idea.valueProposition}</div>}
                {idea.capitalNeeded>0&&<div style={{fontSize:11,color:"var(--gold)",fontWeight:600}}>Capital Needed: {fmt(idea.capitalNeeded)}</div>}
              </div>}
            </div>;
          })}
        </div>}
      </div>
    </div>

    {/* Footer */}
    <div style={{padding:"5px 14px",borderTop:"1px solid "+MC.cardBorder,fontSize:10,color:MC.textSub,display:"flex",justifyContent:"space-between",background:mprDark?"rgba(0,0,0,0.2)":"rgba(255,255,255,0.6)",flexShrink:0}}>
      <span>Vanta by Trium · {total} initiatives</span>
      <span>Click any card to expand · Customise available to all</span>
    </div>
  </div>;
}


// ── DUPLICATE MODAL ───────────────────────────────────────────────────────────
function DuplicateModal({ duplicates, onClose }) {
  if (!duplicates || duplicates.length === 0) return null;
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:300,padding:20}}>
      <div style={{...card,maxWidth:500,width:"100%"}}>
        <div style={{fontSize:17,fontWeight:700,marginBottom:6,color:"var(--gold)"}}>⚠ Duplicate initiatives detected</div>
        <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:16,lineHeight:1.6}}>The following initiative names appear more than once in your Portfolio Overview sheet. Please review and clean up the sheet directly.</div>
        <div style={{display:"grid",gap:8,marginBottom:18}}>
          {duplicates.map(name=>(
            <div key={name} style={{padding:"8px 12px",background:"var(--goldBg)",borderRadius:7,fontSize:13,fontWeight:600,color:"var(--gold)"}}>{name}</div>
          ))}
        </div>
        <button onClick={onClose} style={{...btn(true),fontSize:14}}>Understood — close</button>
      </div>
    </div>
  );
}

// ── EDIT MODAL ────────────────────────────────────────────────────────────────
function EditModal({ idea, dark, isMobile, onSave, onClose }) {
  const [draft, setDraft] = useState({ ...idea });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const F = (field, label, type = "text", options) => (
    <div key={field}>
      <label style={lbl}>{label}</label>
      {options
        ? <select value={draft[field] ?? ""} onChange={e => setDraft(d => ({ ...d, [field]: e.target.value }))} style={{ ...IS, resize: "none", cursor: "pointer" }}>
            {options.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        : type === "textarea"
          ? <textarea value={draft[field] ?? ""} onChange={e => setDraft(d => ({ ...d, [field]: e.target.value }))} style={{ ...IS, minHeight: 70 }} />
          : <input type={type} value={draft[field] ?? ""} onChange={e => setDraft(d => ({ ...d, [field]: type === "number" ? (parseFloat(e.target.value) || null) : e.target.value }))} style={{ ...IS, resize: "none" }} />
      }
    </div>
  );

  const save = async () => {
    setSaving(true); setErr("");
    try {
      const changes = {};
      for (const k of Object.keys(draft)) {
        if (draft[k] !== idea[k]) changes[k] = draft[k];
      }
      if (Object.keys(changes).length > 0) await onSave(idea.id, changes);
      onClose();
    } catch(e) { setErr(e.message); }
    setSaving(false);
  };

  const panelW = isMobile ? "100vw" : 600;
  return (
    <div style={{ position:"fixed", inset:0, zIndex:400, display:"flex", justifyContent:"flex-end", background:"rgba(0,0,0,0.45)" }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width:panelW, maxWidth:"100vw", height:"100vh", overflowY:"auto", background:"var(--card)", borderLeft:"1px solid var(--cardBorder)", display:"flex", flexDirection:"column" }}>
        {/* Header */}
        <div style={{ padding:"18px 22px", borderBottom:"1px solid var(--cardBorder)", display:"flex", justifyContent:"space-between", alignItems:"center", position:"sticky", top:0, background:"var(--card)", zIndex:1 }}>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.5px" }}>Edit Initiative</div>
            <div style={{ fontSize:17, fontWeight:700, marginTop:2 }}>{idea.name}</div>
          </div>
          <button onClick={onClose} style={{ ...btn(false), padding:"6px 12px", fontSize:13 }}>✕ Close</button>
        </div>

        {/* Body */}
        <div style={{ padding:"20px 22px", flex:1, display:"flex", flexDirection:"column", gap:20 }}>
          {err && <div style={{ color:"var(--red)", background:"var(--redBg)", padding:"10px 14px", borderRadius:8, fontSize:13 }}>{err}</div>}

          {/* Core Identity */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Core Identity</div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              {F("name","Short name")}
              {F("origination","Origination channel")}
              {F("inceptionYear","Inception year","number")}
              {F("sector","Sector / Theme")}
              {F("lead","Lead")}
              {F("source","Source",undefined,["internal","external"])}
            </div>
          </div>

          {/* Stage & Status */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Stage & Status</div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              {F("stage","Stage",undefined,STAGES)}
              {F("phase","Phase",undefined,["IC","In-development","Live","Sunsetted","Reserved","Awaiting Review"])}
              {F("rag","RAG Status",undefined,["Green","Amber","Red"])}
              {F("ragDriver","RAG Driver",undefined,["Product","Tech","GTM","People","Legal/Regulatory","Other"])}
              {F("rating","Rating (1–5)","number")}
              {F("assessmentStatus","Assessment Status",undefined,["not_assessed","awaiting","assessed"])}
            </div>
            <div style={{ marginTop:12 }}>{F("assessmentScore","Assessment Score (0–100)","number")}</div>
          </div>

          {/* Financials */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Financials</div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              {F("capitalNeeded","Capital Needed (₦)","number")}
              {F("capitalDeployed","Capital Deployed (₦)","number")}
              {F("capitalSource","Capital Source")}
              {F("burnRate","Monthly Burn (₦)","number")}
              {F("revenueMtd","Revenue MTD (₦000)","number")}
            </div>
          </div>

          {/* Problem & Solution */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Problem & Solution</div>
            <div style={{ display:"grid", gap:12 }}>
              {F("description","Problem Statement","textarea")}
              {F("valueProposition","Value Proposition","textarea")}
              {F("targetCustomer","Target Customer","textarea")}
              {F("expectedRevenue","Expected Path to Value","textarea")}
            </div>
          </div>

          {/* Value Metrics */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Value Metrics</div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              {F("valueMetric1","Metric 1 Label")}
              {F("valueMetricResult1","Metric 1 Result")}
              {F("valueMetric2","Metric 2 Label")}
              {F("valueMetricResult2","Metric 2 Result")}
              {F("valueMetric3","Metric 3 Label")}
              {F("valueMetricResult3","Metric 3 Result")}
              {F("mostImportantMetric","Most Important Metric")}
              {F("valueRealizationType","Value Realization Type")}
              {F("valueRealizationTimeline","Value Realization Timeline")}
            </div>
          </div>

          {/* Progress */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Progress</div>
            <div style={{ display:"grid", gap:12 }}>
              {F("milestones","Milestones Achieved","textarea")}
              {F("nextStep","Next Milestones","textarea")}
              {F("keyMetrics","Key Metrics (stage-appropriate)","textarea")}
            </div>
          </div>

          {/* Risks & Flags */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Risks & Flags</div>
            <div style={{ display:"grid", gap:12 }}>
              {F("strategicPartnerDependency","Strategic Partner Dependency","textarea")}
              {F("regulatoryFlag","Regulatory / Compliance Flag","textarea")}
            </div>
          </div>

          {/* Links */}
          <div>
            <div style={{ fontWeight:700, fontSize:14, marginBottom:12, color:"var(--textMuted)", textTransform:"uppercase", letterSpacing:"0.4px" }}>Links</div>
            {F("phaseGateLink","Phase Gate Evidence Link")}
          </div>

          <div style={{ display:"flex", gap:10, paddingTop:8 }}>
            <button onClick={save} disabled={saving} style={{ ...btn(true), flex:1, fontSize:14 }}>{saving ? "Saving…" : "Save changes"}</button>
            <button onClick={onClose} style={{ ...btn(false), fontSize:14 }}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────────────────────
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

// ── ASSESSMENT MODULE ─────────────────────────────────────────────────────────
const ASSESS_CRITERIA = [
  { key:"strategic_alignment",   label:"Strategic Alignment",   weight:20, guide:[
    "Does this idea adhere to our ideation themes?",
    "Is the idea consistent with our long-term vision and goals?",
    "Does the idea fit into our strategy wheel, starting with our discriminating capabilities?",
  ]},
  { key:"customer_problem",      label:"Customer-Problem",      weight:20, guide:[
    "Does the idea solve a real and specific problem that customers or partners face?",
    "Is the solution something customers would be willing to adopt and pay for?",
    "How well does the solution match the needs and expectations of the target audience?",
  ]},
  { key:"solution_fit",          label:"Solution Fit",          weight:15, guide:[
    "Can this idea increase our customer base and help us launch in new markets?",
    "Is the estimated market size large enough to make this an attractive opportunity?",
    "Do we understand the market dynamics well enough to become a leading player?",
  ]},
  { key:"market_opportunity",    label:"Market Opportunity",    weight:15, guide:[
    "What makes this idea unique versus existing competitors' offerings?",
    "Does this idea meaningfully improve processes, enhance or introduce new products?",
    "Can this idea make a significant impact in the market and in people's lives?",
  ]},
  { key:"differentiation",       label:"Differentiation",       weight:10, guide:[
    "How can this idea continue to grow and remain relevant in the future?",
    "How strong / mature is the competition in this space?",
    "Can we entrench our position and defend against disruption / disintermediation?",
  ]},
  { key:"sustainable_advantage", label:"Sustainable Advantage", weight:10, guide:[
    "Do we have the resources to bring the idea to life?",
    "Do we have or can we easily acquire the technology or expertise to make this idea work?",
    "Are there any obstacles that can impede successful implementation of the idea?",
  ]},
  { key:"feasibility",           label:"Feasibility",           weight:10, guide:[
    "Can we build on this idea with additional features / capabilities / offerings?",
    "How easily can this idea expand into new markets / industries / customer segments?",
  ]},
];

function getGrade(score) {
  if (score >= 86) return { grade:"A*", label:"Outstanding",      color:"#1D9E75" };
  if (score >= 76) return { grade:"A",  label:"Excellent",        color:"#185FA5" };
  if (score >= 66) return { grade:"B",  label:"Good",             color:"#534AB7" };
  if (score >= 57) return { grade:"C",  label:"Average",          color:"#BA7517" };
                   return { grade:"D",  label:"Below Threshold",  color:"#E24B4A" };
}

function parseIdeaExcel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type:"array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:"" });
        let headerIdx = -1;
        for (let i = 0; i < Math.min(6, rows.length); i++) {
          if (rows[i].filter(c => String(c).trim()).length > 3) { headerIdx = i; break; }
        }
        if (headerIdx < 0) { reject(new Error("Could not detect header row")); return; }
        const headers = rows[headerIdx].map(h => String(h).toLowerCase().trim());
        const col = (ps) => headers.findIndex(h => ps.some(p => h.includes(p)));
        const fm = {
          name:    col(["idea name","idea's name","name of idea"]),
          sub:     col(["submitted by","submitter","your name"]),
          sector:  col(["sector","idea node","theme","industry"]),
          desc:    col(["what is your idea","description","idea description"]),
          problem: col(["problem","what problem"]),
          sol:     col(["solution","what is your solution","proposed solution"]),
          similar: col(["similar solution","competitor","does a similar"]),
          target:  col(["target customer","who is the solution","target user"]),
          gtm:     col(["go to market","go-to-market","how will we go to market"]),
          mono:    col(["monetiz","revenue model","how will we monetize"]),
          extra:   col(["additional","any additional","other"]),
        };
        const g = (row, key) => fm[key] >= 0 ? String(row[fm[key]] || "").trim() : "";
        const ideas = rows.slice(headerIdx + 1).map((row, i) => {
          const name = g(row,"name");
          if (name.length < 2) return null;
          if (!g(row,"desc") && !g(row,"problem") && !g(row,"sol")) return null;
          return {
            id: "upload_" + Date.now() + "_" + i,
            name, submitter: g(row,"sub"), sector: g(row,"sector"),
            description: g(row,"desc"), problem: g(row,"problem"),
            solution: g(row,"sol"), similarSolutions: g(row,"similar"),
            targetCustomer: g(row,"target"), goToMarket: g(row,"gtm"),
            monetization: g(row,"mono"), additional: g(row,"extra"),
            assessmentStatus: "not_assessed", _source: "upload",
          };
        }).filter(Boolean);
        resolve(ideas);
      } catch(e) { reject(e); }
    };
    reader.onerror = () => reject(new Error("File read error"));
    reader.readAsArrayBuffer(file);
  });
}

function AssessmentHub({ portfolio, onUpdateIdea, dark, isMobile, isAdmin }) {
  const [subView,    setSubView]    = useState("queue");
  const cvxAssessments               = useQuery(api.assessments.list);
  const cvxUsers                     = useQuery(api.userRoles.list);
  const saveAssessmentMut            = useMutation(api.assessments.save);
  const assessments                  = cvxAssessments ?? [];
  const allAssessorNames             = (cvxUsers ?? []).map(u => u.name || u.email).filter(Boolean);
  const [queueItems, setQueueItems]  = useState(() => LS.get("vanta_assess_queue") || []);
  const [assessing,  setAssessing]  = useState(null);
  const [aiLoading,  setAiLoading]  = useState(false);
  const [aiErr,      setAiErr]      = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitOk,   setSubmitOk]   = useState("");
  const [markingAssessed, setMarkingAssessed] = useState(null);
  const [overrideScore,   setOverrideScore]   = useState("");
  const [logSearch,    setLogSearch]    = useState("");
  const [logScoreType, setLogScoreType] = useState("human");
  const [showGuide,    setShowGuide]    = useState(false);
  const [guideActive,  setGuideActive]  = useState(null);
  const [showManual, setShowManual] = useState(false);
  const [manual,     setManual]     = useState({ name:"",sector:"",submitter:"",description:"",problem:"",solution:"",targetCustomer:"",goToMarket:"",monetization:"",similarSolutions:"" });
  const xlsxRef = useRef();

  useEffect(() => { LS.set("vanta_assess_queue", queueItems); }, [queueItems]);

  const portfolioQueue = portfolio.filter(p => p.assessmentStatus !== "assessed");
  const uploadQueue    = queueItems.filter(q => !portfolio.find(p => p.name.toLowerCase() === q.name.toLowerCase()));
  const allQueue       = [
    ...portfolioQueue.map(p => ({ ...p, _source:"portfolio" })),
    ...uploadQueue,
  ];
  const qCount   = allQueue.length;
  const logCount = assessments.length;
  const avgScore = logCount > 0 ? Math.round(assessments.reduce((s,a) => s + a.humanTotal, 0) / logCount) : null;

  const startAssess = (idea) => {
    setAssessing({
      idea,
      assessorName: "", assessorRole: "",
      aiResult: null, aiTotal: 0,
      humanScores: Object.fromEntries(ASSESS_CRITERIA.map(c => [c.key, { score: c.weight * 0.5 | 0, action: null, reason: "", rationale: "" }])),
      overallComments: "", keyStrengths: [], keyRisks: [],
    });
    setAiErr(""); setSubmitOk(""); setSubView("assess");
  };

  const runAI = async () => {
    if (!assessing) return;
    setAiLoading(true); setAiErr("");
    const { idea } = assessing;
    const ctx = [
      idea.description||idea.problem||"", idea.solution||"",
      idea.targetCustomer||"", idea.goToMarket||"",
      idea.monetization||idea.expectedRevenue||"",
      idea.similarSolutions||"", idea.additional||"",
    ].filter(Boolean).join("\n\n");

    const prompt = `You are a strict African venture capital analyst evaluating a business idea for Trium Limited, a Nigerian venture studio. Most ideas should score C or D. A* is extremely rare. Penalise vagueness, hype, saturation, copy-paste Western models, and poor Nigeria/Africa realism.

Idea Name: "${idea.name || "Unnamed"}"
Context:
${ctx.slice(0, 3500)}

Score across exactly 7 criteria. Each score must be an integer within the allowed range.

Reply ONLY with valid JSON (no markdown):
{
  "criteria": {
    "strategic_alignment": {"score": <0-20 integer>, "rationale": "<2-3 sentences>"},
    "customer_problem": {"score": <0-20 integer>, "rationale": "<2-3 sentences>"},
    "market_opportunity": {"score": <0-15 integer>, "rationale": "<2-3 sentences>"},
    "differentiation": {"score": <0-15 integer>, "rationale": "<2-3 sentences>"},
    "sustainable_advantage": {"score": <0-10 integer>, "rationale": "<2-3 sentences>"},
    "feasibility": {"score": <0-10 integer>, "rationale": "<2-3 sentences>"},
    "scalability": {"score": <0-10 integer>, "rationale": "<2-3 sentences>"}
  },
  "overall_comments": "<3-4 sentence overall verdict>",
  "key_strengths": ["<strength 1>", "<strength 2>", "<strength 3>"],
  "key_risks": ["<risk 1>", "<risk 2>", "<risk 3>"]
}`;

    try {
      const text = await callClaude(prompt, 2048);
      const data = parseJSON(text);
      const aiTotal = ASSESS_CRITERIA.reduce((s, c) => s + (data.criteria?.[c.key]?.score || 0), 0);
      setAssessing(prev => ({
        ...prev,
        aiResult: data,
        aiTotal,
        humanScores: Object.fromEntries(ASSESS_CRITERIA.map(c => [c.key, {
          score:    data.criteria?.[c.key]?.score ?? 0,
          action:   "accepted",
          reason:   "",
          rationale: data.criteria?.[c.key]?.rationale || "",
        }])),
        overallComments: data.overall_comments || "",
        keyStrengths: data.key_strengths || [],
        keyRisks:     data.key_risks || [],
      }));
    } catch(e) { setAiErr("AI scoring failed: " + e.message); }
    setAiLoading(false);
  };

  const updScore = (key, field, value) =>
    setAssessing(prev => ({
      ...prev,
      humanScores: { ...prev.humanScores, [key]: { ...prev.humanScores[key], [field]: value } },
    }));

  const submitAssessment = async () => {
    if (!assessing || !assessing.assessorName.trim() || !assessing.aiResult) return;
    const { idea, assessorName, assessorRole, humanScores, aiTotal, overallComments, keyStrengths, keyRisks } = assessing;
    const humanTotal = ASSESS_CRITERIA.reduce((s, c) => s + (humanScores[c.key]?.score ?? 0), 0);
    const entry = {
      key:       "asmnt_" + Date.now(),
      ideaName:  idea.name,
      submitter: idea.submitter || idea.lead || "—",
      sector:    idea.sector || "—",
      assessorName, assessorRole,
      date:      new Date().toLocaleDateString("en-GB", { day:"2-digit", month:"short", year:"numeric" }),
      aiTotal, humanTotal,
      aiGrade:   getGrade(aiTotal).grade,
      humanGrade: getGrade(humanTotal).grade,
      overallComments: overallComments || "",
      keyStrengths: keyStrengths || [],
      keyRisks:     keyRisks || [],
      criteria: Object.fromEntries(ASSESS_CRITERIA.map(c => [c.key, {
        label:     c.label,
        weight:    c.weight,
        aiScore:   assessing.aiResult?.criteria?.[c.key]?.score ?? 0,
        humanScore: humanScores[c.key]?.score ?? 0,
        action:    humanScores[c.key]?.action || "accepted",
        reason:    humanScores[c.key]?.reason || "",
        rationale: humanScores[c.key]?.rationale || "",
      }])),
    };

    setSubmitting(true);
    await saveAssessmentMut(entry);

    if (idea._source === "portfolio" && onUpdateIdea)
      onUpdateIdea(idea.id, { assessmentStatus:"assessed", assessmentScore: humanTotal }, "assessmentStatus", idea.assessmentStatus, "assessed");
    if (idea._source === "upload")
      setQueueItems(prev => prev.filter(q => q.id !== idea.id));

    try { await fetch("/api/assess", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(entry) }); }
    catch(e) { /* fail silently — assessment is in localStorage */ }

    setSubmitOk("✓ Assessment saved · " + humanTotal + "/100 · Grade " + getGrade(humanTotal).grade + " — " + getGrade(humanTotal).label);
    setAssessing(null);
    setSubView("log");
    setSubmitting(false);
  };

  const buildAssessmentMatrix = (scoreType) => {
    // ordered unique idea names (chronological order of first assessment)
    const ideaOrder = [];
    const seenIdeas = new Set();
    [...assessments].reverse().forEach(a => {
      if (!seenIdeas.has(a.ideaName)) { seenIdeas.add(a.ideaName); ideaOrder.push(a.ideaName); }
    });

    // lookup: ideaName → assessorName → assessment record
    const lookup = {};
    assessments.forEach(a => {
      if (!lookup[a.ideaName]) lookup[a.ideaName] = {};
      lookup[a.ideaName][a.assessorName] = a;
    });

    const rows = [];
    ideaOrder.forEach(ideaName => {
      const byAssessor = lookup[ideaName] || {};
      // merge userRoles list + any assessors from records not in userRoles
      const assessorSet = [...allAssessorNames];
      Object.keys(byAssessor).forEach(n => { if (!assessorSet.includes(n)) assessorSet.push(n); });
      // if no assessors configured yet, fall back to just the ones who have assessed
      const list = assessorSet.length ? assessorSet : Object.keys(byAssessor);

      list.forEach((assessorName, idx) => {
        const a = byAssessor[assessorName];
        rows.push([
          idx === 0 ? ideaName : "",
          assessorName,
          ...ASSESS_CRITERIA.map(c => a ? ((a.criteria||{})[c.key]?.[scoreType === "human" ? "humanScore" : "aiScore"] ?? "") : ""),
          a ? (scoreType === "human" ? a.humanTotal : a.aiTotal) : "",
          a ? (scoreType === "human" ? a.humanGrade : a.aiGrade) : "",
        ]);
      });
    });
    return rows;
  };

  const exportXLSX = () => {
    if (!assessments.length) return;
    const criteriaLabels = ASSESS_CRITERIA.map(c => c.label);

    const humanHdrs = ["Idea Name", "Assessor", ...criteriaLabels, "Human Total", "Grade"];
    const aiHdrs    = ["Idea Name", "Assessor", ...criteriaLabels, "AI Total",    "AI Grade"];

    const humanRows = buildAssessmentMatrix("human");
    const aiRows    = buildAssessmentMatrix("ai");

    const wb = XLSX.utils.book_new();

    const wsH = XLSX.utils.aoa_to_sheet([humanHdrs, ...humanRows]);
    wsH["!cols"] = humanHdrs.map(h => ({ wch: Math.max(14, h.length + 4) }));
    XLSX.utils.book_append_sheet(wb, wsH, "Human Scores");

    const wsA = XLSX.utils.aoa_to_sheet([aiHdrs, ...aiRows]);
    wsA["!cols"] = aiHdrs.map(h => ({ wch: Math.max(14, h.length + 4) }));
    XLSX.utils.book_append_sheet(wb, wsA, "AI Scores");

    XLSX.writeFile(wb, `Trium_Assessments_${new Date().toISOString().slice(0,10)}.xlsx`);
  };

  const exportCSV = () => {
    if (!assessments.length) return;
    const hdrs = ["Idea Name","Submitter","Sector","Assessor","Role","Date","AI Total","Human Total","Grade","Overall Comments"];
    const rows = assessments.map(a => [
      `"${(a.ideaName||"").replace(/"/g,'""')}"`,
      `"${(a.submitter||"").replace(/"/g,'""')}"`,
      `"${(a.sector||"").replace(/"/g,'""')}"`,
      `"${(a.assessorName||"").replace(/"/g,'""')}"`,
      `"${(a.assessorRole||"").replace(/"/g,'""')}"`,
      a.date, a.aiTotal, a.humanTotal, a.humanGrade,
      `"${(a.overallComments||"").replace(/"/g,'""')}"`,
    ]);
    const csv = [hdrs.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type:"text/csv" });
    const url  = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `Trium_Assessments_${new Date().toISOString().slice(0,10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  const handleXLSXUpload = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    try {
      const ideas = await parseIdeaExcel(file);
      if (!ideas.length) { alert("No valid ideas found in the file."); return; }
      setQueueItems(prev => {
        const existing = new Set(prev.map(q => q.name.toLowerCase()));
        return [...prev, ...ideas.filter(i => !existing.has(i.name.toLowerCase()))];
      });
      alert(`✓ ${ideas.length} idea${ideas.length > 1 ? "s" : ""} added to the assessment queue.`);
    } catch(e) { alert("Excel parse error: " + e.message); }
    e.target.value = "";
  };

  const addManual = () => {
    if (!manual.name.trim()) return;
    setQueueItems(prev => [...prev, { ...manual, id:"manual_"+Date.now(), assessmentStatus:"not_assessed", _source:"upload" }]);
    setManual({ name:"",sector:"",submitter:"",description:"",problem:"",solution:"",targetCustomer:"",goToMarket:"",monetization:"",similarSolutions:"" });
    setShowManual(false);
  };

  const tabStyle = (active) => ({
    padding:"8px 20px", fontSize:13, fontWeight: active?700:400,
    border:"none", borderBottom: active?"2px solid var(--accent)":"2px solid transparent",
    background:"transparent", color: active?"var(--accent)":"var(--textMuted)",
    cursor:"pointer", fontFamily:"inherit", transition:"color 0.13s",
  });

  const renderQueue = () => (
    <div>
      <div style={{display:"grid",gridTemplateColumns:isMobile?"repeat(2,1fr)":"repeat(3,1fr)",gap:10,marginBottom:20}}>
        {[
          ["In Queue", qCount, "Pending assessment"],
          ["Completed", logCount, "Assessment records"],
          ["Avg Score", avgScore != null ? avgScore+"/100" : "—", "Human-adjusted"],
        ].map(([label,value,sub]) => (
          <div key={label} style={{background:"var(--card)",border:"1px solid var(--cardBorder)",borderRadius:10,padding:"14px 16px",textAlign:"center"}}>
            <div style={{fontSize:10,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.5px",textTransform:"uppercase",marginBottom:4}}>{label}</div>
            <div style={{fontSize:22,fontWeight:700,color:"var(--text)",lineHeight:1.1}}>{value}</div>
            <div style={{fontSize:11,color:"var(--textDim)",marginTop:2}}>{sub}</div>
          </div>
        ))}
      </div>

      <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap"}}>
        <button onClick={() => xlsxRef.current?.click()} style={{...btn(true),display:"flex",alignItems:"center",gap:6}}>↑ Bulk Upload Excel</button>
        <input ref={xlsxRef} type="file" accept=".xlsx,.xls" style={{display:"none"}} onChange={handleXLSXUpload}/>
        <button onClick={() => setShowManual(m=>!m)} style={{...btn(false),display:"flex",alignItems:"center",gap:6}}>{showManual?"✕ Cancel":"+ Add Idea Manually"}</button>
      </div>

      {showManual && (
        <div style={{...card,marginBottom:18}}>
          <div style={{fontWeight:700,fontSize:14,marginBottom:14}}>Add Idea Manually</div>
          <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:12}}>
            {[
              ["Idea Name *", "name", "text"],
              ["Submitted By", "submitter", "text"],
              ["Sector / Theme", "sector", "text"],
              ["Description / Overview", "description", "text"],
              ["Problem Statement", "problem", "text"],
              ["Proposed Solution", "solution", "text"],
              ["Target Customers", "targetCustomer", "text"],
              ["Go-to-Market", "goToMarket", "text"],
              ["Monetization", "monetization", "text"],
              ["Similar Solutions / Competitors", "similarSolutions", "text"],
            ].map(([label, key]) => (
              <div key={key}>
                <div style={lbl}>{label}</div>
                <input style={IS} value={manual[key]} onChange={e => setManual(m => ({...m, [key]: e.target.value}))} placeholder={label.replace(" *","")}/>
              </div>
            ))}
          </div>
          <button onClick={addManual} disabled={!manual.name.trim()} style={{...btn(true),marginTop:14,opacity:manual.name.trim()?1:0.5}}>Add to Queue</button>
        </div>
      )}

      {allQueue.length === 0 ? (
        <div style={{...card,textAlign:"center",padding:"44px 24px",color:"var(--textMuted)"}}>
          <div style={{fontSize:32,marginBottom:10}}>◈</div>
          <div style={{fontWeight:600,marginBottom:6}}>Assessment queue is empty</div>
          <div style={{fontSize:13,lineHeight:1.6}}>Ideas in the portfolio with "Not assessed" or "Awaiting" status appear here automatically.<br/>You can also bulk upload via Excel or add ideas manually above.</div>
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {allQueue.map(idea => (
            <div key={idea.id} style={{...card,padding:"16px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
              <div style={{flex:1,minWidth:0}}>
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4,flexWrap:"wrap"}}>
                  <span style={{fontWeight:700,fontSize:15}}>{idea.name}</span>
                  {idea._source==="upload"&&<span style={{background:"var(--purpleBg)",color:"var(--purple)",fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:12}}>Uploaded</span>}
                  {idea.assessmentStatus==="awaiting"&&<span style={{background:"var(--goldBg)",color:"var(--gold)",fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:12}}>⏳ Awaiting</span>}
                  {idea.stage&&<StageBadge stage={idea.stage} dark={dark}/>}
                </div>
                <div style={{fontSize:13,color:"var(--textMuted)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                  {idea.description||idea.problem||"No description"}
                </div>
                {(idea.sector||(idea.lead||idea.submitter))&&(
                  <div style={{display:"flex",gap:8,marginTop:4}}>
                    {idea.sector&&<span style={{fontSize:12,color:"var(--textDim)"}}>{idea.sector}</span>}
                    {(idea.lead||idea.submitter)&&<span style={{fontSize:12,color:"var(--textDim)"}}>· {idea.lead||idea.submitter}</span>}
                  </div>
                )}
              </div>
              <div style={{display:"flex",gap:8,alignItems:"center",flexShrink:0,flexWrap:"wrap"}}>
                {idea._source==="upload"&&<button onClick={()=>setQueueItems(prev=>prev.filter(q=>q.id!==idea.id))} style={{...btn(false),fontSize:12,padding:"6px 12px",color:"var(--textDim)"}}>Remove</button>}
                {isAdmin&&idea._source==="portfolio"&&(
                  markingAssessed===idea.id
                    ? <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
                        <input type="number" min="0" max="100" placeholder="Score 0–100 (optional)" value={overrideScore} onChange={e=>setOverrideScore(e.target.value)}
                          style={{...IS,width:160,fontSize:12,padding:"5px 8px"}}/>
                        <button onClick={async()=>{
                          const sc=overrideScore===""?null:Number(overrideScore);
                          if(onUpdateIdea) await onUpdateIdea(idea.id,{assessmentStatus:"assessed",assessmentScore:sc},"assessmentStatus",idea.assessmentStatus,"assessed");
                          setMarkingAssessed(null);setOverrideScore("");
                        }} style={{...btn(true),fontSize:12,padding:"5px 12px"}}>✓ Save</button>
                        <button onClick={()=>{setMarkingAssessed(null);setOverrideScore("");}} style={{...btn(false),fontSize:12,padding:"5px 10px"}}>✕</button>
                      </div>
                    : <button onClick={()=>{setMarkingAssessed(idea.id);setOverrideScore("");}} style={{...btn(false),fontSize:12,padding:"6px 12px",color:"var(--teal)",border:"1px solid rgba(29,158,117,0.35)"}}>✓ Mark Assessed</button>
                )}
                <button onClick={() => startAssess(idea)} style={{...btn(true),fontSize:13}}>Start Assessment →</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderAssess = () => {
    if (!assessing) return (
      <div style={{...card,textAlign:"center",padding:"44px 24px",color:"var(--textMuted)"}}>
        <div style={{fontWeight:600,marginBottom:8}}>No idea selected</div>
        <div style={{fontSize:13,marginBottom:16}}>Select an idea from the Queue tab to start an assessment.</div>
        <button onClick={() => setSubView("queue")} style={{...btn(false)}}>← Go to Queue</button>
      </div>
    );
    const { idea, assessorName, assessorRole, aiResult, humanScores, overallComments } = assessing;
    const humanTotal = ASSESS_CRITERIA.reduce((s, c) => s + (humanScores[c.key]?.score ?? 0), 0);
    const gradeInfo  = getGrade(humanTotal);
    const canSubmit  = assessorName.trim() && aiResult && ASSESS_CRITERIA.every(c => humanScores[c.key]?.action);

    return (
      <div>
        {/* ── Assessment Guide Modal ─────────────────────────────── */}
        {showGuide && (
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:1000,display:"flex",alignItems:"flex-start",justifyContent:"flex-end"}}
            onClick={e=>{if(e.target===e.currentTarget){setShowGuide(false);setGuideActive(null);}}}>
            <div style={{width:isMobile?"100%":"480px",height:"100%",background:"var(--cardBg)",overflowY:"auto",boxShadow:"-4px 0 32px rgba(0,0,0,0.25)",display:"flex",flexDirection:"column"}}>
              <div style={{padding:"20px 24px",borderBottom:"1px solid var(--cardBorder)",display:"flex",alignItems:"center",justifyContent:"space-between",position:"sticky",top:0,background:"var(--cardBg)",zIndex:1}}>
                <div>
                  <div style={{fontSize:17,fontWeight:900}}>Assessment Guide</div>
                  <div style={{fontSize:12,color:"var(--textMuted)",marginTop:2}}>Scoring criteria &amp; considerations</div>
                </div>
                <button onClick={()=>{setShowGuide(false);setGuideActive(null);}} style={{background:"none",border:"none",color:"var(--textMuted)",cursor:"pointer",fontSize:20,lineHeight:1,padding:4}}>✕</button>
              </div>
              <div style={{padding:"16px 24px",flex:1}}>
                {ASSESS_CRITERIA.map((c,i) => {
                  const isOpen = guideActive === c.key;
                  return (
                    <div key={c.key} style={{marginBottom:8,borderRadius:10,border:"1px solid var(--cardBorder)",overflow:"hidden"}}>
                      <button onClick={()=>setGuideActive(isOpen ? null : c.key)}
                        style={{width:"100%",display:"flex",alignItems:"center",gap:12,padding:"12px 16px",background:isOpen?"var(--accentBg)":"var(--inputBg)",border:"none",cursor:"pointer",textAlign:"left"}}>
                        <div style={{width:24,height:24,borderRadius:"50%",background:"var(--accent)",color:"#fff",fontSize:11,fontWeight:900,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{i+1}</div>
                        <div style={{flex:1}}>
                          <div style={{fontSize:13,fontWeight:700,color:"var(--text)"}}>{c.label}</div>
                          <div style={{fontSize:11,color:"var(--textMuted)"}}>Weight: {c.weight}/100</div>
                        </div>
                        <div style={{fontSize:14,color:"var(--textMuted)",transform:isOpen?"rotate(90deg)":"none",transition:"transform 0.15s"}}>›</div>
                      </button>
                      {isOpen && (
                        <div style={{padding:"14px 16px 16px",background:"var(--cardBg)",borderTop:"1px solid var(--cardBorder)"}}>
                          <div style={{fontSize:12,color:"var(--textMuted)",marginBottom:10,fontWeight:600,textTransform:"uppercase",letterSpacing:"0.5px"}}>Key considerations</div>
                          <ul style={{margin:0,padding:0,listStyle:"none",display:"flex",flexDirection:"column",gap:8}}>
                            {c.guide.map((pt,j)=>(
                              <li key={j} style={{display:"flex",gap:10,fontSize:13,color:"var(--text)",lineHeight:1.55}}>
                                <span style={{color:"var(--accent)",fontWeight:700,flexShrink:0,marginTop:1}}>•</span>
                                <span>{pt}</span>
                              </li>
                            ))}
                          </ul>
                          <div style={{marginTop:14,padding:"10px 12px",background:"var(--inputBg)",borderRadius:8,fontSize:12,color:"var(--textMuted)",lineHeight:1.55}}>
                            <strong>Scoring tip:</strong> Score 0–{c.weight}. Full marks ({c.weight}) = idea fully satisfies all considerations. Half marks ({Math.round(c.weight/2)}) = partially meets them. 0 = does not meet this criterion.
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

        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,marginBottom:20,flexWrap:"wrap"}}>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            <button onClick={() => { setAssessing(null); setSubView("queue"); }} style={{...btn(false),padding:"7px 14px",fontSize:13}}>← Queue</button>
            <div>
              <div style={{fontSize:18,fontWeight:700}}>{idea.name}</div>
              <div style={{fontSize:13,color:"var(--textMuted)"}}>{[idea.sector, idea.stage].filter(Boolean).join(" · ")}</div>
            </div>
          </div>
          <button onClick={()=>{setShowGuide(true); setGuideActive(ASSESS_CRITERIA[0].key);}}
            style={{...btn(false),padding:"7px 16px",fontSize:13,display:"flex",alignItems:"center",gap:6,border:"1px solid var(--accent)",color:"var(--accent)"}}>
            📋 Assessment Guide
          </button>
        </div>

        <div style={{...card,marginBottom:14}}>
          <div style={{fontWeight:700,marginBottom:12,fontSize:14,letterSpacing:"0.2px"}}>Idea Overview</div>
          <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:12}}>
            {[
              ["Problem", idea.description||idea.problem],
              ["Solution", idea.solution],
              ["Target Customers", idea.targetCustomer||idea.target],
              ["Go-to-Market", idea.goToMarket||idea.gtm],
              ["Monetization", idea.monetization||idea.expectedRevenue],
              ["Competitors / Similar", idea.similarSolutions||idea.similar],
            ].filter(([,v])=>v).map(([label,value])=>(
              <div key={label}>
                <div style={{...lbl,marginBottom:3}}>{label}</div>
                <div style={{fontSize:13,color:"var(--text)",lineHeight:1.55}}>{value}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{...card,marginBottom:14}}>
          <div style={{fontWeight:700,marginBottom:12,fontSize:14}}>Assessor Details</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <div>
              <div style={lbl}>Full Name *</div>
              <input style={IS} value={assessorName} onChange={e=>setAssessing(p=>({...p,assessorName:e.target.value}))} placeholder="Your full name"/>
            </div>
            <div>
              <div style={lbl}>Role / Title</div>
              <input style={IS} value={assessorRole} onChange={e=>setAssessing(p=>({...p,assessorRole:e.target.value}))} placeholder="e.g. Venture Analyst"/>
            </div>
          </div>
        </div>

        {!aiResult ? (
          <div style={{...card,marginBottom:14,textAlign:"center",padding:"32px 24px"}}>
            <div style={{fontWeight:700,fontSize:15,marginBottom:6}}>Generate AI Pre-Score</div>
            <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:18,lineHeight:1.6}}>
              Claude will evaluate this idea across 7 venture assessment criteria.<br/>You can accept, modify, or override each score before submitting.
            </div>
            {aiErr&&<div style={{fontSize:13,color:"var(--red)",marginBottom:14,background:"var(--redBg)",borderRadius:8,padding:"8px 14px"}}>{aiErr}</div>}
            <button onClick={runAI} disabled={aiLoading} style={{...btn(true),fontSize:14,padding:"11px 28px",opacity:aiLoading?0.7:1}}>
              {aiLoading?"Analysing…":"◈ Run AI Assessment"}
            </button>
          </div>
        ) : (
          <div>
            <div style={{...card,marginBottom:12,padding:"14px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:10}}>
              <div style={{display:"flex",alignItems:"center",gap:12}}>
                <span style={{fontSize:20,fontWeight:900,color:"var(--text)"}}>{humanTotal}<span style={{fontSize:13,fontWeight:400,color:"var(--textMuted)"}}>/100</span></span>
                <span style={{fontSize:15,fontWeight:700,color:gradeInfo.color}}>Grade {gradeInfo.grade} · {gradeInfo.label}</span>
              </div>
              <span style={{fontSize:12,color:"var(--textMuted)"}}>AI baseline: {assessing.aiTotal}/100 · {getGrade(assessing.aiTotal).grade}</span>
            </div>

            {ASSESS_CRITERIA.map(c => {
              const hs  = humanScores[c.key] || {};
              const aiS = assessing.aiResult?.criteria?.[c.key]?.score ?? 0;
              return (
                <div key={c.key} style={{...card,marginBottom:8,padding:"16px 20px"}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8,flexWrap:"wrap",gap:8}}>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontWeight:700,fontSize:14}}>{c.label}</span>
                      <button onClick={()=>{setShowGuide(true);setGuideActive(c.key);}}
                        title="View scoring guide for this criterion"
                        style={{background:"none",border:"1px solid var(--cardBorder)",borderRadius:5,padding:"2px 8px",fontSize:11,color:"var(--textMuted)",cursor:"pointer",fontFamily:"inherit"}}>Guide</button>
                    </div>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontSize:12,color:"var(--textMuted)"}}>max {c.weight}</span>
                      <span style={{fontSize:16,fontWeight:900,color:"var(--accent)"}}>{hs.score ?? aiS}<span style={{fontSize:12,fontWeight:400,color:"var(--textMuted)"}}>/{c.weight}</span></span>
                    </div>
                  </div>
                  {hs.rationale&&<div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.55,background:"var(--inputBg)",borderRadius:6,padding:"8px 12px",marginBottom:10}}>{hs.rationale}</div>}
                  <div style={{display:"flex",gap:8}}>
                    <button onClick={()=>{updScore(c.key,"action","accepted");updScore(c.key,"score",aiS);}}
                      style={{background:hs.action==="accepted"?"var(--tealBg)":"var(--inputBg)",color:hs.action==="accepted"?"var(--teal)":"var(--textMuted)",border:"none",borderRadius:7,padding:"6px 14px",fontSize:12,fontWeight:hs.action==="accepted"?700:400,cursor:"pointer",fontFamily:"inherit",transition:"all 0.13s"}}>
                      ✓ Accept ({aiS})
                    </button>
                    <button onClick={()=>updScore(c.key,"action","modified")}
                      style={{background:hs.action==="modified"?"var(--goldBg)":"var(--inputBg)",color:hs.action==="modified"?"var(--gold)":"var(--textMuted)",border:"none",borderRadius:7,padding:"6px 14px",fontSize:12,fontWeight:hs.action==="modified"?700:400,cursor:"pointer",fontFamily:"inherit",transition:"all 0.13s"}}>
                      ✎ Modify
                    </button>
                  </div>
                  {hs.action==="modified"&&(
                    <div style={{marginTop:10,display:"flex",gap:10,alignItems:"flex-end",flexWrap:"wrap"}}>
                      <div style={{width:100}}>
                        <div style={{...lbl,marginBottom:4}}>Score (0–{c.weight})</div>
                        <input type="number" min={0} max={c.weight} style={{...IS,padding:"8px 10px"}}
                          value={hs.score ?? aiS}
                          onChange={e=>updScore(c.key,"score",Math.min(c.weight,Math.max(0,parseInt(e.target.value)||0)))}/>
                      </div>
                      <div style={{flex:1,minWidth:160}}>
                        <div style={{...lbl,marginBottom:4}}>Reason for change</div>
                        <input style={IS} value={hs.reason||""} onChange={e=>updScore(c.key,"reason",e.target.value)} placeholder="Brief reason…"/>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <div style={{...card,marginBottom:14}}>
              <div style={lbl}>Overall Assessment Comments</div>
              <textarea rows={4} style={{...IS,minHeight:90}} value={overallComments}
                onChange={e=>setAssessing(p=>({...p,overallComments:e.target.value}))}
                placeholder="Overall observations, recommendations, and key takeaways…"/>
            </div>

            {submitOk&&<div style={{background:"var(--tealBg)",color:"var(--teal)",borderRadius:8,padding:"10px 16px",fontSize:13,fontWeight:600,marginBottom:14}}>{submitOk}</div>}
            <button onClick={submitAssessment} disabled={!canSubmit||submitting}
              style={{...btn(true),fontSize:15,padding:"12px 28px",opacity:(!canSubmit||submitting)?0.55:1}}>
              {submitting?"Saving…":"Submit Assessment"}
            </button>
            {!assessorName.trim()&&<div style={{fontSize:12,color:"var(--textMuted)",marginTop:6}}>Enter your name above to submit.</div>}
          </div>
        )}
      </div>
    );
  };

  const renderLog = () => {
    // build ordered idea list matching search
    const ideaOrder = [];
    const seenIdeas = new Set();
    [...assessments].reverse().forEach(a => {
      if (!seenIdeas.has(a.ideaName)) { seenIdeas.add(a.ideaName); ideaOrder.push(a.ideaName); }
    });

    const filteredIdeas = logSearch
      ? ideaOrder.filter(name => name.toLowerCase().includes(logSearch.toLowerCase()))
      : ideaOrder;

    // lookup: ideaName → assessorName → record
    const lookup = {};
    assessments.forEach(a => {
      if (!lookup[a.ideaName]) lookup[a.ideaName] = {};
      lookup[a.ideaName][a.assessorName] = a;
    });

    const thStyle = { padding:"8px 10px", fontSize:11, fontWeight:700, color:"var(--textMuted)", textAlign:"center", whiteSpace:"nowrap", borderBottom:"2px solid var(--cardBorder)", background:"var(--inputBg)" };
    const tdStyle = { padding:"7px 10px", fontSize:12, borderBottom:"1px solid var(--cardBorder)", textAlign:"center", color:"var(--text)" };
    const tdIdeaStyle = { padding:"10px 12px", fontSize:13, fontWeight:700, color:"var(--text)", borderBottom:"1px solid var(--cardBorder)", background:"var(--cardBg)", verticalAlign:"top", whiteSpace:"nowrap", maxWidth:200, overflow:"hidden", textOverflow:"ellipsis" };
    const tdAssessorStyle = { ...tdStyle, textAlign:"left", paddingLeft:14, color:"var(--textMuted)", fontStyle:"italic" };

    return (
      <div>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16,flexWrap:"wrap",gap:10}}>
          <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <input style={{...IS,maxWidth:240}} value={logSearch} onChange={e=>setLogSearch(e.target.value)} placeholder="Search by idea…"/>
            <div style={{display:"inline-flex",gap:2,background:"var(--inputBg)",borderRadius:8,padding:3,border:"1px solid var(--cardBorder)"}}>
              {[["human","Human Scores"],["ai","AI Scores"]].map(([id,lbl])=>(
                <button key={id} onClick={()=>setLogScoreType(id)} style={{...btn(logScoreType===id),padding:"5px 14px",fontSize:12,borderRadius:6,border:"none"}}>{lbl}</button>
              ))}
            </div>
          </div>
          <button onClick={exportXLSX} disabled={!assessments.length} style={{...btn(true),opacity:assessments.length?1:0.4}}>↓ Export Excel</button>
        </div>

        {filteredIdeas.length === 0 ? (
          <div style={{...card,textAlign:"center",padding:"44px 24px",color:"var(--textMuted)"}}>
            {assessments.length ? "No ideas match your search." : "No completed assessments yet. Start from the Queue tab."}
          </div>
        ) : (
          <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
              <thead>
                <tr>
                  <th style={{...thStyle,textAlign:"left",minWidth:160}}>Idea Name</th>
                  <th style={{...thStyle,textAlign:"left",minWidth:140}}>Assessor</th>
                  {ASSESS_CRITERIA.map(c=>(
                    <th key={c.key} style={{...thStyle,minWidth:80}}>{c.label}<br/><span style={{fontWeight:400,color:"var(--textDim)"}}>/{c.weight}</span></th>
                  ))}
                  <th style={{...thStyle,minWidth:60}}>Total</th>
                  <th style={{...thStyle,minWidth:50}}>Grade</th>
                </tr>
              </thead>
              <tbody>
                {filteredIdeas.map(ideaName => {
                  const byAssessor = lookup[ideaName] || {};
                  const assessorSet = [...allAssessorNames];
                  Object.keys(byAssessor).forEach(n => { if (!assessorSet.includes(n)) assessorSet.push(n); });
                  const list = assessorSet.length ? assessorSet : Object.keys(byAssessor);

                  return list.map((assessorName, idx) => {
                    const a = byAssessor[assessorName];
                    const total = a ? (logScoreType==="human" ? a.humanTotal : a.aiTotal) : null;
                    const grade = a ? (logScoreType==="human" ? a.humanGrade : a.aiGrade) : null;
                    const g = total != null ? getGrade(total) : null;

                    return (
                      <tr key={`${ideaName}-${assessorName}`} style={{background: idx%2===0?"var(--cardBg)":"var(--pageBg)"}}>
                        {idx === 0
                          ? <td style={tdIdeaStyle} rowSpan={list.length} title={ideaName}>{ideaName}</td>
                          : null
                        }
                        <td style={tdAssessorStyle}>{assessorName}</td>
                        {ASSESS_CRITERIA.map(c => {
                          const cr = a ? ((a.criteria||{})[c.key] || {}) : null;
                          const score = cr ? (logScoreType==="human" ? cr.humanScore : cr.aiScore) : null;
                          return <td key={c.key} style={tdStyle}>{score != null ? score : <span style={{color:"var(--textDim)"}}>—</span>}</td>;
                        })}
                        <td style={{...tdStyle,fontWeight:700,color:g?g.color:"var(--textDim)"}}>{total != null ? total : "—"}</td>
                        <td style={{...tdStyle,fontWeight:700,color:g?g.color:"var(--textDim)"}}>{grade || "—"}</td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16,flexWrap:"wrap",gap:12}}>
        <div>
          <div style={{fontSize:26,fontWeight:900,letterSpacing:"-0.5px"}}>TriumAssess</div>
          <div style={{fontSize:13,color:"var(--textMuted)",marginTop:2}}>Idea Assessment Centre · Trium Venture Studio</div>
        </div>
      </div>

      <div style={{borderBottom:"1px solid var(--cardBorder)",marginBottom:20,display:"flex"}}>
        {[
          ["queue",  "Queue",  qCount > 0 ? qCount     : null, "var(--accentBg)", "var(--accent)"],
          ["assess", "Assess", null, null, null],
          ["log",    "Log",    logCount > 0 ? logCount  : null, "var(--tealBg)",   "var(--teal)"],
        ].map(([id,label,badge,badgeBg,badgeColor]) => (
          <button key={id} onClick={() => setSubView(id)} style={tabStyle(subView===id)}>
            {label}
            {badge != null && <span style={{background:badgeBg,color:badgeColor,fontSize:10,fontWeight:700,padding:"1px 7px",borderRadius:10,marginLeft:5}}>{badge}</span>}
          </button>
        ))}
      </div>

      {subView==="queue"  && renderQueue()}
      {subView==="assess" && renderAssess()}
      {subView==="log"    && renderLog()}
    </div>
  );
}

const NAV=[
  {id:"dashboard",  label:"Dashboard",          icon:"◈"},
  {id:"mpr",        label:"Single View",        icon:"▦"},
  {id:"bank_view",  label:"Bank",               icon:"⊞"},
  {id:"intake",     label:"Idea Intake",        icon:"⊕"},
  {id:"assess",     label:"TriumAssess",        icon:"◈"},
  {id:"financials", label:"Financials",         icon:"₦"},
  {id:"risk",       label:"Risk Radar",         icon:"◉"},
  {id:"report",     label:"Monthly Report",     icon:"◧"},
  {id:"ask",        label:"AI Ask",             icon:"?"},
  {id:"decisions",  label:"Decisions",          icon:"⚑"},
  {id:"services",   label:"Services",           icon:"◇"},
  {id:"bank",       label:"Idea Bank",          icon:"⊟"},
  {id:"div1",       label:"── CRM ──",          icon:""},
  {id:"investors",  label:"Investor Database",  icon:"◎"},
  {id:"engagements",label:"Engagements",        icon:"◷"},
  {id:"fundraising",label:"Fundraising",        icon:"⊿"},
  {id:"crm",        label:"CRM Framework",      icon:"⊛"},
  {id:"div2",       label:"── Admin ──",        icon:"", adminOnly:true},
  {id:"team",       label:"Team Access",        icon:"⊹", adminOnly:true},
];

// ── TEAM ACCESS ───────────────────────────────────────────────────────────────
function TeamAccess() {
  const users        = useQuery(api.userRoles.list) ?? [];
  const setRoleMut   = useMutation(api.userRoles.set);
  const removeRoleMut= useMutation(api.userRoles.remove);
  const loading      = users === undefined;
  const [newEmail, setNewEmail] = useState("");
  const [newName,  setNewName]  = useState("");
  const [newRole,  setNewRole]  = useState("viewer");
  const [saving,   setSaving]   = useState(false);
  const [err,      setErr]      = useState("");
  const [success,  setSuccess]  = useState("");

  async function addUser(e) {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setSaving(true); setErr(""); setSuccess("");
    try {
      await setRoleMut({ email:newEmail.trim().toLowerCase(), role:newRole, name:newName.trim()||undefined });
      setNewEmail(""); setNewName(""); setSuccess("Access granted.");
    } catch(e) { setErr(e.message); }
    setSaving(false);
  }

  async function removeUser(email) {
    if (!window.confirm(`Remove access for ${email}?`)) return;
    try { await removeRoleMut({ email }); }
    catch(e) { setErr(e.message); }
  }

  async function changeRole(email, newRoleVal) {
    try { await setRoleMut({ email, role:newRoleVal }); }
    catch(e) { setErr(e.message); }
  }

  return (
    <div>
      <div style={{fontSize:26,fontWeight:700,marginBottom:4}}>Team Access</div>
      <div style={{fontSize:14,color:"var(--textMuted)",marginBottom:24}}>Manage who can access Vanta and their permission level.</div>

      <div style={{...card,marginBottom:20}}>
        <div style={{fontWeight:700,fontSize:15,marginBottom:16}}>Grant Access</div>
        <form onSubmit={addUser} style={{display:"flex",flexDirection:"column",gap:12}}>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            <div>
              <label style={lbl}>Full Name</label>
              <input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Jane Doe" style={{...IS}}/>
            </div>
            <div>
              <label style={lbl}>Email Address</label>
              <input type="email" value={newEmail} onChange={e=>setNewEmail(e.target.value)} placeholder="jane@trium.com" required style={{...IS}}/>
            </div>
          </div>
          <div style={{display:"flex",alignItems:"flex-end",gap:12,flexWrap:"wrap"}}>
            <div style={{flex:1,minWidth:180}}>
              <label style={lbl}>Role</label>
              <select value={newRole} onChange={e=>setNewRole(e.target.value)} style={{...IS,cursor:"pointer"}}>
                <option value="viewer">Viewer — Read-only access</option>
                <option value="admin">Admin — Full access + manage team</option>
              </select>
            </div>
            <button type="submit" disabled={saving||!newEmail.trim()} style={{...btn(true),padding:"10px 24px",fontSize:14,flexShrink:0}}>
              {saving?"Adding…":"Grant Access"}
            </button>
          </div>
          {err&&<div style={{fontSize:13,color:"var(--red)",background:"var(--redBg)",padding:"8px 12px",borderRadius:6}}>{err}</div>}
          {success&&<div style={{fontSize:13,color:"var(--teal)",background:"var(--tealBg)",padding:"8px 12px",borderRadius:6}}>{success}</div>}
        </form>
      </div>

      <div style={card}>
        <div style={{fontWeight:700,fontSize:15,marginBottom:4}}>Team Members</div>
        <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:16}}>{users.length} user{users.length!==1?"s":""} with access</div>
        {loading ? (
          <div style={{fontSize:13,color:"var(--textMuted)",padding:"20px 0",textAlign:"center"}}>Loading…</div>
        ) : users.length===0 ? (
          <div style={{fontSize:13,color:"var(--textMuted)",padding:"20px 0",textAlign:"center"}}>No team members yet.</div>
        ) : (
          <div>
            {users.map((u,i)=>(
              <div key={u.email} style={{
                display:"flex",alignItems:"center",justifyContent:"space-between",
                padding:"12px 0",gap:12,flexWrap:"wrap",
                borderBottom:i<users.length-1?"1px solid var(--cardBorder)":"none",
              }}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:600,fontSize:14,color:"var(--text)"}}>{u.name||"—"}</div>
                  <div style={{fontSize:12,color:"var(--textMuted)",marginTop:2}}>{u.email}</div>
                </div>
                <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                  <select value={u.role} onChange={e=>changeRole(u.email,e.target.value)}
                    style={{fontSize:12,padding:"4px 10px",border:"1px solid var(--cardBorder)",borderRadius:6,background:"var(--inputBg)",color:"var(--text)",cursor:"pointer"}}>
                    <option value="viewer">Viewer</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button onClick={()=>removeUser(u.email)} style={{...btn(false,true),padding:"4px 10px",fontSize:12}}>
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const SESSION_WARN_MS    = 25 * 60 * 1000; // warn at 25 minutes

export default function App() {
  const { signOut } = useAuthActions();
  const {dark,toggle} = useTheme();
  const bp = useBreakpoint();
  const isMobile = bp === "mobile";
  const isTablet = bp === "tablet";
  const [view,setView]         = useState("dashboard");
  const [sessionWarning, setSessionWarning] = useState(false);
  const lastActivityRef = useRef(Date.now());

  // ── 30-minute inactivity session timeout ──────────────────────────────────────
  useEffect(() => {
    const bump = () => { lastActivityRef.current = Date.now(); setSessionWarning(false); };
    const events = ["mousemove","mousedown","keydown","touchstart","scroll"];
    events.forEach(e => window.addEventListener(e, bump, { passive: true }));
    const tick = setInterval(() => {
      const idle = Date.now() - lastActivityRef.current;
      if (idle >= SESSION_TIMEOUT_MS) { signOut(); }
      else if (idle >= SESSION_WARN_MS) { setSessionWarning(true); }
      else { setSessionWarning(false); }
    }, 30_000);
    return () => {
      events.forEach(e => window.removeEventListener(e, bump));
      clearInterval(tick);
    };
  }, [signOut]);
  // ── Convex portfolio (source of truth) ───────────────────────────────────────
  const cvxPortfolio     = useQuery(api.portfolio.list);
  const addPortfolioMut  = useMutation(api.portfolio.add);
  const updPortfolioMut  = useMutation(api.portfolio.update);
  const rmvPortfolioMut  = useMutation(api.portfolio.remove);
  const bulkImportMut    = useMutation(api.portfolio.bulkImport);
  const fixTabsMut          = useMutation(api.portfolio.fixTabs);
  const cleanupAndFixMut    = useMutation(api.portfolio.cleanupAndFix);

  // Bank-specific phases — items with these phases always belong in the bank,
  // regardless of stage (covers shelved pretotypes, declined MVPs, etc.)
  const BANK_PHASES = new Set(["awaiting review","passed","declined","reserved","passed - reserve"]);
  const isBankPhase = (p) => BANK_PHASES.has((p.phase || "").toLowerCase().trim());

  // Pipeline: Pretotype / MVP / Venture at any non-bank phase,
  //           + Ideas explicitly at IC phase
  const portfolio = (cvxPortfolio ?? [])
    .filter(p => {
      if (p.portfolioTab === "hidden") return false;
      if (p.portfolioTab === "bank")   return false;
      if (isBankPhase(p))              return false;
      if (p.stage === "Idea" && p.phase?.trim() !== "IC") return false;
      return true;
    })
    .map(p => ({ ...p, id: p._id }))
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));

  const bank = (cvxPortfolio ?? [])
    .filter(p => {
      if (p.portfolioTab === "hidden") return false;
      if (p.portfolioTab === "bank")   return true;
      if (isBankPhase(p))              return true;
      if (p.stage === "Idea" && p.phase?.trim() !== "IC") return true;
      return false;
    })
    .map(p => ({ ...p, id: p._id }));

  const [importingSheets, setImportingSheets] = useState(false);
  const [importMsg,       setImportMsg]       = useState("");
  const [services,setServices]  = useState([]);
  const [decisions,setDecisions]= useState([]);
  const [actions,setActions]    = useState([]);
  const [investors,setInvestors]= useState([]);
  const [engagements,setEngagements]=useState([]);
  const [fundraising,setFundraising]=useState([]);
  const [auditLog,setAuditLog]  = useState(()=>LS.get("vanta3_audit")||[]);
  const [selectedIdea,setSelectedIdea]=useState(null);
  const [editingItem,setEditingItem] = useState(null);
  const [isAdmin,setIsAdmin]    = useState(false);
  const [showPin,setShowPin]    = useState(false);
  const [pin,setPin]            = useState("");
  const [pinErr,setPinErr]      = useState("");
  const [mprOpen,setMprOpen]    = useState(false);
  const [sidebarOpen,setSidebarOpen] = useState(!isMobile);

  // Sync state
  const [syncStatus,setSyncStatus] = useState("loading");
  const [syncError,setSyncError]   = useState("");
  const [loadingMsgIdx,setLoadingMsgIdx] = useState(0);
  const [duplicates,setDuplicates] = useState([]);
  const [showDuplicates,setShowDuplicates] = useState(false);
  const saveTimerRef    = useRef(null);
  const pollTimerRef    = useRef(null);
  const decisionsRef    = useRef([]);
  const actionsRef      = useRef([]);
  const investorsRef    = useRef([]);
  const engagementsRef  = useRef([]);
  const fundraisingRef  = useRef([]);
  const hasLoaded       = useRef(false);

  // Convex portfolio loading state
  useEffect(() => {
    if (cvxPortfolio === undefined) setSyncStatus("loading");
    else setSyncStatus("synced");
  }, [cvxPortfolio]);

  // ── Load supporting data from Sheets on mount ──────────────────────────────
  useEffect(() => { loadFromSheets(); }, []);

  // ── Poll every 30 seconds ──────────────────────────────────────────────────
  useEffect(() => {
    pollTimerRef.current = setInterval(async () => {
      try {
        const res = await fetch("/api/state");
        const data = await res.json();
        if (!res.ok) return;
        if (data.services?.length > 0) setServices(data.services);
        setSyncStatus("synced");
      } catch { /* fail silently */ }
    }, 30000);
    return () => { if (pollTimerRef.current) clearInterval(pollTimerRef.current); };
  }, []);

  // ── Rotate loading messages while loading ──────────────────────────────────
  useEffect(() => {
    if (syncStatus !== "loading") return;
    const t = setInterval(() => setLoadingMsgIdx(i => (i + 1) % LOADING_MSGS.length), 1800);
    return () => clearInterval(t);
  }, [syncStatus]);

  const loadFromSheets = async () => {
    hasLoaded.current = false;
    setSyncStatus("loading");
    try {
      const res = await fetch("/api/state");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Load failed");
      // Portfolio now lives in Convex — only load supporting data from Sheets
      setServices(data.services?.length  > 0 ? data.services  : []);
      setDecisions(data.decisions   || []);
      setActions(data.actions       || []);
      setInvestors(data.investors   || []);
      setEngagements(data.engagements || []);
      setFundraising(data.fundraising || []);
      setSyncStatus("synced");
    } catch (err) {
      console.error("Load error:", err.message);
      setSyncError(err.message);
      setSyncStatus("error");
    } finally {
      setTimeout(() => { hasLoaded.current = true; }, 0);
    }
  };

  // Atomically clear Convex and re-import from Sheets (single mutation = no race)
  const importFromSheets = async () => {
    setImportingSheets(true); setImportMsg("");
    try {
      const res  = await fetch("/api/state");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fetch failed");
      const activeItems = (data.portfolio || []).map(p => ({ ...p, portfolioTab: "active" }));
      const bankItems   = (data.bank      || []).map(p => ({ ...p, portfolioTab: "bank"   }));
      const allItems = [...activeItems, ...bankItems];
      console.log("[Re-sync] Sheets returned:", activeItems.length, "portfolio,", bankItems.length, "bank");
      console.log("[Re-sync] Portfolio names:", activeItems.map(p=>p.name));
      const result = await bulkImportMut({ items: allItems, replace: true });
      console.log("[Re-sync] Convex inserted:", result.inserted);
      setImportMsg(`✓ Synced ${result.inserted} initiatives — ${activeItems.length} pipeline, ${bankItems.length} bank.`);
    } catch(e) {
      setImportMsg("Sync failed: " + e.message);
    }
    setImportingSheets(false);
  };

  // Junk item detector — purely numeric, too short, or known spreadsheet artefacts
  const JUNK_NAMES = new Set(["total","sub total","subtotal","month closing","grand total",
    "idea reserved","idea passed","idea declined","idea awaiting review","idea bank",
    "reserved","pipeline","bank","active"]);
  const isJunkItem = (p) => {
    const n = (p.name || "").trim();
    if (!n || n.length < 3) return true;
    if (/^\d+$/.test(n)) return true;
    if (JUNK_NAMES.has(n.toLowerCase())) return true;
    return false;
  };

  // Fix: delete junk + move misclassified actives to bank, in one Convex call
  const fixActivePortfolio = async () => {
    setImportingSheets(true); setImportMsg("");
    try {
      const res  = await fetch("/api/state");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Fetch failed");
      const validNames = new Set((data.portfolio || []).map(p => p.name.toLowerCase().trim()));
      const allItems = cvxPortfolio ?? [];
      const idsToDelete = allItems.filter(isJunkItem).map(p => p._id);
      const idsToBank   = allItems
        .filter(p => !isJunkItem(p) && p.portfolioTab !== "bank" && p.portfolioTab !== "hidden")
        .filter(p => !validNames.has(p.name.toLowerCase().trim()))
        .map(p => p._id);
      console.log("[Fix] Deleting junk:", idsToDelete.length, "| Moving to bank:", idsToBank.length);
      if (idsToDelete.length === 0 && idsToBank.length === 0) {
        setImportMsg("No items to fix — data looks correct."); setImportingSheets(false); return;
      }
      const result = await cleanupAndFixMut({ idsToDelete, idsToBank });
      setImportMsg(`✓ Cleaned up: deleted ${result.deleted} junk items, moved ${result.moved} to bank. Active portfolio: ${validNames.size} items.`);
    } catch(e) {
      setImportMsg("Fix failed: " + e.message);
    }
    setImportingSheets(false);
  };

  // ── Debounced save for non-portfolio Sheets data ──────────────────────────
  const scheduleAllSave = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSyncStatus("saving");
    saveTimerRef.current = setTimeout(async () => {
      try {
        const vs = {
          __decisions:   decisionsRef.current,
          __actions:     actionsRef.current,
          __investors:   investorsRef.current,
          __engagements: engagementsRef.current,
          __fundraising: fundraisingRef.current,
        };
        const res = await fetch("/api/state", {
          method:"POST", headers:{"Content-Type":"application/json"},
          body: JSON.stringify({ action:"saveVantaState", vantaState: vs }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "Save failed");
        setSyncStatus("synced");
      } catch(err) {
        console.error("Save error:", err.message);
        setSyncStatus("error"); setSyncError(err.message);
      }
    }, 1200);
  }, []);

  // Keep refs in sync
  useEffect(()=>{ decisionsRef.current   = decisions;   },[decisions]);
  useEffect(()=>{ actionsRef.current     = actions;     },[actions]);
  useEffect(()=>{ investorsRef.current   = investors;   },[investors]);
  useEffect(()=>{ engagementsRef.current = engagements; },[engagements]);
  useEffect(()=>{ fundraisingRef.current = fundraising; },[fundraising]);

  // Persist audit log locally
  useEffect(()=>{ LS.set("vanta3_audit",auditLog.slice(-200)); },[auditLog]);

  // Save CRM data when it changes (after initial load)
  useEffect(()=>{
    if (!hasLoaded.current) return;
    scheduleAllSave();
  },[decisions,actions,investors,engagements,fundraising]);

  const verifyPin=()=>{ if (pin===ADMIN_PIN){setIsAdmin(true);setShowPin(false);setPin("");setPinErr("");}else{setPinErr("Incorrect PIN.");setPin("");} };

  const handleUpdateIdea = useCallback(async (id, changes, field, oldVal, newVal) => {
    setSelectedIdea(prev => prev && prev.id === id ? { ...prev, ...changes } : prev);
    if (field) setAuditLog(prev => [...prev, newAudit(field, oldVal, newVal, id)]);
    try { await updPortfolioMut({ id, fields: changes }); }
    catch(e) { console.error("Update error:", e.message); }
  }, [updPortfolioMut]);

  const handleAddIdea = useCallback(async (idea) => {
    const dup = [...portfolio, ...bank].find(p => p.name.toLowerCase().trim() === idea.name.toLowerCase().trim());
    if (dup) { setDuplicates([idea.name]); setShowDuplicates(true); return; }
    const { id, _id, ...rest } = idea;
    await addPortfolioMut({ item: { ...rest, portfolioTab: "bank" } });
    setView("dashboard"); setSelectedIdea(null);
  }, [addPortfolioMut, portfolio, bank]);

  const handleRevive = useCallback(async (b) => {
    await addPortfolioMut({ item: {
      name:b.name, fullName:b.name, origination:"Trium",
      inceptionYear:new Date().getFullYear(), lead:"—", stage:"Idea",
      phase:"Awaiting Review", rating:null, capitalDeployed:0,
      sector:b.sector, description:b.description,
      milestones:"Revived from Idea Bank", nextStep:"Assess and validate",
      source:"internal", rag:"Amber", burnRate:null, revenueMTD:null,
      assessmentStatus:"not_assessed", assessmentScore:null, portfolioTab:"active",
    }});
  }, [addPortfolioMut]);

  const handleHideItem = useCallback(async (item) => {
    setSelectedIdea(null);
    await updPortfolioMut({ id: item._id || item.id, fields: { portfolioTab: "hidden" } });
  }, [updPortfolioMut]);

  const handleMoveToDashboard = useCallback(async (item) => {
    setView("dashboard"); setSelectedIdea(null);
    await updPortfolioMut({ id: item._id || item.id, fields: { portfolioTab: "active", source: "internal" } });
  }, [updPortfolioMut]);

  const handleMoveToBank = useCallback(async (item) => {
    setSelectedIdea(null); setView("bank_view");
    await updPortfolioMut({ id: item._id || item.id, fields: { portfolioTab: "bank" } });
  }, [updPortfolioMut]);

  const overdue=actions.filter(a=>isOverdue(a.dueDate)&&a.status!=="Closed").length;
  const pending=decisions.filter(d=>d.status==="Pending").length;
  const riskCount=portfolio.filter(p=>p.rag==="Red"||p.daysInStage>180).length+overdue;
  const awaitingCount=portfolio.filter(p=>p.assessmentStatus==="awaiting").length;

  if (syncStatus==="loading") return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100vh",flexDirection:"column",gap:14,background:"var(--bg)"}}>
      <div style={{fontSize:32,fontWeight:900,letterSpacing:"-1px",color:"var(--text)"}}>Vanta</div>
      <div style={{fontSize:14,color:"var(--text)",fontWeight:600,textAlign:"center",maxWidth:320,lineHeight:1.5,minHeight:44,transition:"opacity 0.3s"}}>
        {LOADING_MSGS[loadingMsgIdx]}
      </div>
      <div style={{width:220,height:3,background:"var(--cardBorder)",borderRadius:2,overflow:"hidden"}}>
        <div style={{height:"100%",width:"60%",background:"var(--accent)",borderRadius:2}}/>
      </div>
      <div style={{fontSize:11,color:"var(--textDim)",letterSpacing:"0.5px"}}>TRIUM · VENTURE INTELLIGENCE PLATFORM</div>
    </div>
  );

  if (mprOpen) return <MPRView portfolio={portfolio} decisions={decisions} actions={actions} isAdmin={isAdmin} onExitMPR={()=>setMprOpen(false)}/>;

  const handleEditSave = async (id, changes) => {
    await handleUpdateIdea(id, changes, null, null, null);
    setEditingItem(prev => prev ? { ...prev, ...changes } : null);
    setSelectedIdea(prev => prev && prev.id === id ? { ...prev, ...changes } : prev);
  };

  const syncIndicator = () => {
    if (syncStatus==="saving") return <div style={{fontSize:11,color:"#FCD34D",display:"flex",alignItems:"center",gap:4,padding:"4px 0"}}>● Saving…</div>;
    if (syncStatus==="synced") return <div style={{fontSize:11,color:"#34D399",display:"flex",alignItems:"center",gap:4,padding:"4px 0"}}>✓ Live · syncs every 60s</div>;
    if (syncStatus==="error")  return <div style={{fontSize:11,color:"#FCA5A5",display:"flex",alignItems:"center",gap:4,padding:"4px 0"}} title={syncError}>✕ Sync error</div>;
    return null;
  };
  const sidebarBtn = {background:"rgba(255,255,255,0.07)",color:"var(--sidebarFg)",border:"none",borderRadius:7,padding:"8px",fontSize:12,fontWeight:500,cursor:"pointer",fontFamily:"inherit",width:"100%",opacity:0.8};

  const navItem=(id,icon,label)=>{
    if (id.startsWith("div")) return <div key={id} style={{padding:"10px 18px 3px",fontSize:10,fontWeight:700,color:"var(--sidebarMuted)",letterSpacing:"1.2px",textTransform:"uppercase"}}>{label}</div>;
    const active=(view===id||( id==="bank_view" && view==="bank_view"))&&!selectedIdea;
    return <button key={id} onClick={()=>{if(id==="mpr"){setMprOpen(true);return;}setView(id);setSelectedIdea(null);}}
      style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 16px 9px 18px",width:"100%",background:active?"var(--sidebarActive)":"transparent",border:"none",borderLeft:active?"2px solid var(--sidebarActiveBorder)":"2px solid transparent",color:active?"var(--sidebarActiveText)":"var(--sidebarMuted)",fontSize:13,fontWeight:active?600:400,cursor:"pointer",textAlign:"left",gap:8,transition:"background 0.13s,color 0.13s"}}>
      <div style={{display:"flex",gap:9,alignItems:"center"}}><span style={{fontSize:13,opacity:active?1:0.5}}>{icon}</span>{label}</div>
      {id==="decisions"&&(pending+overdue)>0&&<span style={{background:"rgba(220,38,38,0.2)",color:"#FCA5A5",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{pending+overdue}</span>}
      {id==="risk"&&riskCount>0&&<span style={{background:"rgba(220,38,38,0.2)",color:"#FCA5A5",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{riskCount}</span>}
      {id==="intake"&&awaitingCount>0&&<span style={{background:"rgba(180,83,9,0.2)",color:"#FCD34D",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{awaitingCount}</span>}
      {id==="assess"&&portfolio.filter(p=>p.assessmentStatus!=="assessed").length>0&&<span style={{background:"rgba(13,148,136,0.2)",color:"#2DD4BF",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{portfolio.filter(p=>p.assessmentStatus!=="assessed").length}</span>}
      {id==="bank_view"&&bank.length>0&&<span style={{background:"rgba(124,58,237,0.2)",color:"#C4B5FD",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{bank.length}</span>}
      {id==="engagements"&&engagements.filter(e=>e.status==="Pending").length>0&&<span style={{background:"rgba(180,83,9,0.2)",color:"#FCD34D",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{engagements.filter(e=>e.status==="Pending").length}</span>}
      {id==="fundraising"&&fundraising.filter(f=>f.status==="Active").length>0&&<span style={{background:"rgba(37,99,235,0.2)",color:"#93C5FD",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{fundraising.filter(f=>f.status==="Active").length}</span>}
      {id==="mpr"&&<span style={{background:"rgba(37,99,235,0.2)",color:"#93C5FD",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>LIVE</span>}
    </button>;
  };

  const renderView=()=>{
    if (selectedIdea) return <InitiativeProfile idea={selectedIdea} dark={dark} isAdmin={isAdmin} isMobile={isMobile} onBack={()=>setSelectedIdea(null)} onUpdate={handleUpdateIdea} onHide={handleHideItem} onMoveToBank={handleMoveToBank} onEdit={()=>setEditingItem(selectedIdea)} auditLog={auditLog} onAssess={()=>{setSelectedIdea(null);setView("assess");}}/>;
    switch(view){
      case "dashboard":   return <Dashboard portfolio={portfolio} bank={bank} dark={dark} decisions={decisions} actions={actions} onSelectIdea={setSelectedIdea} onNav={v=>{setView(v);setSelectedIdea(null);}} onImport={null} isMobile={isMobile} bp={bp} isAdmin={isAdmin} onDeleteItem={async (id)=>{await rmvPortfolioMut({id});}} onMoveToBank={handleMoveToBank}/>;
      case "team":        return <TeamAccess/>;
      case "bank_view":   return <BankView bank={bank} isAdmin={isAdmin} onMoveToDashboard={handleMoveToDashboard} onImport={null}/>;
      case "intake":      return <Intake onAdd={handleAddIdea}/>;
      case "assess":      return <AssessmentHub portfolio={portfolio} onUpdateIdea={handleUpdateIdea} dark={dark} isMobile={isMobile} isAdmin={isAdmin}/>;
      case "financials":  return <FinancialSummary portfolio={portfolio} isAdmin={isAdmin} onUpdate={handleUpdateIdea}/>;
      case "risk":        return <RiskRadar portfolio={portfolio} decisions={decisions} actions={actions}/>;
      case "report":      return <MonthlyReport portfolio={portfolio} decisions={decisions} actions={actions}/>;
      case "ask":         return <AiAsk portfolio={portfolio} decisions={decisions} actions={actions}/>;
      case "decisions":   return <Decisions decisions={decisions} actions={actions} isAdmin={isAdmin}
          onUpdateDecision={(id,s)=>setDecisions(prev=>prev.map(d=>d.id===id?{...d,status:s}:d))}
          onUpdateAction={(id,s)=>setActions(prev=>prev.map(a=>a.id===id?{...a,status:s}:a))}/>;
      case "services":    return <ServicesView services={services} dark={dark} isAdmin={isAdmin} onImport={d=>{if(d.services)setServices(d.services);}}/>;
      case "investors":   return <InvestorDB investors={investors} setInvestors={setInvestors} isAdmin={isAdmin}/>;
      case "engagements": return <EngagementTracker engagements={engagements} setEngagements={setEngagements} isAdmin={isAdmin}/>;
      case "fundraising": return <FundraisingPipeline fundraising={fundraising} setFundraising={setFundraising} isAdmin={isAdmin}/>;
      case "crm":         return <CRMView/>;
      default:            return null;
    }
  };

  const sidebarW = 228;
  const mainPad = isMobile ? "16px 14px" : "28px 32px";
  const mainML  = isMobile ? 0 : (sidebarOpen ? sidebarW : 0);
  const mainMaxW = isMobile ? "100vw" : sidebarOpen ? `calc(100vw - ${sidebarW}px)` : "100vw";

  // Detect unsynced state: Convex has data but nothing is tagged "bank" yet
  const cvxBankCount   = (cvxPortfolio ?? []).filter(p => p.portfolioTab === "bank").length;
  const cvxActiveCount = (cvxPortfolio ?? []).filter(p => !p.portfolioTab || p.portfolioTab === "active").length;
  const needsSync = isAdmin && (cvxPortfolio?.length ?? 0) > 0 && cvxBankCount === 0;

  return <div style={{display:"flex",minHeight:"100vh",flexDirection:"column"}}>
    {syncStatus==="error"&&<div style={{background:"var(--redBg)",borderBottom:"1px solid var(--red)",padding:"10px 18px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,fontSize:13,color:"var(--red)",zIndex:200,flexShrink:0}}>
      <span><strong>Connection error:</strong> {syncError||"Could not reach Google Sheets."} — Data may be stale.</span>
      <button onClick={loadFromSheets} style={{background:"var(--red)",color:"#fff",border:"none",borderRadius:6,padding:"4px 12px",fontSize:12,fontWeight:700,cursor:"pointer"}}>Retry</button>
    </div>}
    {sessionWarning&&<div style={{background:"#1c1917",borderBottom:"1px solid #d97706",padding:"9px 18px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,fontSize:13,color:"#fef3c7",zIndex:201,flexShrink:0}}>
      <span>⏱ Your session will expire in about 5 minutes due to inactivity. Move your mouse or press a key to stay signed in.</span>
      <button onClick={()=>{ lastActivityRef.current=Date.now(); setSessionWarning(false); }} style={{background:"#d97706",color:"#fff",border:"none",borderRadius:6,padding:"4px 14px",fontSize:12,fontWeight:700,cursor:"pointer",flexShrink:0}}>Stay signed in</button>
    </div>}
    {needsSync&&<div style={{background:"#78350f",borderBottom:"2px solid #d97706",padding:"12px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,fontSize:13,color:"#fef3c7",zIndex:200,flexShrink:0,flexWrap:"wrap"}}>
      <div>
        <strong>⚠ Portfolio data not synced.</strong>{" "}
        Convex has <strong>{cvxPortfolio?.length}</strong> items — all tagged as "active" ({cvxActiveCount} active, {cvxBankCount} bank).
        {" "}The pipeline and bank tabs need to be correctly separated from Google Sheets.
      </div>
      <button onClick={fixActivePortfolio} disabled={importingSheets}
        style={{background:"#d97706",color:"#fff",border:"none",borderRadius:7,padding:"8px 20px",fontSize:13,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap",flexShrink:0}}>
        {importingSheets ? "Fixing…" : "↺ Fix Now — Remove extra items"}
      </button>
    </div>}
    <div style={{display:"flex",flex:1}}>
    {showDuplicates&&<DuplicateModal duplicates={duplicates} onClose={()=>setShowDuplicates(false)}/>}
    {editingItem&&<EditModal idea={editingItem} dark={dark} isMobile={isMobile} onSave={handleEditSave} onClose={()=>setEditingItem(null)}/>}
    {importMsg&&<div onClick={()=>setImportMsg("")} style={{position:"fixed",bottom:24,right:24,zIndex:999,background:importMsg.startsWith("✓")?"#052e16":"#1c0a0a",color:importMsg.startsWith("✓")?"#34d399":"#f87171",border:`1px solid ${importMsg.startsWith("✓")?"#166534":"#991b1b"}`,borderRadius:10,padding:"14px 20px",fontSize:13,fontWeight:600,maxWidth:380,boxShadow:"0 4px 20px rgba(0,0,0,0.4)",cursor:"pointer",lineHeight:1.5}}>
      {importMsg}<br/><span style={{fontSize:11,opacity:0.7}}>Click to dismiss</span>
    </div>}

    {/* Overlay for mobile sidebar */}
    {isMobile&&sidebarOpen&&<div onClick={()=>setSidebarOpen(false)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",zIndex:49}}/>}

    {/* Sidebar toggle button */}
    <button onClick={()=>setSidebarOpen(o=>!o)}
      style={{position:"fixed",top:16,left:sidebarOpen?(isMobile?sidebarW-28:sidebarW-14):10,zIndex:100,background:"#1E293B",border:"1px solid rgba(255,255,255,0.1)",borderRadius:6,width:24,height:24,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:12,color:"#94A3B8",transition:"left 0.2s"}}>
      {sidebarOpen?"‹":"›"}
    </button>

    <aside style={{width:sidebarOpen?sidebarW:0,minWidth:0,background:"var(--sidebar)",borderRight:"none",display:"flex",flexDirection:"column",height:"100vh",position:"fixed",top:0,left:0,zIndex:50,overflow:"hidden",transition:"width 0.2s"}}>
      <div style={{padding:"22px 18px 16px",minWidth:sidebarW,borderBottom:"1px solid var(--sidebarDivider)"}}>
        <div style={{fontSize:18,fontWeight:900,letterSpacing:"2px",color:"var(--sidebarFg)"}}>VANTA</div>
        <div style={{fontSize:10,color:"var(--sidebarMuted)",letterSpacing:"1.5px",textTransform:"uppercase",marginTop:3}}>by Trium · Venture Intelligence</div>
      </div>
      <nav style={{flex:1,overflowY:"auto",minWidth:sidebarW,paddingTop:6}}>{NAV.filter(n=>!n.adminOnly||isAdmin).map(n=>navItem(n.id,n.icon,n.label))}</nav>
      <div style={{padding:"12px 14px",borderTop:"1px solid var(--sidebarDivider)"}}>
        {syncIndicator()}
        <button onClick={loadFromSheets} style={{...sidebarBtn,marginBottom:6,display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>↻ Refresh data</button>
        {isAdmin && (
          <button onClick={importFromSheets} disabled={importingSheets}
            style={{...sidebarBtn,marginBottom:6,background:"rgba(37,99,235,0.15)",color:"var(--accent)",display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>
            {importingSheets ? "Syncing…" : (cvxPortfolio?.length ? "↺ Re-sync from Sheets" : "⬇ Seed from Sheets")}
          </button>
        )}
        <button onClick={toggle} style={{...sidebarBtn,marginBottom:8,display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>{dark?"☀ Light mode":"◐ Dark mode"}</button>
        {!isAdmin
            ? <>
                <button onClick={()=>{setShowPin(p=>!p);setPinErr("");setPin("");}} style={{...sidebarBtn,fontSize:13,padding:"8px"}}>🔐 Admin access</button>
                <div style={{fontSize:10,color:"var(--sidebarMuted)",textAlign:"center",marginTop:3}}>For Trium team members</div>
                {showPin&&<div style={{marginTop:8}}>
                  <input type="password" style={{width:"100%",background:"rgba(255,255,255,0.08)",border:"1px solid rgba(255,255,255,0.12)",borderRadius:7,padding:"8px 12px",fontSize:13,color:"var(--sidebarFg)",fontFamily:"inherit",outline:"none",marginBottom:6}} value={pin} onChange={e=>setPin(e.target.value)} onKeyDown={e=>e.key==="Enter"&&verifyPin()} placeholder="Admin PIN" autoFocus/>
                  <button onClick={verifyPin} style={{...btn(true),width:"100%",fontSize:13}}>Verify</button>
                  {pinErr&&<div style={{fontSize:12,color:"#FCA5A5",marginTop:4}}>{pinErr}</div>}
                </div>}
              </>
            : <div style={{display:"flex",gap:6,alignItems:"center"}}>
                <span style={{fontSize:11,fontWeight:700,padding:"3px 10px",borderRadius:20,background:"rgba(13,148,136,0.2)",color:"#2DD4BF"}}>Admin</span>
                <button onClick={()=>{setIsAdmin(false);setShowPin(false);}} style={{...sidebarBtn,padding:"5px 10px",fontSize:12,flex:1,opacity:0.6,width:"auto"}}>Exit</button>
              </div>
        }
        <div style={{marginTop:10,paddingTop:10,borderTop:"1px solid var(--cardBorder)"}}>
          <button onClick={()=>signOut()} style={{...sidebarBtn,fontSize:12,padding:"6px",marginBottom:8,display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>↩ Sign out</button>
          <button onClick={()=>{setView("assess");setSelectedIdea(null);setSidebarOpen(isMobile?false:true);}} style={{...sidebarBtn,fontSize:12,padding:"6px",display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>◈ TriumAssess</button>
        </div>
      </div>
    </aside>
    <main style={{marginLeft:mainML,flex:1,padding:mainPad,minHeight:"100vh",maxWidth:mainMaxW,transition:"margin-left 0.2s",overflowX:"hidden"}}>{renderView()}</main>
  </div></div>;
}
