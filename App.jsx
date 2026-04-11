import { useState, useRef } from "react";

const ADMIN_PIN = "trium2026";

const PORTFOLIO = [
  { id:1,  name:"Fiducia",      fullName:"Fiducia – Supply chain finance",                                    origination:"Trium",          inceptionYear:2022, lead:"Lemboye",           stage:"Venture/Platform (Built)",    phase:"Live",          rating:3, capitalDeployed:3510705525, sector:"Trade Finance",          description:"Supply chain finance providing working capital to suppliers through anchor buyers.",         milestones:"Live and generating revenue. Revenue MTD: ₦95.4m",            nextStep:"Revenue growth and partner expansion",          rag:"Green", source:"internal" },
  { id:2,  name:"Sigma",        fullName:"Sigma (NGX Invest) – Capital Market Digital Gateway",              origination:"Trium",          inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Venture/Platform (Built)",    phase:"Live",          rating:3, capitalDeployed:88960714,   sector:"Capital Market",        description:"Digital gateway enabling retail and institutional investors to access capital market products.", milestones:"Live. Independent audit of NGX accounts authorized.",           nextStep:"Audit NGX accounts; African expansion",                         rag:"Amber", source:"internal" },
  { id:3,  name:"Oxygen X",     fullName:"Oxygen X",                                                         origination:"Access Holdings", inceptionYear:2025, lead:"Lemboye",           stage:"Venture/Platform (Invested)", phase:"IC",            rating:3, capitalDeployed:0,           sector:"Financial Inclusion",   description:"Credit infrastructure platform targeting underserved segments using alternative data.",        milestones:"IC stage — investment committee review pending",                nextStep:"IC approval and capital deployment",                            rag:"Amber", source:"internal" },
  { id:4,  name:"Sparkle MFB",  fullName:"Sparkle MFB",                                                      origination:"Access Holdings", inceptionYear:2020, lead:"Lemboye",           stage:"Venture/Platform (Invested)", phase:"Live",          rating:1, capitalDeployed:180400000,  sector:"Financial Inclusion",   description:"Lifestyle and financial ecosystem for Nigeria's retailers, SMEs, and individuals.",           milestones:"Live. Performance below expectations.",                        nextStep:"Strategic review",                                             rag:"Red",   source:"internal" },
  { id:5,  name:"Pi",           fullName:"Pi – Capital Market identity infrastructure",                       origination:"Trium",          inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Pretotype",                   phase:"In-development", rating:3, capitalDeployed:0,           sector:"Capital Market",        description:"Investors submit KYC repeatedly across disconnected market participants. Pi is a unified identity layer.", milestones:"Awaiting SEC ratification",                             nextStep:"NIMC and CAC consortium engagement",                            rag:"Amber", source:"internal", daysInStage:120 },
  { id:6,  name:"Elysium",      fullName:"Elysium – Employee Benefits Management Platform",                   origination:"Trium",          inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Pretotype",                   phase:"In-development", rating:4, capitalDeployed:0,           sector:"HR Tech",               description:"Nigerian employers manage benefits across disconnected providers. Elysium unifies them.",     milestones:"VbaaS engagement with Access ARM Pensions in progress",        nextStep:"Funding & Co-Development Sign-off",                            rag:"Amber", source:"internal", daysInStage:90 },
  { id:7,  name:"ESTRA",        fullName:"ESTRA – State probate digitalization & marketplace",                origination:"Trium",          inceptionYear:2025, lead:"Elizabeth Olagunju",stage:"Pretotype",                   phase:"In-development", rating:3, capitalDeployed:0,           sector:"GovTech / LegalTech",   description:"Nigeria's probate process is fully manual and paper-heavy, causing long delays and unclaimed assets.", milestones:"Seeking pilot state partnership",                       nextStep:"Pilot state partnership",                                      rag:"Amber", source:"internal", daysInStage:85 },
  { id:8,  name:"NII",          fullName:"National Insurance Interchange – Centralised API-first registry",  origination:"Coronation Group",inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Pretotype",                   phase:"In-development", rating:5, capitalDeployed:0,           sector:"InsurTech / GovTech",   description:"Nigeria lacks a unified source of truth for insurance, enabling fraud and low coverage.",    milestones:"Securing NAICOM leadership buy-in",                            nextStep:"Formal regulatory presentation to NAICOM",                     rag:"Green", source:"internal", daysInStage:60 },
  { id:9,  name:"Aleph Null",   fullName:"Aleph Null – Digital Asset Custody Service",                       origination:"Trium",          inceptionYear:2022, lead:"Mosa Issachar",     stage:"MVP",                         phase:"In-development", rating:3, capitalDeployed:13676000,   sector:"Digital Assets",        description:"Nigeria lacks a regulated domestic custodian for crypto, limiting institutional and HNI adoption.", milestones:"Beta testing phase commencing",                          nextStep:"Onboard QA testing partner; commence beta testing",            rag:"Amber", source:"internal", daysInStage:180 },
  { id:10, name:"Sana",         fullName:"Sana – Marketplace for fractional ownership of high-value assets", origination:"Coronation Group",inceptionYear:2025, lead:"Mosa Issachar",     stage:"Idea",                        phase:"IC",            rating:3, capitalDeployed:0,           sector:"Alternative Investments",description:"High-value alternative assets in Nigeria accessible only to HNIs. Sana enables regulated fractional ownership.", milestones:"Decision on pilot asset class pending",              nextStep:"IC review and pilot asset decision",                           rag:"Amber", source:"internal", daysInStage:45 },
  { id:11, name:"TrustCore",    fullName:"TrustCore – Trust Service Provider for digital trade documents",    origination:"Trium",          inceptionYear:2026, lead:"Olanrewaju Taiwo",  stage:"Idea",                        phase:"IC",            rating:4, capitalDeployed:0,           sector:"Trade Finance / LegalTech",description:"Cross-border trade in Nigeria remains paper-based. TrustCore provides digital trust services.", milestones:"eMudhra identified as preferred tech partner",                nextStep:"IC Approval; partnership proposal to eMudhra",                rag:"Amber", source:"internal", daysInStage:30 },
  { id:12, name:"ECE",          fullName:"Event Contract Exchange – Platform for trading real world events",  origination:"OSAPT",          inceptionYear:2026, lead:"Olanrewaju Taiwo",  stage:"Idea",                        phase:"IC",            rating:3, capitalDeployed:0,           sector:"Alternative Finance",   description:"Nigeria lacks a regulated market for event-contingent financial contracts. ECE provides SEC-regulated prediction markets.", milestones:"SA support for SEC buy-in; SEC workshop planned",   nextStep:"IC approval",                                                 rag:"Amber", source:"internal", daysInStage:30 },
  { id:13, name:"NIDHE",        fullName:"Nigeria Digital Health Infrastructure",                             origination:"OSAPT",          inceptionYear:2026, lead:"Seyi Ahmed",        stage:"Idea",                        phase:"IC",            rating:4, capitalDeployed:0,           sector:"HealthTech",            description:"Nigeria's health sector is fragmented with no unified patient identity. NIDHE creates a national digital health ecosystem.", milestones:"Executive order pending; IC submission completed",  nextStep:"IC approval; Federal Ministry of Health engagement",          rag:"Amber", source:"internal", daysInStage:30 },
  { id:14, name:"Delta",        fullName:"Delta – USSD channel for stock trading",                            origination:"Trium",          inceptionYear:2021, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",     rating:1, capitalDeployed:0,           sector:"Capital Market",        description:"Stock trading inaccessible via USSD. Sunsetted due to regulatory and adoption challenges.",  milestones:"Sunsetted",                                                    nextStep:"N/A",                                                          rag:"Red",   source:"internal" },
  { id:15, name:"Epsilon",      fullName:"Epsilon – Digital escrow payments platform",                        origination:"Trium",          inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",     rating:0, capitalDeployed:0,           sector:"Financial Inclusion",   description:"Digital escrow platform. Sunsetted due to market timing.",                                   milestones:"Sunsetted",                                                    nextStep:"N/A",                                                          rag:"Red",   source:"internal" },
  { id:16, name:"Eta",          fullName:"Eta – SDK for lenders to access alternative data",                  origination:"Trium",          inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",     rating:0, capitalDeployed:0,           sector:"Credit Infrastructure", description:"Alternative data SDK for lenders. Sunsetted; concept absorbed into broader plays.",           milestones:"Sunsetted",                                                    nextStep:"N/A",                                                          rag:"Red",   source:"internal" },
  { id:17, name:"Zeta",         fullName:"Zeta – SDK for digital lenders to verify identities",               origination:"Trium",          inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",     rating:0, capitalDeployed:0,           sector:"Financial Inclusion",   description:"Identity verification SDK for lenders. Sunsetted.",                                          milestones:"Sunsetted",                                                    nextStep:"N/A",                                                          rag:"Red",   source:"internal" },
  { id:18, name:"Kappa",        fullName:"Kappa – Mobile channel for automated insurance",                    origination:"Trium",          inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",     rating:0, capitalDeployed:0,           sector:"Financial Inclusion",   description:"Automated insurance via mobile. Sunsetted; regulatory pathway unclear.",                     milestones:"Sunsetted",                                                    nextStep:"N/A",                                                          rag:"Red",   source:"internal" },
  { id:19, name:"CAFU-NOISIA",  fullName:"CAFU-NOISIA – On-demand auto services and fuel delivery",           origination:"Trium",          inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",     rating:0, capitalDeployed:0,           sector:"Logistics",             description:"On-demand auto services. Sunsetted due to logistics complexity.",                             milestones:"Sunsetted",                                                    nextStep:"N/A",                                                          rag:"Red",   source:"internal" },
];

const BANK_IDEAS = [
  { id:"b1",  name:"Corosync",      sector:"AI / ERP",             description:"AI tool for identifying strategic partnership opportunities." },
  { id:"b2",  name:"UniScore",      sector:"Credit Infrastructure", description:"Unified credit score built from bureau, fintech, and telco data." },
  { id:"b3",  name:"Aura AI",       sector:"AI",                    description:"AI-powered platform for local-language customer support." },
  { id:"b4",  name:"Travel Africa", sector:"Travel-tech",           description:"End-to-end travel booking platform for Africa." },
  { id:"b5",  name:"ScendCentra",   sector:"Financial Inclusion",   description:"Multi-currency virtual account for global payments." },
  { id:"b6",  name:"PayNaija Direct",sector:"Financial Inclusion",  description:"Direct bank-to-bank online payments without cards." },
  { id:"b7",  name:"Farmzy",        sector:"Agritech",              description:"Marketplace linking consumers and retailers to fresh food suppliers." },
  { id:"b8",  name:"FreitGo",       sector:"Logistics",             description:"Digital freight forwarding and shipment management platform." },
  { id:"b9",  name:"E-Court",       sector:"GovTech",               description:"E-Court Management System — court processes digitized." },
  { id:"b10", name:"LandRegistry",  sector:"GovTech",               description:"Digital Land Registry & title/property verification system." },
  { id:"b11", name:"PowerHer",      sector:"Financial Inclusion",   description:"Community hubs providing women with financial services and business support." },
  { id:"b12", name:"EarnNow",       sector:"HR Tech",               description:"Employee Pay On-Demand — staff instant access to earned wages." },
];

const DECISIONS_DATA = [
  { id:"d1", venture:"Elysium",   decision:"Funding & Co-Development Sign-off",   context:"VbaaS engagement requires sign-off with Access ARM Pensions for funding.", deadline:"2026-04-26", owner:"Seyi Ahmed",       status:"Pending" },
  { id:"d2", venture:"TrustCore", decision:"IC Approval to advance to pretotype", context:"Investment Committee Approval required to advance idea to pretotype.",      deadline:"2026-05-26", owner:"Olanrewaju Taiwo", status:"Pending" },
];

const ACTIONS_DATA = [
  { id:"a1", action:"Authorize independent audit of NGX accounts to validate Trium's revenue share.",            venture:"Sigma",        owner:"Trium Finance",  dueDate:"2026-03-28", priority:"High",   status:"Pending" },
  { id:"a2", action:"Initiate high-level engagement with NIMC and CAC for consortium partnership.",              venture:"Pi",           owner:"Seyi Ahmed",     dueDate:"2026-04-29", priority:"High",   status:"Pending" },
  { id:"a3", action:"Approve onboarding of independent QA testing partner; commence beta testing.",              venture:"Aleph Null",   owner:"Mosa Issachar",  dueDate:"2026-04-30", priority:"Medium", status:"Pending" },
  { id:"a4", action:"Convene strategic review with Federal Ministry of Health for executive order alignment.",   venture:"NIDHE",        owner:"Seyi Ahmed",     dueDate:"2026-05-01", priority:"High",   status:"Pending" },
  { id:"a5", action:"Secure NAICOM leadership buy-in through formal regulatory presentation.",                   venture:"NII",          owner:"Seyi Ahmed",     dueDate:"2026-05-02", priority:"High",   status:"On Track" },
];

const ASSESSMENTS = [
  { ideaName:"NII",       assessorName:"Damilare Agbolade", date:"11 Apr 2026", aiTotal:72, humanTotal:75, humanRating:"A"  },
  { ideaName:"TrustCore", assessorName:"Olanrewaju Taiwo",  date:"10 Apr 2026", aiTotal:68, humanTotal:70, humanRating:"B"  },
  { ideaName:"ECE",       assessorName:"Lemboye Ayobami",   date:"09 Apr 2026", aiTotal:61, humanTotal:65, humanRating:"C"  },
];

const STAGE_META = {
  "Idea":                        { short:"Idea",     color:"#7F77DD", bg:"#EEEDFE", text:"#3C3489" },
  "Pretotype":                   { short:"Pretotype",color:"#BA7517", bg:"#FAEEDA", text:"#633806" },
  "MVP":                         { short:"MVP",      color:"#1D9E75", bg:"#E1F5EE", text:"#085041" },
  "Venture/Platform (Built)":    { short:"Venture",  color:"#185FA5", bg:"#E6F1FB", text:"#0C447C" },
  "Venture/Platform (Invested)": { short:"Invested", color:"#534AB7", bg:"#EEEDFE", text:"#3C3489" },
  "Sunsetted":                   { short:"Sunsetted",color:"#888780", bg:"#F1EFE8", text:"#5F5E5A" },
};

const STAGES = ["Idea","Pretotype","MVP","Venture/Platform (Built)","Venture/Platform (Invested)","Sunsetted"];

const fmt = (n) => {
  if (n===null||n===undefined||n===0||n==="N/A") return "—";
  if (n>=1e9) return `₦${(n/1e9).toFixed(1)}bn`;
  if (n>=1e6) return `₦${(n/1e6).toFixed(1)}m`;
  if (n>=1e3) return `₦${(n/1e3).toFixed(0)}k`;
  return `₦${n}`;
};

const daysDue = (d) => d ? Math.ceil((new Date(d)-new Date())/86400000) : null;
const isOverdue = (d) => d && new Date(d) < new Date();

function healthScore(p) {
  const active = p.filter(x=>x.stage!=="Sunsetted");
  const advanced = active.filter(x=>["MVP","Venture/Platform (Built)","Venture/Platform (Invested)"].includes(x.stage));
  const pretotypes = active.filter(x=>x.stage==="Pretotype");
  const deployed = active.filter(x=>x.capitalDeployed>0);
  const sectors = new Set(active.map(x=>(x.sector||"").split("/")[0].trim()));
  let s = Math.round((advanced.length/Math.max(active.length,1))*35);
  s += Math.min(25, pretotypes.length*5);
  s += Math.round((deployed.length/Math.max(active.length,1))*20);
  s += Math.min(10, sectors.size*1.5);
  s += 10;
  return Math.min(100, Math.round(s));
}

async function callClaude(prompt) {
  const res = await fetch("/api/claude", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body: JSON.stringify({ model:"claude-sonnet-4-20250514", max_tokens:1024, messages:[{role:"user",content:prompt}] }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.content?.map(b=>b.text||"").join("")||"";
}

function StageBadge({stage}) {
  const m = STAGE_META[stage]||STAGE_META["Sunsetted"];
  return <span style={{background:m.bg,color:m.text,fontSize:11,fontWeight:500,padding:"2px 8px",borderRadius:20,display:"inline-block"}}>{m.short}</span>;
}

function RatingDots({rating}) {
  return <span style={{display:"inline-flex",gap:3,alignItems:"center"}}>
    {[1,2,3,4,5].map(i=><span key={i} style={{width:6,height:6,borderRadius:"50%",background:i<=(rating||0)?"#BA7517":"var(--color-border-tertiary)",display:"inline-block"}}/>)}
  </span>;
}

const card = {background:"var(--color-background-primary)",border:"0.5px solid var(--color-border-tertiary)",borderRadius:12,padding:"16px 18px"};
const cardSm = {...card,borderRadius:8,padding:"12px 14px"};
const lbl = {fontSize:11,fontWeight:500,color:"var(--color-text-secondary)",marginBottom:4,display:"block",letterSpacing:"0.3px"};
const IS = {width:"100%",boxSizing:"border-box",padding:"8px 10px",fontSize:13,borderRadius:6,border:"0.5px solid var(--color-border-secondary)",background:"var(--color-background-primary)",color:"var(--color-text-primary)",fontFamily:"inherit",resize:"vertical"};

function Dashboard({portfolio,onSelectIdea,onNav}) {
  const [insights,setInsights]=useState([]);
  const [loading,setLoading]=useState(false);
  const [err,setErr]=useState("");
  const active=portfolio.filter(p=>p.stage!=="Sunsetted");
  const totalDep=portfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);
  const score=healthScore(portfolio);
  const scoreColor=score>=70?"#1D9E75":score>=50?"#BA7517":"#E24B4A";
  const overdue=ACTIONS_DATA.filter(a=>isOverdue(a.dueDate)&&a.status!=="Closed").length;
  const pending=DECISIONS_DATA.filter(d=>d.status==="Pending").length;

  const loadInsights=async()=>{
    setLoading(true);setErr("");
    try{
      const summary=portfolio.map(p=>`${p.name}|${p.stage}|${p.sector}|Rating:${p.rating||"—"}|Deployed:${fmt(p.capitalDeployed)}`).join("\n");
      const text=await callClaude(`You are a venture portfolio analyst for Trium Limited, a Nigerian venture builder.
Analyze this portfolio and give 5 sharp, specific observations. Reference actual initiative names. Be direct about risks and opportunities.
Portfolio:\n${summary}\nPending decisions: ${pending}. Overdue actions: ${overdue}. Total capital deployed: ${fmt(totalDep)}.
Reply ONLY with a JSON array of 5 strings (1-2 sentences each). No preamble.`);
      const c=text.replace(/```json|```/g,"").trim();
      const arr=JSON.parse(c.match(/\[[\s\S]*\]/)?.[0]||c);
      setInsights(Array.isArray(arr)?arr:[]);
    }catch(e){setErr("Could not load: "+e.message);}
    setLoading(false);
  };

  return <div>
    <div style={{marginBottom:24}}>
      <div style={{fontSize:22,fontWeight:500,marginBottom:4}}>Portfolio dashboard</div>
      <div style={{fontSize:13,color:"var(--color-text-secondary)"}}>Trium Limited · {new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"long",year:"numeric"})}</div>
    </div>

    <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:12,marginBottom:20}}>
      {[["Total initiatives",portfolio.length,`${active.length} active`,"var(--color-text-primary)"],["Capital deployed",fmt(totalDep),"Lifetime","#185FA5"],["Portfolio health",`${score}/100`,"Composite score",scoreColor],["Needs attention",pending+overdue,overdue>0?`${overdue} overdue`:"",(pending+overdue)>0?"#E24B4A":"#BA7517"]].map(([l,v,s,c])=>(
        <div key={l} style={{background:"var(--color-background-secondary)",borderRadius:8,padding:"14px 16px"}}>
          <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>{l}</div>
          <div style={{fontSize:24,fontWeight:500,color:c,lineHeight:1}}>{v}</div>
          {s&&<div style={{fontSize:12,color:"var(--color-text-tertiary)",marginTop:6}}>{s}</div>}
        </div>
      ))}
    </div>

    <div style={{display:"grid",gridTemplateColumns:"3fr 2fr",gap:16,marginBottom:20}}>
      <div style={card}>
        <div style={{fontWeight:500,marginBottom:14}}>Stage distribution</div>
        <div style={{display:"flex",height:8,borderRadius:4,overflow:"hidden",gap:1,marginBottom:12}}>
          {STAGES.map(stage=>{
            const count=portfolio.filter(p=>p.stage===stage).length;
            const pct=(count/portfolio.length)*100;
            const m=STAGE_META[stage];
            return pct>0?<div key={stage} title={`${stage}: ${count}`} style={{width:`${pct}%`,background:m.color}}/>:null;
          })}
        </div>
        <div style={{display:"flex",gap:14,flexWrap:"wrap"}}>
          {STAGES.map(stage=>{
            const count=portfolio.filter(p=>p.stage===stage).length;
            if(!count)return null;
            const m=STAGE_META[stage];
            return <div key={stage} style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:"var(--color-text-secondary)"}}>
              <div style={{width:8,height:8,borderRadius:"50%",background:m.color}}/>
              {m.short} ({count})
            </div>;
          })}
        </div>
      </div>

      <div style={card}>
        <div style={{fontWeight:500,marginBottom:12}}>Needs attention</div>
        {[...DECISIONS_DATA.filter(d=>d.status==="Pending").map(d=>({label:d.decision,venture:d.venture,deadline:d.deadline})),
          ...ACTIONS_DATA.filter(a=>a.status!=="Closed").map(a=>({label:a.action.slice(0,55)+"…",venture:a.venture,deadline:a.dueDate}))
        ].slice(0,5).map((item,i)=>{
          const dd=daysDue(item.deadline);
          const urgent=dd!==null&&dd<=0;
          const soon=dd!==null&&dd<=7&&dd>0;
          return <div key={i} style={{display:"flex",gap:8,alignItems:"flex-start",padding:"7px 0",borderBottom:"0.5px solid var(--color-border-tertiary)"}}>
            <div style={{width:6,height:6,borderRadius:"50%",background:urgent?"#E24B4A":soon?"#BA7517":"var(--color-text-tertiary)",marginTop:5,flexShrink:0}}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:12,fontWeight:500,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.venture}</div>
              <div style={{fontSize:11,color:"var(--color-text-secondary)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.label}</div>
            </div>
            {item.deadline&&<div style={{fontSize:10,color:urgent?"#E24B4A":soon?"#BA7517":"var(--color-text-tertiary)",flexShrink:0,marginTop:2}}>{urgent?"Overdue":`${dd}d`}</div>}
          </div>;
        })}
        <button onClick={()=>onNav("decisions")} style={{width:"100%",marginTop:10,fontSize:12,padding:"6px",cursor:"pointer"}}>View all →</button>
      </div>
    </div>

    <div style={{...card,marginBottom:20}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
        <div>
          <div style={{fontWeight:500,marginBottom:2}}>AI portfolio insights</div>
          <div style={{fontSize:12,color:"var(--color-text-secondary)"}}>AI-generated observations about portfolio health, risks and opportunities</div>
        </div>
        <button onClick={loadInsights} disabled={loading} style={{fontSize:12,padding:"7px 16px",cursor:loading?"not-allowed":"pointer"}}>
          {loading?"Analysing…":insights.length?"↻ Refresh":"Generate insights"}
        </button>
      </div>
      {err&&<div style={{fontSize:13,color:"var(--color-text-danger)",padding:"8px 12px",background:"var(--color-background-danger)",borderRadius:6}}>{err}</div>}
      {insights.length>0&&<div style={{display:"grid",gap:8}}>
        {insights.map((ins,i)=><div key={i} style={{display:"flex",gap:10,alignItems:"flex-start",padding:"10px 12px",background:"var(--color-background-secondary)",borderRadius:8}}>
          <div style={{width:20,height:20,borderRadius:"50%",background:"var(--color-background-info)",color:"var(--color-text-info)",fontSize:11,fontWeight:500,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{i+1}</div>
          <div style={{fontSize:13,lineHeight:1.6}}>{ins}</div>
        </div>)}
      </div>}
      {!loading&&insights.length===0&&!err&&<div style={{textAlign:"center",padding:"20px 0",color:"var(--color-text-tertiary)",fontSize:13}}>Click "Generate insights" to get AI-powered portfolio analysis</div>}
    </div>

    <KanbanBoard portfolio={portfolio} onSelectIdea={onSelectIdea}/>
  </div>;
}

function KanbanBoard({portfolio,onSelectIdea}) {
  const [kSearch,    setKSearch]    = useState("");
  const [kLead,      setKLead]      = useState("All");
  const [kOrigin,    setKOrigin]    = useState("All");
  const [kSector,    setKSector]    = useState("All");
  const [kRag,       setKRag]       = useState("All");
  const [kSort,      setKSort]      = useState("default");
  const [hideSunset, setHideSunset] = useState(false);
  const [showFilters,setShowFilters]= useState(false);

  const leads   = ["All",...new Set(portfolio.map(p=>p.lead).filter(Boolean))];
  const origins = ["All",...new Set(portfolio.map(p=>p.origination).filter(Boolean))];
  const sectors = ["All",...new Set(portfolio.map(p=>(p.sector||"").split("/")[0].trim()).filter(Boolean))];
  const rags    = ["All","Green","Amber","Red"];

  const activeStages = hideSunset ? STAGES.filter(s=>s!=="Sunsetted") : STAGES;

  const filterIdeas = (ideas) => ideas.filter(p => {
    const q = kSearch.toLowerCase();
    return (!q || p.name.toLowerCase().includes(q) || (p.sector||"").toLowerCase().includes(q) || (p.lead||"").toLowerCase().includes(q))
      && (kLead==="All"   || p.lead===kLead)
      && (kOrigin==="All" || p.origination===kOrigin)
      && (kSector==="All" || (p.sector||"").includes(kSector))
      && (kRag==="All"    || p.rag===kRag);
  });

  const sortIdeas = (ideas) => {
    const arr = [...ideas];
    switch(kSort) {
      case "name":    return arr.sort((a,b)=>a.name.localeCompare(b.name));
      case "ratingH": return arr.sort((a,b)=>(b.rating||0)-(a.rating||0));
      case "ratingL": return arr.sort((a,b)=>(a.rating||0)-(b.rating||0));
      case "capital": return arr.sort((a,b)=>(b.capitalDeployed||0)-(a.capitalDeployed||0));
      case "stale":   return arr.sort((a,b)=>(b.daysInStage||0)-(a.daysInStage||0));
      default:        return arr;
    }
  };

  const isFiltered = kSearch||kLead!=="All"||kOrigin!=="All"||kSector!=="All"||kRag!=="All";
  const totalFiltered = activeStages.reduce((s,stage)=>s+sortIdeas(filterIdeas(portfolio.filter(p=>p.stage===stage))).length,0);

  const clearFilters = () => { setKSearch(""); setKLead("All"); setKOrigin("All"); setKSector("All"); setKRag("All"); setKSort("default"); };

  return <div>
    {/* Kanban toolbar */}
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,flexWrap:"wrap",gap:8}}>
      <div style={{display:"flex",alignItems:"center",gap:8}}>
        <div style={{fontWeight:500}}>Pipeline kanban</div>
        {isFiltered&&<span style={{fontSize:11,padding:"2px 8px",borderRadius:20,background:"#E6F1FB",color:"#0C447C",fontWeight:500}}>{totalFiltered} shown</span>}
      </div>
      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
        <input style={{...IS,width:160,resize:"none",padding:"5px 9px",fontSize:12}} placeholder="Search kanban…" value={kSearch} onChange={e=>setKSearch(e.target.value)}/>
        <button onClick={()=>setShowFilters(f=>!f)}
          style={{fontSize:12,padding:"5px 12px",cursor:"pointer",fontWeight:isFiltered?500:400,color:isFiltered?"#185FA5":"var(--color-text-secondary)",border:isFiltered?"0.5px solid #B5D4F4":"0.5px solid var(--color-border-secondary)",borderRadius:6}}>
          {showFilters?"Hide filters":"Filters"}{isFiltered?" •":""}
        </button>
        <select value={kSort} onChange={e=>setKSort(e.target.value)} style={{...IS,width:"auto",padding:"5px 9px",fontSize:12,cursor:"pointer",resize:"none"}}>
          <option value="default">Sort: Default</option>
          <option value="name">Sort: Name A–Z</option>
          <option value="ratingH">Sort: Rating ↓</option>
          <option value="ratingL">Sort: Rating ↑</option>
          <option value="capital">Sort: Capital deployed</option>
          <option value="stale">Sort: Longest in stage</option>
        </select>
        <button onClick={()=>setHideSunset(s=>!s)}
          style={{fontSize:12,padding:"5px 12px",cursor:"pointer",background:hideSunset?"#F1EFE8":"transparent",border:"0.5px solid var(--color-border-secondary)",borderRadius:6}}>
          {hideSunset?"Show sunsetted":"Hide sunsetted"}
        </button>
        {isFiltered&&<button onClick={clearFilters} style={{fontSize:12,padding:"5px 10px",cursor:"pointer",opacity:0.6}}>Clear</button>}
      </div>
    </div>

    {/* Filter row */}
    {showFilters&&<div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap",padding:"10px 14px",background:"var(--color-background-secondary)",borderRadius:8,border:"0.5px solid var(--color-border-tertiary)"}}>
      {[["Lead",leads,kLead,setKLead],["Origination",origins,kOrigin,setKOrigin],["Sector",sectors,kSector,setKSector],["RAG",rags,kRag,setKRag]].map(([label,opts,val,set])=>(
        <div key={label}>
          <div style={{fontSize:10,fontWeight:500,color:"var(--color-text-tertiary)",marginBottom:4,letterSpacing:"0.3px"}}>{label.toUpperCase()}</div>
          <select value={val} onChange={e=>set(e.target.value)} style={{...IS,width:"auto",padding:"5px 9px",fontSize:12,cursor:"pointer",resize:"none"}}>
            {opts.map(o=><option key={o} value={o}>{o==="All"?`All ${label}s`:o}</option>)}
          </select>
        </div>
      ))}
    </div>}

    {/* Kanban columns */}
    <div style={{display:"grid",gridTemplateColumns:`repeat(${activeStages.length},minmax(0,1fr))`,gap:10}}>
      {activeStages.map(stage=>{
        const allInStage = portfolio.filter(p=>p.stage===stage);
        const ideas = sortIdeas(filterIdeas(allInStage));
        const m = STAGE_META[stage];
        const hasHidden = allInStage.length - ideas.length;
        return <div key={stage}>
          <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:8}}>
            <div style={{width:7,height:7,borderRadius:"50%",background:m.color}}/>
            <div style={{fontSize:11,fontWeight:500,color:m.text}}>{m.short}</div>
            <div style={{fontSize:11,color:"var(--color-text-tertiary)",marginLeft:"auto"}}>
              {ideas.length}{hasHidden>0?`/${allInStage.length}`:""}
            </div>
          </div>
          <div style={{display:"flex",flexDirection:"column",gap:7}}>
            {ideas.length===0&&isFiltered&&(
              <div style={{fontSize:11,color:"var(--color-text-tertiary)",padding:"10px 8px",textAlign:"center",border:"0.5px dashed var(--color-border-tertiary)",borderRadius:8}}>No match</div>
            )}
            {ideas.map(idea=>{
              const stale = idea.daysInStage > 180;
              const warn  = idea.daysInStage > 90 && idea.daysInStage <= 180;
              return <div key={idea.id} onClick={()=>onSelectIdea(idea)}
                style={{...cardSm,cursor:"pointer",padding:"9px 10px",borderRadius:8,borderLeft:stale?"2px solid #E24B4A":warn?"2px solid #BA7517":"0.5px solid var(--color-border-tertiary)"}}
                onMouseEnter={e=>e.currentTarget.style.borderColor=m.color}
                onMouseLeave={e=>e.currentTarget.style.borderColor=stale?"#E24B4A":warn?"#BA7517":"var(--color-border-tertiary)"}>
                <div style={{fontSize:12,fontWeight:500,marginBottom:3,lineHeight:1.3}}>{idea.name}</div>
                <div style={{fontSize:10,color:"var(--color-text-secondary)",marginBottom:5}}>{(idea.sector||"").split("/")[0].trim()}</div>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:4}}>
                  <RatingDots rating={idea.rating}/>
                  {idea.rag&&<span style={{fontSize:9,padding:"1px 5px",borderRadius:20,background:idea.rag==="Green"?"#E1F5EE":idea.rag==="Red"?"#FCEBEB":"#FAEEDA",color:idea.rag==="Green"?"#085041":idea.rag==="Red"?"#791F1F":"#633806"}}>{idea.rag}</span>}
                </div>
                {idea.capitalDeployed>0&&<div style={{fontSize:10,color:"#185FA5",marginTop:5}}>{fmt(idea.capitalDeployed)}</div>}
                {idea.daysInStage>0&&<div style={{fontSize:9,color:stale?"#E24B4A":warn?"#BA7517":"var(--color-text-tertiary)",marginTop:3}}>{idea.daysInStage}d in stage{stale?" · stale":""}</div>}
                {idea.source==="external"&&<div style={{fontSize:9,color:"#993556",marginTop:2}}>External</div>}
              </div>;
            })}
          </div>
        </div>;
      })}
    </div>
  </div>;
}

function Repository({portfolio,onSelectIdea}) {
  const [search,setSearch]=useState("");
  const [fStage,setFStage]=useState("All");
  const [fSector,setFSector]=useState("All");
  const sectors=["All",...new Set(portfolio.map(p=>(p.sector||"").split("/")[0].trim()).filter(Boolean))];
  const filtered=portfolio.filter(p=>{
    const q=search.toLowerCase();
    return (!q||p.name.toLowerCase().includes(q)||(p.description||"").toLowerCase().includes(q)||(p.sector||"").toLowerCase().includes(q))
      &&(fStage==="All"||p.stage===fStage)
      &&(fSector==="All"||(p.sector||"").includes(fSector));
  });
  return <div>
    <div style={{fontSize:22,fontWeight:500,marginBottom:4}}>Idea repository</div>
    <div style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:20}}>{portfolio.length} initiatives across all stages</div>
    <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap"}}>
      <input style={{...IS,width:240,resize:"none"}} placeholder="Search ideas, sectors…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select value={fStage} onChange={e=>setFStage(e.target.value)} style={{...IS,width:"auto",cursor:"pointer"}}>
        {["All",...STAGES].map(s=><option key={s} value={s}>{s==="All"?"All stages":s}</option>)}
      </select>
      <select value={fSector} onChange={e=>setFSector(e.target.value)} style={{...IS,width:"auto",cursor:"pointer"}}>
        {sectors.map(s=><option key={s} value={s}>{s==="All"?"All sectors":s}</option>)}
      </select>
      <div style={{fontSize:12,color:"var(--color-text-tertiary)",alignSelf:"center",marginLeft:"auto"}}>{filtered.length} results</div>
    </div>
    <div style={{...card,padding:0,overflow:"hidden"}}>
      <div style={{overflowX:"auto"}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
          <thead>
            <tr style={{borderBottom:"0.5px solid var(--color-border-tertiary)"}}>
              {["Initiative","Stage","Lead","Sector","Rating","Capital deployed","Assessment"].map(h=>(
                <th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:500,color:"var(--color-text-secondary)",whiteSpace:"nowrap"}}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(p=>{
              const asmt=ASSESSMENTS.find(a=>a.ideaName===p.name);
              return <tr key={p.id} style={{borderBottom:"0.5px solid var(--color-border-tertiary)",cursor:"pointer"}}
                onClick={()=>onSelectIdea(p)}
                onMouseEnter={e=>e.currentTarget.style.background="var(--color-background-secondary)"}
                onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                <td style={{padding:"11px 14px"}}>
                  <div style={{fontWeight:500}}>{p.name}</div>
                  <div style={{fontSize:11,color:"var(--color-text-secondary)",maxWidth:200,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{(p.description||"").slice(0,55)}{(p.description||"").length>55?"…":""}</div>
                </td>
                <td style={{padding:"11px 14px"}}><StageBadge stage={p.stage}/></td>
                <td style={{padding:"11px 14px",color:"var(--color-text-secondary)"}}>{p.lead||"—"}</td>
                <td style={{padding:"11px 14px",color:"var(--color-text-secondary)",maxWidth:130,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{(p.sector||"—").split("/")[0].trim()}</td>
                <td style={{padding:"11px 14px"}}>{typeof p.rating==="number"?<RatingDots rating={p.rating}/>:<span style={{color:"var(--color-text-tertiary)"}}>—</span>}</td>
                <td style={{padding:"11px 14px",color:p.capitalDeployed>0?"#185FA5":"var(--color-text-tertiary)"}}>{p.capitalDeployed>0?fmt(p.capitalDeployed):"—"}</td>
                <td style={{padding:"11px 14px"}}>
                  {asmt&&<span style={{background:"#E1F5EE",color:"#085041",fontSize:11,fontWeight:500,padding:"2px 7px",borderRadius:20}}>{asmt.humanRating} · {asmt.humanTotal}</span>}
                  {p.source==="external"&&<span style={{background:"#FBEAF0",color:"#72243E",fontSize:11,fontWeight:500,padding:"2px 7px",borderRadius:20,marginLeft:4}}>External</span>}
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      {filtered.length===0&&<div style={{textAlign:"center",padding:"32px",color:"var(--color-text-tertiary)"}}>No ideas match your filters</div>}
    </div>
  </div>;
}

function Profile({idea,isAdmin,onBack,onStageChange}) {
  const [promoting,setPromoting]=useState(false);
  const m=STAGE_META[idea.stage]||STAGE_META["Sunsetted"];
  const idx=STAGES.indexOf(idea.stage);
  const nextStage=idx>=0&&idx<STAGES.length-1?STAGES[idx+1]:null;
  const asmt=ASSESSMENTS.find(a=>a.ideaName===idea.name);
  return <div>
    <button onClick={onBack} style={{fontSize:12,padding:"5px 12px",cursor:"pointer",marginBottom:18}}>← Back</button>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:20,flexWrap:"wrap",gap:12}}>
      <div>
        <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:8}}>
          <StageBadge stage={idea.stage}/>
          <span style={{fontSize:11,fontWeight:500,padding:"2px 8px",borderRadius:20,border:`0.5px solid ${idea.phase==="Live"?"#1D9E75":"#BA7517"}`,color:idea.phase==="Live"?"#1D9E75":"#BA7517"}}>{idea.phase||"—"}</span>
          {idea.source==="external"&&<span style={{background:"#FBEAF0",color:"#72243E",fontSize:11,fontWeight:500,padding:"2px 8px",borderRadius:20}}>External idea</span>}
        </div>
        <div style={{fontSize:20,fontWeight:500,marginBottom:4}}>{idea.fullName||idea.name}</div>
        <div style={{fontSize:13,color:"var(--color-text-secondary)"}}>{idea.sector} · {idea.origination} · Est. {idea.inceptionYear}</div>
      </div>
      {isAdmin&&nextStage&&<button onClick={()=>setPromoting(true)} style={{fontSize:13,padding:"8px 18px",cursor:"pointer",fontWeight:500}}>
        Promote to {STAGE_META[nextStage]?.short} →
      </button>}
    </div>

    {promoting&&<div style={{...card,marginBottom:18,border:`0.5px solid ${m.color}`,background:m.bg}}>
      <div style={{fontSize:14,fontWeight:500,color:m.text,marginBottom:6}}>Promote {idea.name} to {nextStage}?</div>
      <div style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:12}}>Ensure all phase gate requirements are met before promoting.</div>
      <div style={{display:"flex",gap:8}}>
        <button onClick={()=>{onStageChange(idea.id,nextStage);setPromoting(false);}} style={{fontSize:13,padding:"7px 16px",cursor:"pointer"}}>Confirm</button>
        <button onClick={()=>setPromoting(false)} style={{fontSize:13,padding:"7px 14px",cursor:"pointer",opacity:0.6}}>Cancel</button>
      </div>
    </div>}

    <div style={{display:"grid",gridTemplateColumns:"2fr 1fr",gap:16}}>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div style={card}>
          <div style={{fontWeight:500,marginBottom:14}}>Core details</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            {[["Lead",idea.lead],["Origination",idea.origination],["Inception year",idea.inceptionYear],["Sector",idea.sector]].map(([l,v])=>(
              <div key={l}><span style={lbl}>{l}</span><div style={{fontSize:13}}>{v||"—"}</div></div>
            ))}
          </div>
        </div>
        <div style={card}>
          <div style={{fontWeight:500,marginBottom:10}}>Problem statement</div>
          <div style={{fontSize:13,color:"var(--color-text-secondary)",lineHeight:1.7}}>{idea.description||"—"}</div>
        </div>
        <div style={card}>
          <div style={{fontWeight:500,marginBottom:12}}>Progress & next steps</div>
          <div style={{marginBottom:12}}><span style={lbl}>Current milestones</span><div style={{fontSize:13,lineHeight:1.6}}>{idea.milestones||"—"}</div></div>
          <div><span style={lbl}>Next step</span><div style={{fontSize:13,color:"#185FA5",lineHeight:1.6}}>{idea.nextStep||"—"}</div></div>
        </div>
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div style={card}>
          <div style={{fontWeight:500,marginBottom:12}}>Financials</div>
          {[["Capital deployed",fmt(idea.capitalDeployed),"#185FA5"],["RAG status",idea.rag,idea.rag==="Green"?"#1D9E75":idea.rag==="Red"?"#E24B4A":"#BA7517"]].map(([l,v,c])=>(
            <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"7px 0",borderBottom:"0.5px solid var(--color-border-tertiary)"}}>
              <span style={{fontSize:12,color:"var(--color-text-secondary)"}}>{l}</span>
              <span style={{fontSize:13,fontWeight:500,color:c||"var(--color-text-primary)"}}>{v||"—"}</span>
            </div>
          ))}
          <div style={{padding:"7px 0"}}>
            <span style={{fontSize:12,color:"var(--color-text-secondary)"}}>Rating</span>
            <div style={{marginTop:4}}><RatingDots rating={idea.rating}/></div>
          </div>
        </div>
        {asmt&&<div style={{...card,background:"#E1F5EE",border:"0.5px solid #9FE1CB"}}>
          <span style={lbl}>TriumAssess score</span>
          <div style={{fontSize:22,fontWeight:500,color:"#085041",marginBottom:2}}>{asmt.humanRating} · {asmt.humanTotal}/100</div>
          <div style={{fontSize:11,color:"#0F6E56"}}>AI: {asmt.aiTotal} · Human: {asmt.humanTotal}</div>
          <div style={{fontSize:11,color:"#085041",marginTop:4}}>{asmt.assessorName} · {asmt.date}</div>
        </div>}
        {isAdmin&&<div style={card}>
          <div style={{fontWeight:500,marginBottom:12}}>Stage gate checklist</div>
          {(idea.stage==="Idea"?["IC presentation completed","Problem validation evidence","Sponsor identified","Assessment score ≥57"]:
            idea.stage==="Pretotype"?["Pretotype built and tested","User feedback (≥10)","Technical feasibility confirmed","Resource plan approved"]:
            ["Pilot metrics achieved","Revenue validated","Team in place","Board sign-off"]).map((item,i)=>(
            <div key={i} style={{display:"flex",gap:8,alignItems:"center",padding:"5px 0",fontSize:12,color:"var(--color-text-secondary)"}}>
              <div style={{width:14,height:14,borderRadius:3,border:"0.5px solid var(--color-border-tertiary)",background:i<(idea.stage==="Idea"?2:1)?"#E1F5EE":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                {i<(idea.stage==="Idea"?2:1)&&<span style={{fontSize:9,color:"#0F6E56"}}>✓</span>}
              </div>
              {item}
            </div>
          ))}
        </div>}
      </div>
    </div>
  </div>;
}

function Intake({onAdd}) {
  const [mode,setMode]=useState("text");
  const [text,setText]=useState("");
  const [file,setFile]=useState(null);
  const [extracting,setExtracting]=useState(false);
  const [extracted,setExtracted]=useState(null);
  const [err,setErr]=useState("");
  const [saved,setSaved]=useState(false);
  const fileRef=useRef();

  const doExtract=async(content)=>{
    setExtracting(true);setErr("");setExtracted(null);setSaved(false);
    try{
      const text=await callClaude(`Extract structured information from this business idea. Reply ONLY with JSON:
{"name":"<short codename>","fullName":"<full idea name>","problem":"<core problem>","solution":"<proposed solution>","sector":"<industry>","targetCustomer":"<target customers>","monetization":"<revenue model>","similarSolutions":"<competitors>","description":"<1-2 sentence problem statement>"}
Content:\n${content.slice(0,3500)}`);
      const c=text.replace(/```json|```/g,"").trim();
      const obj=JSON.parse(c.match(/\{[\s\S]*\}/)?.[0]||c);
      setExtracted(obj);
    }catch(e){setErr("Extraction failed: "+e.message);}
    setExtracting(false);
  };

  const setEF=k=>e=>setExtracted(ex=>({...ex,[k]:e.target.value}));

  return <div>
    <div style={{fontSize:22,fontWeight:500,marginBottom:4}}>Idea intake</div>
    <div style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:20}}>Submit an external idea via text or file — AI extracts and structures it automatically, marked as External in the repository</div>

    {saved&&<div style={{...card,marginBottom:18,background:"#E1F5EE",border:"0.5px solid #9FE1CB"}}>
      <div style={{fontWeight:500,color:"#085041",marginBottom:4}}>Idea added to repository</div>
      <div style={{fontSize:13,color:"#0F6E56"}}>Added and marked as External. Open the Repository to view it.</div>
    </div>}

    <div style={{display:"inline-flex",gap:4,background:"var(--color-background-secondary)",borderRadius:8,padding:4,marginBottom:20}}>
      {[["text","Enter text"],["file","Upload file"]].map(([id,lbl])=>(
        <button key={id} onClick={()=>{setMode(id);setExtracted(null);setErr("");setSaved(false);}}
          style={{padding:"7px 18px",borderRadius:6,fontSize:13,cursor:"pointer",background:mode===id?"var(--color-background-primary)":"transparent",fontWeight:mode===id?500:400,border:mode===id?"0.5px solid var(--color-border-secondary)":"none"}}>
          {lbl}
        </button>
      ))}
    </div>

    {mode==="text"&&<div style={{...card,marginBottom:16}}>
      <span style={lbl}>Paste idea content — pitch text, problem statement, any document content</span>
      <textarea value={text} onChange={e=>setText(e.target.value)}
        style={{...IS,minHeight:180,lineHeight:1.7,marginBottom:12}}
        placeholder="Paste the full idea content here. Include problem statement, solution, target market, revenue model, and any competition analysis. The more context, the better the extraction."/>
      <button onClick={()=>doExtract(text)} disabled={extracting||!text.trim()} style={{fontSize:13,padding:"8px 20px",cursor:extracting?"not-allowed":"pointer"}}>
        {extracting?"Extracting…":"Extract & structure →"}
      </button>
    </div>}

    {mode==="file"&&<div style={{...card,marginBottom:16,borderStyle:"dashed",textAlign:"center",padding:"32px 20px",cursor:"pointer"}}
      onClick={()=>fileRef.current?.click()}>
      <div style={{fontSize:13,fontWeight:500,marginBottom:6}}>{file?file.name:"Click to upload a document"}</div>
      <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:14}}>PDF, Word (.docx), or plain text</div>
      {file&&<button onClick={async e=>{e.stopPropagation();const t=await file.text();doExtract(t);}} disabled={extracting}
        style={{fontSize:13,padding:"7px 18px",cursor:"pointer"}}>
        {extracting?"Extracting…":"Extract & structure →"}
      </button>}
      <input ref={fileRef} type="file" accept=".txt,.pdf,.docx" style={{display:"none"}} onChange={e=>{const f=e.target.files?.[0];if(f){setFile(f);setErr("");}}}/>
    </div>}

    {err&&<div style={{fontSize:13,color:"var(--color-text-danger)",padding:"10px 12px",background:"var(--color-background-danger)",borderRadius:8,marginBottom:14}}>{err}</div>}

    {extracted&&<div style={card}>
      <div style={{fontWeight:500,marginBottom:4}}>Review extracted fields</div>
      <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:16}}>AI has structured the idea below. Edit any field before adding to repository.</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:14}}>
        {[["name","Short name / codename"],["fullName","Full idea name"],["sector","Sector"],["targetCustomer","Target customers"]].map(([k,l])=>(
          <div key={k}><label style={lbl}>{l}</label><input style={{...IS,resize:"none"}} value={extracted[k]||""} onChange={setEF(k)}/></div>
        ))}
      </div>
      {[["problem","Problem statement"],["solution","Proposed solution"],["monetization","Revenue / monetization model"],["similarSolutions","Similar / existing solutions"]].map(([k,l])=>(
        <div key={k} style={{marginBottom:10}}><label style={lbl}>{l}</label><textarea style={{...IS,minHeight:60}} value={extracted[k]||""} onChange={setEF(k)}/></div>
      ))}
      <div style={{display:"flex",gap:10,marginTop:8}}>
        <button onClick={()=>{
          onAdd({id:"ext_"+Date.now(),name:extracted.name||"Unnamed",fullName:extracted.fullName||extracted.name,origination:"External",inceptionYear:new Date().getFullYear(),lead:"—",stage:"Idea",phase:"Awaiting Review",rating:null,capitalDeployed:0,sector:extracted.sector||"",description:extracted.problem||"",milestones:"Extracted from external document",nextStep:"Review and assess",source:"external",rag:"Amber"});
          setSaved(true);setExtracted(null);setText("");setFile(null);
        }} style={{fontSize:13,padding:"8px 18px",cursor:"pointer",fontWeight:500}}>
          Add to repository →
        </button>
      </div>
    </div>}
  </div>;
}

function Decisions({isAdmin}) {
  const [decs,setDecs]=useState(DECISIONS_DATA);
  const [acts,setActs]=useState(ACTIONS_DATA);
  const urgColor=(d)=>{const dd=daysDue(d);return dd!==null&&dd<=0?"#E24B4A":dd!==null&&dd<=7?"#BA7517":"var(--color-text-secondary)";};
  return <div>
    <div style={{fontSize:22,fontWeight:500,marginBottom:4}}>Decisions & actions</div>
    <div style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:22}}>Leadership decisions required and portfolio action items</div>

    <div style={{fontWeight:500,marginBottom:12}}>Decisions required from leadership / IC</div>
    <div style={{...card,padding:0,marginBottom:24,overflow:"hidden"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
        <thead><tr style={{borderBottom:"0.5px solid var(--color-border-tertiary)"}}>
          {["Venture","Decision","Deadline","Owner","Status",""].map(h=><th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:500,color:"var(--color-text-secondary)"}}>{h}</th>)}
        </tr></thead>
        <tbody>{decs.map(d=>{
          const dd=daysDue(d.deadline);
          return <tr key={d.id} style={{borderBottom:"0.5px solid var(--color-border-tertiary)"}}>
            <td style={{padding:"11px 14px",fontWeight:500}}>{d.venture}</td>
            <td style={{padding:"11px 14px",color:"var(--color-text-secondary)",maxWidth:200}}>{d.decision}</td>
            <td style={{padding:"11px 14px",color:urgColor(d.deadline),whiteSpace:"nowrap"}}>
              {d.deadline?new Date(d.deadline).toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"—"}
              {dd!==null&&dd<=0&&<span style={{fontSize:10,marginLeft:4}}>OVERDUE</span>}
            </td>
            <td style={{padding:"11px 14px",color:"var(--color-text-secondary)"}}>{d.owner}</td>
            <td style={{padding:"11px 14px"}}>
              <span style={{fontSize:11,fontWeight:500,padding:"2px 8px",borderRadius:20,background:d.status==="Approved"?"#E1F5EE":d.status==="Declined"?"#FCEBEB":"#FAEEDA",color:d.status==="Approved"?"#085041":d.status==="Declined"?"#791F1F":"#633806"}}>{d.status}</span>
            </td>
            <td style={{padding:"11px 14px"}}>
              {isAdmin&&d.status==="Pending"&&<div style={{display:"flex",gap:6}}>
                <button onClick={()=>setDecs(prev=>prev.map(x=>x.id===d.id?{...x,status:"Approved"}:x))} style={{fontSize:11,padding:"4px 10px",cursor:"pointer"}}>Approve</button>
                <button onClick={()=>setDecs(prev=>prev.map(x=>x.id===d.id?{...x,status:"Declined"}:x))} style={{fontSize:11,padding:"4px 10px",cursor:"pointer",color:"#E24B4A",border:"0.5px solid #E24B4A40"}}>Decline</button>
              </div>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>

    <div style={{fontWeight:500,marginBottom:12}}>Action items & follow-ups</div>
    <div style={{...card,padding:0,overflow:"hidden"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
        <thead><tr style={{borderBottom:"0.5px solid var(--color-border-tertiary)"}}>
          {["Action item","Venture","Owner","Due","Priority","Status",""].map(h=><th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:500,color:"var(--color-text-secondary)"}}>{h}</th>)}
        </tr></thead>
        <tbody>{acts.map(a=>{
          const dd=daysDue(a.dueDate);
          return <tr key={a.id} style={{borderBottom:"0.5px solid var(--color-border-tertiary)"}}>
            <td style={{padding:"11px 14px",color:"var(--color-text-secondary)",maxWidth:260,lineHeight:1.4}}>{a.action}</td>
            <td style={{padding:"11px 14px",fontWeight:500}}>{a.venture}</td>
            <td style={{padding:"11px 14px",color:"var(--color-text-secondary)"}}>{a.owner}</td>
            <td style={{padding:"11px 14px",color:urgColor(a.dueDate),whiteSpace:"nowrap"}}>
              {a.dueDate?new Date(a.dueDate).toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"—"}
              {dd!==null&&dd<=0&&<span style={{fontSize:10,marginLeft:4}}>OVERDUE</span>}
            </td>
            <td style={{padding:"11px 14px"}}>
              <span style={{fontSize:11,fontWeight:500,padding:"2px 8px",borderRadius:20,background:a.priority==="High"?"#FCEBEB":a.priority==="Medium"?"#FAEEDA":"#E1F5EE",color:a.priority==="High"?"#791F1F":a.priority==="Medium"?"#633806":"#085041"}}>{a.priority}</span>
            </td>
            <td style={{padding:"11px 14px"}}>
              <span style={{fontSize:11,fontWeight:500,padding:"2px 8px",borderRadius:20,background:a.status==="On Track"?"#E1F5EE":"#FAEEDA",color:a.status==="On Track"?"#085041":"#633806"}}>{a.status}</span>
            </td>
            <td style={{padding:"11px 14px"}}>
              {isAdmin&&a.status!=="Closed"&&<button onClick={()=>setActs(prev=>prev.map(x=>x.id===a.id?{...x,status:"Closed"}:x))} style={{fontSize:11,padding:"4px 10px",cursor:"pointer",opacity:0.7}}>Close</button>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </div>;
}

function Bank({isAdmin,onRevive}) {
  const [search,setSearch]=useState("");
  const filtered=BANK_IDEAS.filter(b=>!search||b.name.toLowerCase().includes(search.toLowerCase())||b.sector.toLowerCase().includes(search.toLowerCase())||b.description.toLowerCase().includes(search.toLowerCase()));
  return <div>
    <div style={{fontSize:22,fontWeight:500,marginBottom:4}}>Idea bank</div>
    <div style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:6}}>{BANK_IDEAS.length} reserved ideas — parked, not discarded</div>
    <div style={{...cardSm,marginBottom:18,background:"#EEEDFE",border:"0.5px solid #AFA9EC"}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
        <div style={{width:7,height:7,borderRadius:"50%",background:"#534AB7"}}/>
        <div style={{fontSize:12,fontWeight:500,color:"#3C3489"}}>AI Revival Scanner — Phase 2</div>
        <span style={{fontSize:10,background:"#CECBF6",color:"#26215C",padding:"1px 7px",borderRadius:20,fontWeight:500}}>Coming soon</span>
      </div>
      <div style={{fontSize:12,color:"#534AB7",lineHeight:1.6}}>Will periodically scan the Bank against portfolio gaps and flag ideas worth revisiting. E.g. <em>"UniScore could fill the credit infrastructure gap — no active venture addresses this."</em></div>
    </div>
    <input style={{...IS,width:280,resize:"none",marginBottom:16}} placeholder="Search reserved ideas…" value={search} onChange={e=>setSearch(e.target.value)}/>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))",gap:12}}>
      {filtered.map(b=><div key={b.id} style={{...card,borderLeft:"2px solid var(--color-border-tertiary)"}}>
        <div style={{fontWeight:500,marginBottom:3}}>{b.name}</div>
        <div style={{fontSize:11,color:"var(--color-text-secondary)",marginBottom:8}}>{b.sector}</div>
        <div style={{fontSize:12,color:"var(--color-text-secondary)",lineHeight:1.5,marginBottom:12}}>{b.description}</div>
        {isAdmin&&<button onClick={()=>onRevive(b)} style={{fontSize:11,padding:"4px 12px",cursor:"pointer",color:"#185FA5",border:"0.5px solid #B5D4F4"}}>Revive idea →</button>}
      </div>)}
    </div>
  </div>;
}

const NAV=[
  {id:"dashboard", label:"Dashboard"},
  {id:"repository",label:"Repository"},
  {id:"intake",    label:"Idea intake"},
  {id:"decisions", label:"Decisions"},
  {id:"bank",      label:"Idea bank"},
];

export default function App() {
  const [view,setView]=useState("dashboard");
  const [portfolio,setPortfolio]=useState(PORTFOLIO);
  const [selected,setSelected]=useState(null);
  const [isAdmin,setIsAdmin]=useState(false);
  const [showPin,setShowPin]=useState(false);
  const [pin,setPin]=useState("");
  const [pinErr,setPinErr]=useState("");

  const verifyPin=()=>{
    if(pin===ADMIN_PIN){setIsAdmin(true);setShowPin(false);setPin("");setPinErr("");}
    else{setPinErr("Incorrect PIN.");setPin("");}
  };

  const handleStageChange=(id,stage)=>{
    setPortfolio(prev=>prev.map(p=>p.id===id?{...p,stage}:p));
    setSelected(prev=>prev&&prev.id===id?{...prev,stage}:prev);
  };

  const handleAdd=(idea)=>{setPortfolio(prev=>[idea,...prev]);setView("repository");setSelected(null);};
  const handleRevive=(b)=>{handleAdd({id:"rev_"+b.id,name:b.name,fullName:b.name,origination:"Trium",inceptionYear:new Date().getFullYear(),lead:"—",stage:"Idea",phase:"Awaiting Review",rating:null,capitalDeployed:0,sector:b.sector,description:b.description,milestones:"Revived from Idea Bank",nextStep:"Assess and validate",source:"internal",rag:"Amber"});};

  const overdue=ACTIONS_DATA.filter(a=>isOverdue(a.dueDate)&&a.status!=="Closed").length;
  const pending=DECISIONS_DATA.filter(d=>d.status==="Pending").length;

  const renderView=()=>{
    if(selected)return <Profile idea={selected} isAdmin={isAdmin} onBack={()=>setSelected(null)} onStageChange={handleStageChange}/>;
    switch(view){
      case "dashboard":  return <Dashboard portfolio={portfolio} onSelectIdea={setSelected} onNav={v=>{setView(v);setSelected(null);}}/>;
      case "repository": return <Repository portfolio={portfolio} onSelectIdea={setSelected}/>;
      case "intake":     return <Intake onAdd={handleAdd}/>;
      case "decisions":  return <Decisions isAdmin={isAdmin}/>;
      case "bank":       return <Bank isAdmin={isAdmin} onRevive={handleRevive}/>;
      default:           return null;
    }
  };

  return <div style={{display:"flex",minHeight:"100vh",fontFamily:"var(--font-sans)"}}>
    <aside style={{width:200,minWidth:200,background:"var(--color-background-secondary)",borderRight:"0.5px solid var(--color-border-tertiary)",display:"flex",flexDirection:"column",padding:"20px 0"}}>
      <div style={{padding:"0 16px 20px"}}>
        <div style={{fontSize:20,fontWeight:500,fontFamily:"var(--font-serif)"}}>Vanta</div>
        <div style={{fontSize:10,color:"var(--color-text-tertiary)",letterSpacing:"1px",marginTop:1}}>BY TRIUM</div>
      </div>

      <nav style={{flex:1}}>
        {NAV.map(n=>{
          const active=view===n.id&&!selected;
          return <button key={n.id} onClick={()=>{setView(n.id);setSelected(null);}}
            style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 16px",width:"100%",background:"transparent",border:"none",borderLeft:active?"2px solid var(--color-text-primary)":"2px solid transparent",color:active?"var(--color-text-primary)":"var(--color-text-secondary)",fontSize:13,fontWeight:active?500:400,cursor:"pointer",textAlign:"left"}}>
            {n.label}
            {n.id==="decisions"&&(pending+overdue)>0&&<span style={{background:"#FCEBEB",color:"#791F1F",fontSize:10,fontWeight:500,padding:"1px 6px",borderRadius:20}}>{pending+overdue}</span>}
          </button>;
        })}
      </nav>

      <div style={{padding:"0 12px 12px"}}>
        {!isAdmin?<>
          <button onClick={()=>{setShowPin(p=>!p);setPinErr("");setPin("");}} style={{width:"100%",fontSize:12,padding:"6px",cursor:"pointer",opacity:0.6}}>Admin access</button>
          {showPin&&<div style={{marginTop:8}}>
            <input type="password" style={{...IS,fontSize:12,marginBottom:6,resize:"none"}} value={pin} onChange={e=>setPin(e.target.value)} onKeyDown={e=>e.key==="Enter"&&verifyPin()} placeholder="Admin PIN" autoFocus/>
            <button onClick={verifyPin} style={{width:"100%",fontSize:12,padding:"6px",cursor:"pointer"}}>Sign in</button>
            {pinErr&&<div style={{fontSize:11,color:"var(--color-text-danger)",marginTop:4}}>{pinErr}</div>}
          </div>}
        </>:<div style={{display:"flex",gap:6,alignItems:"center"}}>
          <span style={{fontSize:11,fontWeight:500,padding:"2px 8px",borderRadius:20,background:"#E1F5EE",color:"#085041"}}>Admin</span>
          <button onClick={()=>setIsAdmin(false)} style={{fontSize:11,padding:"3px 8px",cursor:"pointer",flex:1,opacity:0.6}}>Sign out</button>
        </div>}
        <div style={{fontSize:11,color:"var(--color-text-tertiary)",marginTop:10,paddingTop:10,borderTop:"0.5px solid var(--color-border-tertiary)"}}>
          <a href="https://triumassess.netlify.app" target="_blank" rel="noreferrer" style={{color:"var(--color-text-tertiary)"}}>↗ Open TriumAssess</a>
        </div>
      </div>
    </aside>

    <main style={{flex:1,padding:"28px 32px",overflowX:"hidden"}}>
      {renderView()}
    </main>
  </div>;
}
