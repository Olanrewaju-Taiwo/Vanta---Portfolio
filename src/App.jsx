import { useState, useEffect, useRef, useCallback } from "react";
import * as XLSX from "xlsx";

// ── Config ────────────────────────────────────────────────────────────────────
const ADMIN_PIN = "trium2026";
const TRIASSESS_URL = "https://triumassess.netlify.app";

// ── Initial Data ──────────────────────────────────────────────────────────────
const INIT_PORTFOLIO = [
  { id:1,  name:"Fiducia",      fullName:"Fiducia – Supply chain finance",                                    origination:"Trium",           inceptionYear:2022, lead:"Lemboye",           stage:"Venture/Platform (Built)",    phase:"Live",           rating:3, capitalNeeded:null,       capitalDeployed:3510705525, sector:"Trade Finance",               description:"Supply chain finance providing working capital to suppliers through anchor buyers.", targetCustomer:"SMEs, Large Corporates", expectedRevenue:"Revenue share on invoice discounting", rag:"Green", milestones:"Live and generating revenue. Revenue MTD: ₦95.4m", nextStep:"Revenue growth and partner expansion", burnRate:null, runway:null, revenueMTD:95450, daysInStage:null },
  { id:2,  name:"Sigma",        fullName:"Sigma (NGX Invest) – Capital Market Digital Gateway",              origination:"Trium",           inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Venture/Platform (Built)",    phase:"Live",           rating:3, capitalNeeded:null,       capitalDeployed:88960714,   sector:"Capital Market",              description:"Digital gateway enabling retail and institutional investors to access capital market products via NGX.", targetCustomer:"Retail investors, Institutional investors", expectedRevenue:"Transaction fees, platform licensing", rag:"Amber", milestones:"Live. Independent audit of NGX accounts authorized.", nextStep:"Audit NGX accounts; African expansion", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
  { id:3,  name:"Oxygen X",     fullName:"Oxygen X",                                                         origination:"Access Holdings", inceptionYear:2025, lead:"Lemboye",           stage:"Venture/Platform (Invested)", phase:"IC",             rating:3, capitalNeeded:1500000000, capitalDeployed:0,           sector:"Financial Inclusion",         description:"Credit infrastructure platform targeting underserved segments using alternative data.", targetCustomer:"Mass market consumers, SMEs", expectedRevenue:"Interest income, transaction fees", rag:"Amber", milestones:"IC stage — investment committee review pending", nextStep:"IC approval and capital deployment", burnRate:null, runway:null, revenueMTD:null, daysInStage:45 },
  { id:4,  name:"Sparkle MFB",  fullName:"Sparkle MFB",                                                      origination:"Access Holdings", inceptionYear:2020, lead:"Lemboye",           stage:"Venture/Platform (Invested)", phase:"Live",           rating:1, capitalNeeded:null,       capitalDeployed:180400000,  sector:"Financial Inclusion",         description:"Lifestyle and financial ecosystem for Nigeria's retailers, SMEs, and individuals.", targetCustomer:"Retail consumers, SMEs", expectedRevenue:"Revenue share", rag:"Red", milestones:"Live. Performance below expectations.", nextStep:"Strategic review", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
  { id:5,  name:"Pi",           fullName:"Pi – Capital Market identity infrastructure",                       origination:"Trium",           inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Pretotype",                   phase:"In-development", rating:3, capitalNeeded:70000000,   capitalDeployed:0,           sector:"Capital Market",              description:"Investors submit KYC repeatedly across disconnected market participants. Pi is a unified identity layer.", targetCustomer:"Retail investors, Institutional investors", expectedRevenue:"SaaS licensing", rag:"Amber", milestones:"Awaiting SEC ratification", nextStep:"NIMC and CAC consortium engagement", burnRate:null, runway:null, revenueMTD:null, daysInStage:120 },
  { id:6,  name:"Elysium",      fullName:"Elysium – Employee Benefits Management Platform",                   origination:"Trium",           inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Pretotype",                   phase:"In-development", rating:4, capitalNeeded:40000000,   capitalDeployed:0,           sector:"HR Tech",                     description:"Nigerian employers manage benefits across disconnected providers. Elysium unifies them.", targetCustomer:"Mid-sized corporates", expectedRevenue:"SaaS subscription per employee", rag:"Amber", milestones:"VbaaS engagement with Access ARM Pensions in progress", nextStep:"Funding & Co-Development Sign-off", burnRate:null, runway:null, revenueMTD:null, daysInStage:90 },
  { id:7,  name:"ESTRA",        fullName:"ESTRA – State probate digitalization & marketplace",                origination:"Trium",           inceptionYear:2025, lead:"Elizabeth Olagunju",stage:"Pretotype",                   phase:"In-development", rating:3, capitalNeeded:70400000,   capitalDeployed:0,           sector:"GovTech / LegalTech",         description:"Nigeria's probate process is fully manual and paper-heavy. ESTRA digitizes and creates a marketplace.", targetCustomer:"Legal trustees, Homeowners", expectedRevenue:"Transaction fee per document", rag:"Amber", milestones:"Seeking pilot state partnership", nextStep:"Pilot state partnership", burnRate:null, runway:null, revenueMTD:null, daysInStage:85 },
  { id:8,  name:"NII",          fullName:"National Insurance Interchange – Centralised API-first registry",  origination:"Coronation Group", inceptionYear:2025, lead:"Seyi Ahmed",        stage:"Pretotype",                   phase:"In-development", rating:5, capitalNeeded:null,       capitalDeployed:0,           sector:"InsurTech / GovTech",         description:"Nigeria lacks a unified source of truth for insurance, enabling fraud and low coverage. NII is a centralised registry.", targetCustomer:"Insurance companies, NAICOM", expectedRevenue:"API access licensing", rag:"Green", milestones:"Securing NAICOM leadership buy-in", nextStep:"Formal regulatory presentation to NAICOM", burnRate:null, runway:null, revenueMTD:null, daysInStage:60 },
  { id:9,  name:"Aleph Null",   fullName:"Aleph Null – Digital Asset Custody Service",                       origination:"Trium",           inceptionYear:2022, lead:"Mosa Issachar",     stage:"MVP",                         phase:"In-development", rating:3, capitalNeeded:2140900000, capitalDeployed:13676000,   sector:"Digital Assets",              description:"Nigeria lacks a regulated domestic custodian for crypto. Aleph Null provides SEC-regulated digital asset custody.", targetCustomer:"HNIs, Retail investors", expectedRevenue:"Custody fees, transaction fees", rag:"Amber", milestones:"Beta testing phase commencing", nextStep:"Onboard QA testing partner", burnRate:null, runway:null, revenueMTD:null, daysInStage:180 },
  { id:10, name:"Sana",         fullName:"Sana – Marketplace for fractional ownership of high-value assets", origination:"Coronation Group", inceptionYear:2025, lead:"Mosa Issachar",     stage:"Idea",                        phase:"IC",             rating:3, capitalNeeded:null,       capitalDeployed:0,           sector:"Alternative Investments",     description:"High-value alternative assets in Nigeria accessible only to HNIs. Sana enables regulated fractional ownership.", targetCustomer:"Retail investors, HNIs", expectedRevenue:"Transaction fees", rag:"Amber", milestones:"Decision on pilot asset class pending", nextStep:"IC review", burnRate:null, runway:null, revenueMTD:null, daysInStage:45 },
  { id:11, name:"TrustCore",    fullName:"TrustCore – Trust Service Provider for digital trade documents",    origination:"Trium",           inceptionYear:2026, lead:"Olanrewaju Taiwo",  stage:"Idea",                        phase:"IC",             rating:4, capitalNeeded:null,       capitalDeployed:0,           sector:"Trade Finance / LegalTech",   description:"Cross-border trade in Nigeria remains paper-based. TrustCore provides digital trust services.", targetCustomer:"Corporate finance teams, Large corporates", expectedRevenue:"Transaction fee per document", rag:"Amber", milestones:"eMudhra identified as preferred tech partner", nextStep:"IC Approval; partnership proposal to eMudhra", burnRate:null, runway:null, revenueMTD:null, daysInStage:30 },
  { id:12, name:"ECE",          fullName:"Event Contract Exchange – Platform for trading real world events",  origination:"OSAPT",           inceptionYear:2026, lead:"Olanrewaju Taiwo",  stage:"Idea",                        phase:"IC",             rating:3, capitalNeeded:null,       capitalDeployed:0,           sector:"Alternative Finance",         description:"Nigeria lacks a regulated market for event-contingent financial contracts.", targetCustomer:"Institutional investors, Retail traders", expectedRevenue:"Trading fees", rag:"Amber", milestones:"SA support for SEC buy-in; SEC workshop planned", nextStep:"IC approval", burnRate:null, runway:null, revenueMTD:null, daysInStage:30 },
  { id:13, name:"NIDHE",        fullName:"Nigeria Digital Health Infrastructure",                             origination:"OSAPT",           inceptionYear:2026, lead:"Seyi Ahmed",        stage:"Idea",                        phase:"IC",             rating:4, capitalNeeded:null,       capitalDeployed:0,           sector:"HealthTech",                  description:"Nigeria's health sector is fragmented. NIDHE creates a national digital health ecosystem.", targetCustomer:"Federal Ministry of Health, HMOs", expectedRevenue:"Government SaaS concession", rag:"Amber", milestones:"Executive order pending; IC submission completed", nextStep:"IC approval", burnRate:null, runway:null, revenueMTD:null, daysInStage:30 },
  { id:14, name:"Delta",        fullName:"Delta – USSD channel for stock trading",                            origination:"Trium",           inceptionYear:2021, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",      rating:1, capitalNeeded:null,       capitalDeployed:0,           sector:"Capital Market",              description:"Stock trading inaccessible via USSD. Sunsetted due to regulatory challenges.", targetCustomer:"Mass market consumers", expectedRevenue:"N/A", rag:"Red", milestones:"Sunsetted", nextStep:"N/A", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
  { id:15, name:"Epsilon",      fullName:"Epsilon – Digital escrow payments platform",                        origination:"Trium",           inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",      rating:0, capitalNeeded:null,       capitalDeployed:0,           sector:"Financial Inclusion",         description:"Digital escrow platform. Sunsetted due to market timing.", targetCustomer:"E-commerce platforms", expectedRevenue:"N/A", rag:"Red", milestones:"Sunsetted", nextStep:"N/A", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
  { id:16, name:"Eta",          fullName:"Eta – SDK for lenders to access alternative data",                  origination:"Trium",           inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",      rating:0, capitalNeeded:null,       capitalDeployed:0,           sector:"Credit Infrastructure",       description:"Alternative data SDK for lenders. Sunsetted.", targetCustomer:"Digital lenders", expectedRevenue:"N/A", rag:"Red", milestones:"Sunsetted", nextStep:"N/A", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
  { id:17, name:"Zeta",         fullName:"Zeta – SDK for digital lenders to verify identities",               origination:"Trium",           inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",      rating:0, capitalNeeded:null,       capitalDeployed:0,           sector:"Financial Inclusion",         description:"Identity verification SDK. Sunsetted.", targetCustomer:"Digital lenders", expectedRevenue:"N/A", rag:"Red", milestones:"Sunsetted", nextStep:"N/A", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
  { id:18, name:"Kappa",        fullName:"Kappa – Mobile channel for automated insurance",                    origination:"Trium",           inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",      rating:0, capitalNeeded:null,       capitalDeployed:0,           sector:"Financial Inclusion",         description:"Automated insurance via mobile. Sunsetted.", targetCustomer:"Insurers", expectedRevenue:"N/A", rag:"Red", milestones:"Sunsetted", nextStep:"N/A", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
  { id:19, name:"CAFU-NOISIA",  fullName:"CAFU-NOISIA – On-demand auto services and fuel delivery",           origination:"Trium",           inceptionYear:2022, lead:"Seyi Ahmed",        stage:"Sunsetted",                   phase:"Sunsetted",      rating:0, capitalNeeded:null,       capitalDeployed:0,           sector:"Logistics",                   description:"On-demand auto services. Sunsetted due to logistics complexity.", targetCustomer:"Fleet operators", expectedRevenue:"N/A", rag:"Red", milestones:"Sunsetted", nextStep:"N/A", burnRate:null, runway:null, revenueMTD:null, daysInStage:null },
];

const INIT_BANK = [
  { id:"b1",  name:"Corosync",       sector:"AI / ERP",             description:"AI tool for identifying strategic partnership opportunities." },
  { id:"b2",  name:"UniScore",       sector:"Credit Infrastructure", description:"Unified credit score built from bureau, fintech, and telco data." },
  { id:"b3",  name:"Aura AI",        sector:"AI",                   description:"AI-powered platform for local-language customer support." },
  { id:"b4",  name:"Travel Africa",  sector:"Travel-tech",          description:"End-to-end travel booking platform for Africa." },
  { id:"b5",  name:"ScendCentra",    sector:"Financial Inclusion",  description:"Multi-currency virtual account for global payments." },
  { id:"b6",  name:"PayNaija Direct",sector:"Financial Inclusion",  description:"Direct bank-to-bank online payments without cards." },
  { id:"b7",  name:"Farmzy",         sector:"Agritech",             description:"Marketplace linking consumers and retailers to fresh food suppliers." },
  { id:"b8",  name:"FreitGo",        sector:"Logistics",            description:"Digital freight forwarding and shipment management platform." },
  { id:"b9",  name:"E-Court",        sector:"GovTech",              description:"E-Court Management System — court processes digitized." },
  { id:"b10", name:"LandRegistry",   sector:"GovTech",              description:"Digital Land Registry & title/property verification system." },
  { id:"b11", name:"PowerHer Africa",sector:"Financial Inclusion",  description:"Community hubs providing women with financial services." },
  { id:"b12", name:"EarnNow",        sector:"HR Tech",              description:"Employee Pay On-Demand — instant access to earned wages." },
];

const INIT_SERVICES = [
  { id:"s1", name:"Detty Fusion",      stage:"MVP",       phase:"Live",           origination:"Access Bank",        client:"Access Bank",                          clientContact:"Ijeoma Rita",       triumLead:"Reva Attah",   engagementType:"Payment Aggregator", feeStructure:"Revenue Share", dealValue:"Nill", monthlyUpdate:"Trium has completed the collaboration signing process. Agreement pending execution by Access Bank.", nextStep:"Execute collaboration agreement", rag:"Amber" },
  { id:"s2", name:"USSD for Insurance",stage:"Pretotype", phase:"In-Development", origination:"CIL",                client:"CIL (Coronation Insurance Limited)",    clientContact:"Olawunmi Kolawole", triumLead:"Seyi Ahmed",   engagementType:"Co-Build",           feeStructure:"Revenue Share", dealValue:"Nill", monthlyUpdate:"Project in follow-up phase. Trium has repeatedly requested Coronation's feasibility review — response pending.", nextStep:"Await Coronation feasibility review", rag:"Red" },
];

const INIT_DECISIONS = [
  { id:"d1", venture:"Elysium",   decision:"Funding & Co-Development Sign-off",   context:"VbaaS engagement requires sign-off with Access ARM Pensions for funding.", deadline:"2026-04-26", owner:"Seyi Ahmed",       status:"Pending" },
  { id:"d2", venture:"TrustCore", decision:"IC Approval to advance to pretotype", context:"Investment Committee Approval required to advance idea to pretotype.",      deadline:"2026-05-26", owner:"Olanrewaju Taiwo", status:"Pending" },
];

const INIT_ACTIONS = [
  { id:"a1", action:"Authorize independent audit of NGX accounts to validate Trium's revenue share.",           venture:"Sigma",    owner:"Trium Finance", dueDate:"2026-03-28", priority:"High",   status:"Pending" },
  { id:"a2", action:"Initiate high-level engagement with NIMC and CAC for consortium partnership discussions.", venture:"Pi",       owner:"Seyi Ahmed",    dueDate:"2026-04-29", priority:"High",   status:"Pending" },
  { id:"a3", action:"Approve onboarding of independent QA testing partner; commence beta testing.",             venture:"Aleph Null",owner:"Mosa Issachar", dueDate:"2026-04-30", priority:"Medium", status:"Pending" },
  { id:"a4", action:"Convene strategic review with Federal Ministry of Health for executive order alignment.",  venture:"NIDHE",    owner:"Seyi Ahmed",    dueDate:"2026-05-01", priority:"High",   status:"Pending" },
  { id:"a5", action:"Secure NAICOM leadership buy-in through formal regulatory presentation.",                  venture:"NII",      owner:"Seyi Ahmed",    dueDate:"2026-05-02", priority:"High",   status:"On Track" },
];

const STAGES = ["Idea","Pretotype","MVP","Venture/Platform (Built)","Venture/Platform (Invested)","Sunsetted"];

const STAGE_META = {
  "Idea":                        { short:"Idea",     color:"#7F77DD", light:{ bg:"#EEEDFE", text:"#3C3489" }, dark:{ bg:"#1e0a3c", text:"#c4b5fd" } },
  "Pretotype":                   { short:"Pretotype",color:"#BA7517", light:{ bg:"#FAEEDA", text:"#633806" }, dark:{ bg:"#1c1509", text:"#fbbf24" } },
  "MVP":                         { short:"MVP",      color:"#1D9E75", light:{ bg:"#E1F5EE", text:"#085041" }, dark:{ bg:"#052e16", text:"#34d399" } },
  "Venture/Platform (Built)":    { short:"Venture",  color:"#185FA5", light:{ bg:"#E6F1FB", text:"#0C447C" }, dark:{ bg:"#0c1a2e", text:"#38bdf8" } },
  "Venture/Platform (Invested)": { short:"Invested", color:"#534AB7", light:{ bg:"#EEEDFE", text:"#3C3489" }, dark:{ bg:"#1e0a3c", text:"#a78bfa" } },
  "Sunsetted":                   { short:"Sunsetted",color:"#888780", light:{ bg:"#F1EFE8", text:"#5F5E5A" }, dark:{ bg:"#111827", text:"#9ca3af" } },
};

const RAG_COLORS = {
  Green: { light:{ bg:"#E1F5EE",text:"#085041" }, dark:{ bg:"#052e16",text:"#34d399" }, dot:"#1D9E75" },
  Amber: { light:{ bg:"#FAEEDA",text:"#633806" }, dark:{ bg:"#1c1509",text:"#fbbf24" }, dot:"#BA7517" },
  Red:   { light:{ bg:"#FCEBEB",text:"#791F1F" }, dark:{ bg:"#1c0a0a",text:"#f87171" }, dot:"#E24B4A" },
};

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmt = (n) => {
  if (n===null||n===undefined||n===0||n==="N/A"||n==="TBD ") return "—";
  if (typeof n==="string") return n;
  if (n>=1e9) return `₦${(n/1e9).toFixed(1)}bn`;
  if (n>=1e6) return `₦${(n/1e6).toFixed(1)}m`;
  if (n>=1e3) return `₦${(n/1e3).toFixed(0)}k`;
  return `₦${n}`;
};
const daysDue = (d) => d ? Math.ceil((new Date(d)-new Date())/86400000) : null;
const isOverdue = (d) => d && new Date(d) < new Date();
const similarity = (a, b) => {
  a = a.toLowerCase().trim(); b = b.toLowerCase().trim();
  if (a===b) return 1;
  if (a.includes(b)||b.includes(a)) return 0.85;
  const words1 = new Set(a.split(/\s+/));
  const words2 = b.split(/\s+/);
  const common = words2.filter(w=>words1.has(w)).length;
  return common / Math.max(words1.size, words2.length);
};

const LS = {
  get: (k) => { try { const v=localStorage.getItem(k); return v?JSON.parse(v):null; } catch{return null;} },
  set: (k,v) => { try { localStorage.setItem(k,JSON.stringify(v)); } catch{} },
};

const newAuditEntry = (field, oldVal, newVal, user="Admin") => ({
  id: Date.now(),
  timestamp: new Date().toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}),
  field, oldVal, newVal, user,
});

async function callClaude(prompt, maxTokens=1024) {
  const res = await fetch("/api/claude", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body: JSON.stringify({ model:"claude-sonnet-4-20250514", max_tokens:maxTokens, messages:[{role:"user",content:prompt}] }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message||"API error");
  return data.content?.map(b=>b.text||"").join("")||"";
}

function parseJSON(text) {
  const c = text.replace(/```json|```/g,"").trim();
  try { return JSON.parse(c); } catch { const m=c.match(/[\[{][\s\S]*[\]}]/); if(m) return JSON.parse(m[0]); throw new Error("Parse error"); }
}

function healthScore(portfolio) {
  const active = portfolio.filter(p=>!["Sunsetted"].includes(p.stage));
  const advanced = active.filter(p=>["MVP","Venture/Platform (Built)","Venture/Platform (Invested)"].includes(p.stage));
  const pretotypes = active.filter(p=>p.stage==="Pretotype");
  const deployed = active.filter(p=>p.capitalDeployed>0);
  const sectors = new Set(active.map(p=>(p.sector||"").split("/")[0].trim()));
  let s = Math.round((advanced.length/Math.max(active.length,1))*35);
  s += Math.min(25, pretotypes.length*5);
  s += Math.round((deployed.length/Math.max(active.length,1))*20);
  s += Math.min(10, sectors.size*1.5);
  s += 10;
  return Math.min(100, Math.round(s));
}

// ── Excel Parser ──────────────────────────────────────────────────────────────
function parsePortfolioExcel(buffer) {
  const wb = XLSX.read(buffer, { type:"array", cellDates:true });
  const result = { portfolio:[], bank:[], services:[], decisions:[], actions:[], errors:[] };

  const getSheet = (names) => {
    for (const n of names) {
      const found = wb.SheetNames.find(s => s.toLowerCase().includes(n.toLowerCase()));
      if (found) return wb.Sheets[found];
    }
    return null;
  };

  const sheetToRows = (ws, headerRow=0) => {
    if (!ws) return [];
    const rows = XLSX.utils.sheet_to_json(ws, { header:1, defval:"" });
    const data = rows.filter(r => r.some(c => String(c).trim()));
    if (data.length <= headerRow) return [];
    const headers = data[headerRow].map(h => String(h||"").trim());
    const findCol = (...names) => {
      for (const n of names) {
        const idx = headers.findIndex(h => h.toLowerCase().includes(n.toLowerCase()));
        if (idx >= 0) return idx;
      }
      return -1;
    };
    return { headers, findCol, rows: data.slice(headerRow+1) };
  };

  // Portfolio Overview
  const poWs = getSheet(["Portfolio Overview","Portfolio"]);
  if (poWs) {
    const allRows = XLSX.utils.sheet_to_json(poWs, { header:1, defval:"" });
    // Find header row — look for "Initiatives" or "Stage"
    let headerIdx = 0;
    for (let i=0; i<Math.min(15,allRows.length); i++) {
      const row = allRows[i].map(c=>String(c||"").trim().toLowerCase());
      if (row.includes("initiatives")||row.includes("stage")) { headerIdx=i; break; }
    }
    const headers = allRows[headerIdx].map(h=>String(h||"").trim());
    const fc = (...names) => {
      for (const n of names) {
        const idx = headers.findIndex(h=>h.toLowerCase().includes(n.toLowerCase()));
        if (idx>=0) return idx;
      }
      return -1;
    };
    const iName=fc("initiative","name"), iOrig=fc("origination"), iYear=fc("inception"), iLead=fc("lead"),
          iStage=fc("stage"), iPhase=fc("phase"), iRating=fc("rating"), iCapN=fc("capital needed"),
          iCapD=fc("capital deployed"), iSector=fc("sector","theme"), iDesc=fc("description","problem");

    for (let r=headerIdx+1; r<allRows.length; r++) {
      const row = allRows[r];
      const name = String(row[iName]||"").trim();
      if (!name || name.startsWith("=") || name === "#") continue;
      const stage = String(row[iStage]||"").trim();
      if (!STAGES.includes(stage) && !["Reserved","Idea"].includes(stage)) continue;
      result.portfolio.push({
        id: Date.now()+r, name: name.replace(/^\s+/,""),
        fullName: name.replace(/^\s+/,""),
        origination: String(row[iOrig]||"").trim(),
        inceptionYear: parseInt(row[iYear])||new Date().getFullYear(),
        lead: String(row[iLead]||"").trim(),
        stage: STAGES.includes(stage) ? stage : "Idea",
        phase: String(row[iPhase]||"").trim(),
        rating: parseFloat(row[iRating])||null,
        capitalNeeded: parseFloat(String(row[iCapN]||"").replace(/[^\d.]/g,""))||null,
        capitalDeployed: parseFloat(String(row[iCapD]||"").replace(/[^\d.]/g,""))||0,
        sector: String(row[iSector]||"").trim(),
        description: String(row[iDesc]||"").trim(),
        rag: "Amber", milestones:"", nextStep:"",
        targetCustomer:"", expectedRevenue:"", source:"imported",
        burnRate:null, runway:null, revenueMTD:null,
      });
    }
  }

  // Bank sheet
  const bankWs = getSheet(["Bank"]);
  if (bankWs) {
    const { findCol, rows, headers } = sheetToRows(bankWs, 
      XLSX.utils.sheet_to_json(bankWs,{header:1,defval:""}).findIndex(r=>r.some(c=>String(c||"").includes("Initiatives")||String(c||"").includes("Stage")))
    ) || {};
    if (rows) {
      const iName=findCol("initiative","name"), iSector=findCol("sector","theme","node"), iDesc=findCol("description","problem");
      rows.forEach((row,i) => {
        const name = String(row[iName]||"").trim();
        if (!name||name.startsWith("=")) return;
        result.bank.push({ id:"b_"+Date.now()+i, name: name.replace(/^\s+/,""), fullName: name.replace(/^\s+/,""), sector: String(row[iSector]||"").trim(), description: String(row[iDesc]||"").trim() });
      });
    }
  }

  // Services sheet
  const svcWs = getSheet(["Service","Services"]);
  if (svcWs) {
    const allRows = XLSX.utils.sheet_to_json(svcWs,{header:1,defval:""});
    const headerIdx = allRows.findIndex(r=>r.some(c=>String(c||"").toLowerCase().includes("initiative")));
    if (headerIdx>=0) {
      const headers=allRows[headerIdx].map(h=>String(h||"").trim());
      const fc=(...ns)=>{for(const n of ns){const i=headers.findIndex(h=>h.toLowerCase().includes(n.toLowerCase()));if(i>=0)return i;}return -1;};
      const iName=fc("initiative"),iStage=fc("stage"),iPhase=fc("phase"),iOrig=fc("origination"),iClient=fc("client"),iLead=fc("engagement lead","trium"),iType=fc("engagement type","type"),iFee=fc("fee"),iDeal=fc("deal"),iUpdate=fc("monthly","update");
      for (let r=headerIdx+1;r<allRows.length;r++) {
        const row=allRows[r], name=String(row[iName]||"").trim();
        if (!name||name.startsWith("=")) continue;
        result.services.push({ id:"s_"+Date.now()+r, name, stage:String(row[iStage]||"").trim(), phase:String(row[iPhase]||"").trim(), origination:String(row[iOrig]||"").trim(), client:String(row[iClient]||"").trim(), triumLead:String(row[iLead]||"").trim(), engagementType:String(row[iType]||"").trim(), feeStructure:String(row[iFee]||"").trim(), dealValue:String(row[iDeal]||"").trim(), monthlyUpdate:String(row[iUpdate]||"").trim(), rag:"Amber", nextStep:"" });
      }
    }
  }

  // Decisions & Actions
  const daWs = getSheet(["Decision","Actions"]);
  if (daWs) {
    const allRows = XLSX.utils.sheet_to_json(daWs,{header:1,defval:""});
    let mode="decisions";
    for (let r=0;r<allRows.length;r++) {
      const row=allRows[r];
      const text=row.map(c=>String(c||"").trim()).join("|").toLowerCase();
      if (text.includes("action item")||text.includes("follow")) { mode="actions"; continue; }
      if (typeof row[0]==="number"||/^\d+$/.test(String(row[0]).trim())) {
        if (mode==="decisions"&&row[2]) {
          result.decisions.push({ id:"d_"+Date.now()+r, venture:String(row[1]||"").trim(), decision:String(row[2]||"").trim(), context:String(row[3]||"").trim(), deadline:row[4]?new Date(row[4]).toISOString().slice(0,10):"", owner:String(row[5]||"").trim(), status:String(row[6]||"Pending").trim() });
        } else if (mode==="actions"&&row[1]) {
          result.actions.push({ id:"a_"+Date.now()+r, action:String(row[1]||"").trim(), venture:String(row[2]||"").trim(), owner:String(row[3]||"").trim(), dueDate:row[4]?new Date(row[4]).toISOString().slice(0,10):"", priority:String(row[5]||"Medium").trim(), status:String(row[6]||"Pending").trim() });
        }
      }
    }
  }

  return result;
}

// ── Theme-aware style helpers ─────────────────────────────────────────────────
const useTheme = () => {
  const [theme, setTheme] = useState(() => LS.get("vanta_theme")||"light");
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    LS.set("vanta_theme", theme);
  }, [theme]);
  const toggle = () => setTheme(t => t==="dark"?"light":"dark");
  const dark = theme==="dark";
  return { theme, toggle, dark };
};

// CSS variable-based styles
const C = () => ({
  bg:        "var(--bg)",
  sidebar:   "var(--sidebar)",
  card:      "var(--card)",
  border:    "var(--cardBorder)",
  text:      "var(--text)",
  muted:     "var(--textMuted)",
  dim:       "var(--textDim)",
  accent:    "var(--accent)",
  accentBg:  "var(--accentBg)",
  teal:      "var(--teal)",
  tealBg:    "var(--tealBg)",
  gold:      "var(--gold)",
  goldBg:    "var(--goldBg)",
  red:       "var(--red)",
  redBg:     "var(--redBg)",
  green:     "var(--green)",
  greenBg:   "var(--greenBg)",
  purple:    "var(--purple)",
  purpleBg:  "var(--purpleBg)",
  input:     "var(--inputBg)",
});

const card = { background:"var(--card)", border:"1px solid var(--cardBorder)", borderRadius:12, padding:"18px 20px" };
const cardSm = { ...card, borderRadius:9, padding:"12px 14px" };
const lbl = { fontSize:11, fontWeight:600, color:"var(--textMuted)", marginBottom:5, display:"block", letterSpacing:"0.4px", textTransform:"uppercase" };
const IS = { width:"100%", background:"var(--inputBg)", border:"1px solid var(--cardBorder)", borderRadius:7, padding:"8px 11px", fontSize:13, color:"var(--text)", fontFamily:"inherit", outline:"none", resize:"vertical" };
const btn = (primary, danger) => ({
  background: danger?"var(--redBg)":primary?"var(--accent)":"transparent",
  color: danger?"var(--red)":primary?"#fff":"var(--textMuted)",
  border: danger?"1px solid var(--red)":primary?"none":"1px solid var(--cardBorder)",
  borderRadius:7, padding:"8px 16px", fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:"inherit",
});

// ── Sub-components ────────────────────────────────────────────────────────────
function StageBadge({ stage, dark }) {
  const m = STAGE_META[stage]||STAGE_META["Sunsetted"];
  const t = dark ? m.dark : m.light;
  return <span style={{ background:t.bg, color:t.text, fontSize:11, fontWeight:600, padding:"2px 9px", borderRadius:20, display:"inline-block" }}>{m.short}</span>;
}

function RagBadge({ rag, dark }) {
  const r = RAG_COLORS[rag]||RAG_COLORS["Amber"];
  const t = dark ? r.dark : r.light;
  return <span style={{ background:t.bg, color:t.text, fontSize:11, fontWeight:600, padding:"2px 9px", borderRadius:20, display:"inline-block" }}>{rag||"—"}</span>;
}

function RatingDots({ rating }) {
  return <span style={{display:"inline-flex",gap:3}}>
    {[1,2,3,4,5].map(i=><span key={i} style={{width:6,height:6,borderRadius:"50%",display:"inline-block",background:i<=(rating||0)?"var(--gold)":"var(--cardBorder)"}}/>)}
  </span>;
}

function EditableField({ label, value, onChange, type="text", options, multiline, isAdmin }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value||"");

  if (!isAdmin) return (
    <div><span style={lbl}>{label}</span>
      <div style={{fontSize:13,color:"var(--text)",lineHeight:1.6}}>{value||"—"}</div>
    </div>
  );

  if (!editing) return (
    <div style={{cursor:"pointer"}} onClick={()=>{setDraft(value||"");setEditing(true);}}>
      <span style={lbl}>{label} <span style={{color:"var(--accent)",fontSize:10,fontWeight:400}}>✎</span></span>
      <div style={{fontSize:13,color:"var(--text)",lineHeight:1.6}}>{value||<em style={{color:"var(--textMuted)"}}>Click to edit</em>}</div>
    </div>
  );

  return (
    <div>
      <span style={lbl}>{label}</span>
      {options ? (
        <select value={draft} onChange={e=>setDraft(e.target.value)} style={{...IS,resize:"none"}}>
          {options.map(o=><option key={o} value={o}>{o}</option>)}
        </select>
      ) : multiline ? (
        <textarea style={{...IS,minHeight:60}} value={draft} onChange={e=>setDraft(e.target.value)} autoFocus/>
      ) : (
        <input style={{...IS,resize:"none"}} value={draft} onChange={e=>setDraft(e.target.value)} type={type} autoFocus/>
      )}
      <div style={{display:"flex",gap:6,marginTop:6}}>
        <button onClick={()=>{onChange(draft);setEditing(false);}} style={{...btn(true),padding:"4px 12px",fontSize:12}}>Save</button>
        <button onClick={()=>setEditing(false)} style={{...btn(false),padding:"4px 10px",fontSize:12,opacity:0.6}}>Cancel</button>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, color }) {
  return (
    <div style={{ background:"var(--card)", border:"1px solid var(--cardBorder)", borderRadius:10, padding:"16px 18px", textAlign:"center" }}>
      <div style={{fontSize:11,fontWeight:600,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase",marginBottom:8}}>{label}</div>
      <div style={{fontSize:26,fontWeight:700,color:color||"var(--text)",lineHeight:1}}>{value}</div>
      {sub && <div style={{fontSize:12,color:"var(--textMuted)",marginTop:5}}>{sub}</div>}
    </div>
  );
}

// ── IMPORT MODAL ──────────────────────────────────────────────────────────────
function ImportModal({ onClose, currentPortfolio, onImport }) {
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [err, setErr] = useState("");
  const [duplicates, setDuplicates] = useState([]);
  const [dupDecisions, setDupDecisions] = useState({});
  const [step, setStep] = useState("upload"); // upload | review | duplicates | done
  const fileRef = useRef();

  const parseFile = async (f) => {
    setParsing(true); setErr(""); setParsed(null);
    try {
      const ab = await f.arrayBuffer();
      const result = parsePortfolioExcel(ab);
      // Find duplicates
      const dups = [];
      result.portfolio.forEach(newItem => {
        const match = currentPortfolio.find(existing => similarity(existing.name, newItem.name) >= 0.75);
        if (match) dups.push({ newItem, existing: match, key: newItem.id });
      });
      setParsed(result);
      setDuplicates(dups);
      const decisions = {};
      dups.forEach(d => { decisions[d.key] = "keep_both"; });
      setDupDecisions(decisions);
      setStep(dups.length > 0 ? "duplicates" : "review");
    } catch(e) { setErr("Could not parse file: "+e.message); }
    setParsing(false);
  };

  const doImport = () => {
    if (!parsed) return;
    let newPortfolio = [...currentPortfolio];
    parsed.portfolio.forEach(item => {
      const dup = duplicates.find(d => d.key === item.id);
      if (dup) {
        const dec = dupDecisions[item.id];
        if (dec === "replace") { newPortfolio = newPortfolio.map(p => p.id === dup.existing.id ? { ...item, id: dup.existing.id } : p); }
        else if (dec === "discard") { /* skip */ }
        else { newPortfolio.push(item); } // keep both
      } else { newPortfolio.push(item); }
    });
    onImport({ portfolio: newPortfolio, bank: parsed.bank.length>0?parsed.bank:null, services: parsed.services.length>0?parsed.services:null, decisions: parsed.decisions.length>0?parsed.decisions:null, actions: parsed.actions.length>0?parsed.actions:null });
    setStep("done");
  };

  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000,padding:20}}>
      <div style={{...card,width:"100%",maxWidth:640,maxHeight:"85vh",overflowY:"auto"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
          <div style={{fontSize:17,fontWeight:700,color:"var(--text)"}}>Import Portfolio Excel</div>
          <button onClick={onClose} style={{...btn(false),padding:"4px 10px",fontSize:12}}>✕ Close</button>
        </div>

        {step==="done" && (
          <div style={{textAlign:"center",padding:"24px 0"}}>
            <div style={{fontSize:18,fontWeight:700,color:"var(--teal)",marginBottom:8}}>✓ Import complete</div>
            <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>{parsed.portfolio.length} portfolio items, {parsed.bank.length} bank ideas, {parsed.services.length} services, {parsed.decisions.length} decisions, {parsed.actions.length} actions imported.</div>
            <button onClick={onClose} style={{...btn(true),padding:"9px 24px"}}>Done</button>
          </div>
        )}

        {step==="upload" && (
          <>
            <div style={{border:"2px dashed var(--cardBorder)",borderRadius:10,padding:"40px 24px",textAlign:"center",cursor:"pointer",marginBottom:16}} onClick={()=>fileRef.current?.click()}>
              <div style={{fontSize:14,fontWeight:600,marginBottom:6}}>{file?file.name:"Click to upload your portfolio Excel file"}</div>
              <div style={{fontSize:12,color:"var(--textMuted)"}}>Supports your MPR Excel format (.xlsx, .xls) — reads all sheets automatically</div>
              {file && <button onClick={e=>{e.stopPropagation();parseFile(file);}} disabled={parsing} style={{...btn(true),marginTop:14}}>{parsing?"Parsing…":"Parse file →"}</button>}
              <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{display:"none"}} onChange={e=>{setFile(e.target.files?.[0]);setErr("");}}/>
            </div>
            {err && <div style={{fontSize:13,color:"var(--red)",padding:"10px 12px",background:"var(--redBg)",borderRadius:8}}>{err}</div>}
          </>
        )}

        {step==="duplicates" && (
          <>
            <div style={{marginBottom:16}}>
              <div style={{fontSize:14,fontWeight:600,marginBottom:4}}>Duplicate detection — {duplicates.length} potential match{duplicates.length!==1?"es":""} found</div>
              <div style={{fontSize:12,color:"var(--textMuted)"}}>The imported file contains items with names similar to existing portfolio entries. Choose how to handle each.</div>
            </div>
            {duplicates.map(d => (
              <div key={d.key} style={{...cardSm,marginBottom:10,border:"1px solid var(--gold)"}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:10,flexWrap:"wrap",gap:8}}>
                  <div>
                    <div style={{fontSize:12,fontWeight:600}}>New: {d.newItem.name}</div>
                    <div style={{fontSize:11,color:"var(--textMuted)"}}>Existing: {d.existing.name} · {d.existing.stage}</div>
                  </div>
                  <div style={{display:"flex",gap:6}}>
                    {[["keep_both","Keep both"],["replace","Replace existing"],["discard","Discard new"]].map(([v,l])=>(
                      <button key={v} onClick={()=>setDupDecisions(prev=>({...prev,[d.key]:v}))}
                        style={{...btn(dupDecisions[d.key]===v),padding:"4px 10px",fontSize:11,
                          background:dupDecisions[d.key]===v?"var(--accent)":"transparent",
                          color:dupDecisions[d.key]===v?"#fff":"var(--textMuted)"}}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
            <button onClick={()=>setStep("review")} style={{...btn(true),marginTop:8}}>Continue to review →</button>
          </>
        )}

        {step==="review" && parsed && (
          <>
            <div style={{fontSize:14,fontWeight:600,marginBottom:14}}>Import summary</div>
            {[
              ["Portfolio initiatives", parsed.portfolio.length],
              ["Idea Bank entries", parsed.bank.length],
              ["Service engagements", parsed.services.length],
              ["Decisions", parsed.decisions.length],
              ["Action items", parsed.actions.length],
            ].map(([l,v]) => (
              <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"8px 0",borderBottom:"1px solid var(--cardBorder)",fontSize:13}}>
                <span style={{color:"var(--textMuted)"}}>{l}</span>
                <span style={{fontWeight:600,color:v>0?"var(--teal)":"var(--textDim)"}}>{v} item{v!==1?"s":""}</span>
              </div>
            ))}
            <div style={{marginTop:16,padding:"10px 14px",background:"var(--goldBg)",borderRadius:8,fontSize:12,color:"var(--gold)"}}>
              Note: Existing data will be preserved. Imported items will be added or replaced based on your duplicate decisions.
            </div>
            <div style={{display:"flex",gap:10,marginTop:16}}>
              <button onClick={doImport} style={{...btn(true),fontSize:14,padding:"10px 24px"}}>Confirm import →</button>
              <button onClick={()=>setStep(duplicates.length>0?"duplicates":"upload")} style={{...btn(false)}}>Back</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── DASHBOARD ─────────────────────────────────────────────────────────────────
function Dashboard({ portfolio, dark, decisions, actions, onSelectIdea, onNav }) {
  const [insights, setInsights] = useState([]);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsErr, setInsightsErr] = useState("");
  const [kSearch, setKSearch] = useState("");
  const [kLead, setKLead] = useState("All");
  const [kRag, setKRag] = useState("All");
  const [kSort, setKSort] = useState("default");
  const [hideSunset, setHideSunset] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const active = portfolio.filter(p=>p.stage!=="Sunsetted");
  const totalDep = portfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);
  const score = healthScore(portfolio);
  const scoreColor = score>=70?"var(--teal)":score>=50?"var(--gold)":"var(--red)";
  const overdue = actions.filter(a=>isOverdue(a.dueDate)&&a.status!=="Closed").length;
  const pending = decisions.filter(d=>d.status==="Pending").length;
  const leads = ["All",...new Set(portfolio.map(p=>p.lead).filter(Boolean))];
  const activeStages = hideSunset ? STAGES.filter(s=>s!=="Sunsetted") : STAGES;

  const filterIdeas = (ideas) => ideas.filter(p => {
    const q = kSearch.toLowerCase();
    return (!q||p.name.toLowerCase().includes(q)||(p.sector||"").toLowerCase().includes(q))
      && (kLead==="All"||p.lead===kLead)
      && (kRag==="All"||p.rag===kRag);
  });

  const sortIdeas = (ideas) => {
    const arr = [...ideas];
    switch(kSort) {
      case "name":    return arr.sort((a,b)=>a.name.localeCompare(b.name));
      case "ratingH": return arr.sort((a,b)=>(b.rating||0)-(a.rating||0));
      case "capital": return arr.sort((a,b)=>(b.capitalDeployed||0)-(a.capitalDeployed||0));
      case "stale":   return arr.sort((a,b)=>(b.daysInStage||0)-(a.daysInStage||0));
      default: return arr;
    }
  };

  const isFiltered = kSearch||kLead!=="All"||kRag!=="All";

  const loadInsights = async () => {
    setInsightsLoading(true); setInsightsErr("");
    try {
      const summary = portfolio.map(p=>`${p.name}|${p.stage}|${p.rag}|Rating:${p.rating||"—"}|Deployed:${fmt(p.capitalDeployed)}`).join("\n");
      const text = await callClaude(`You are a venture portfolio analyst for Trium Limited, a Nigerian venture builder.
Analyze this portfolio and give 5 sharp, specific, actionable observations. Reference actual initiative names. Be direct about risks, opportunities, and what needs immediate attention.
Portfolio:\n${summary}\nPending decisions: ${pending}. Overdue actions: ${overdue}. Total capital deployed: ${fmt(totalDep)}.
Reply ONLY with a JSON array of 5 strings, each 1-2 sentences. No preamble, no markdown.`);
      setInsights(parseJSON(text));
    } catch(e) { setInsightsErr("Could not load: "+e.message); }
    setInsightsLoading(false);
  };

  return (
    <div>
      <div style={{marginBottom:24}}>
        <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Portfolio Dashboard</div>
        <div style={{fontSize:13,color:"var(--textMuted)"}}>Trium Limited · {new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"long",year:"numeric"})}</div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:12,marginBottom:20}}>
        <StatCard label="Total Initiatives" value={portfolio.length} sub={`${active.length} active`}/>
        <StatCard label="Capital Deployed" value={fmt(totalDep)} sub="Lifetime" color="var(--accent)"/>
        <StatCard label="Portfolio Health" value={`${score}/100`} sub="Composite score" color={scoreColor}/>
        <StatCard label="Needs Attention" value={pending+overdue} sub={overdue>0?`${overdue} overdue`:""} color={pending+overdue>0?"var(--red)":"var(--textMuted)"}/>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"2fr 1fr",gap:16,marginBottom:20}}>
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:14}}>Stage distribution</div>
          <div style={{display:"flex",height:10,borderRadius:5,overflow:"hidden",gap:1,marginBottom:12}}>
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
              const m=STAGE_META[stage];
              return count>0?<div key={stage} style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:"var(--textMuted)"}}>
                <div style={{width:8,height:8,borderRadius:"50%",background:m.color}}/>
                {m.short} ({count})
              </div>:null;
            })}
          </div>
        </div>

        <div style={card}>
          <div style={{fontWeight:700,marginBottom:12}}>Needs attention</div>
          {[...decisions.filter(d=>d.status==="Pending").map(d=>({label:d.decision,venture:d.venture,deadline:d.deadline})),
            ...actions.filter(a=>a.status!=="Closed").map(a=>({label:a.action.slice(0,55)+"…",venture:a.venture,deadline:a.dueDate}))
          ].slice(0,5).map((item,i)=>{
            const dd=daysDue(item.deadline);
            const urgent=dd!==null&&dd<=0, soon=dd!==null&&dd<=7&&dd>0;
            return <div key={i} style={{display:"flex",gap:8,alignItems:"flex-start",padding:"7px 0",borderBottom:"1px solid var(--cardBorder)"}}>
              <div style={{width:6,height:6,borderRadius:"50%",background:urgent?"var(--red)":soon?"var(--gold)":"var(--textDim)",marginTop:5,flexShrink:0}}/>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:12,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.venture}</div>
                <div style={{fontSize:11,color:"var(--textMuted)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.label}</div>
              </div>
              {item.deadline&&<div style={{fontSize:10,color:urgent?"var(--red)":soon?"var(--gold)":"var(--textMuted)",flexShrink:0}}>{urgent?"Overdue":`${dd}d`}</div>}
            </div>;
          })}
          <button onClick={()=>onNav("decisions")} style={{...btn(false),width:"100%",marginTop:10,fontSize:12}}>View all →</button>
        </div>
      </div>

      {/* AI Insights */}
      <div style={{...card,marginBottom:20}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
          <div>
            <div style={{fontWeight:700,marginBottom:2}}>AI Portfolio Insights</div>
            <div style={{fontSize:12,color:"var(--textMuted)"}}>AI-generated observations about health, risk, and opportunity</div>
          </div>
          <button onClick={loadInsights} disabled={insightsLoading} style={{...btn(true),fontSize:12}}>
            {insightsLoading?"Analysing…":insights.length?"↻ Refresh":"Generate Insights"}
          </button>
        </div>
        {insightsErr&&<div style={{fontSize:13,color:"var(--red)",padding:"8px 12px",background:"var(--redBg)",borderRadius:6}}>{insightsErr}</div>}
        {insights.length>0&&<div style={{display:"grid",gap:8}}>
          {insights.map((ins,i)=><div key={i} style={{display:"flex",gap:10,alignItems:"flex-start",padding:"10px 12px",background:"var(--inputBg)",borderRadius:8}}>
            <div style={{width:22,height:22,borderRadius:"50%",background:"var(--accentBg)",color:"var(--accent)",fontSize:11,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{i+1}</div>
            <div style={{fontSize:13,lineHeight:1.6}}>{ins}</div>
          </div>)}
        </div>}
        {!insightsLoading&&!insights.length&&!insightsErr&&<div style={{textAlign:"center",padding:"20px 0",color:"var(--textMuted)",fontSize:13}}>Click "Generate Insights" to get AI-powered portfolio analysis</div>}
      </div>

      {/* Kanban */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10,flexWrap:"wrap",gap:8}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <div style={{fontWeight:700}}>Pipeline Kanban</div>
          {isFiltered&&<span style={{fontSize:11,padding:"2px 8px",borderRadius:20,background:"var(--accentBg)",color:"var(--accent)",fontWeight:600}}>{activeStages.reduce((s,st)=>s+sortIdeas(filterIdeas(portfolio.filter(p=>p.stage===st))).length,0)} shown</span>}
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <input style={{...IS,width:150,resize:"none",padding:"6px 10px",fontSize:12}} placeholder="Search…" value={kSearch} onChange={e=>setKSearch(e.target.value)}/>
          <button onClick={()=>setShowFilters(f=>!f)} style={{...btn(isFiltered),fontSize:12,padding:"6px 12px"}}>
            Filters{isFiltered?" •":""}
          </button>
          <select value={kSort} onChange={e=>setKSort(e.target.value)} style={{...IS,width:"auto",padding:"6px 10px",fontSize:12,resize:"none",cursor:"pointer"}}>
            <option value="default">Default order</option>
            <option value="name">Name A–Z</option>
            <option value="ratingH">Rating ↓</option>
            <option value="capital">Capital deployed</option>
            <option value="stale">Longest in stage</option>
          </select>
          <button onClick={()=>setHideSunset(s=>!s)} style={{...btn(hideSunset),fontSize:12,padding:"6px 12px"}}>
            {hideSunset?"Show sunsetted":"Hide sunsetted"}
          </button>
          {isFiltered&&<button onClick={()=>{setKSearch("");setKLead("All");setKRag("All");}} style={{...btn(false),fontSize:12,padding:"6px 10px",opacity:0.6}}>Clear</button>}
        </div>
      </div>

      {showFilters&&<div style={{display:"flex",gap:12,marginBottom:12,padding:"10px 14px",background:"var(--inputBg)",borderRadius:8,flexWrap:"wrap"}}>
        {[["Lead",leads,kLead,setKLead],["RAG",["All","Green","Amber","Red"],kRag,setKRag]].map(([label,opts,val,set])=>(
          <div key={label}>
            <div style={{...lbl,marginBottom:4}}>{label}</div>
            <select value={val} onChange={e=>set(e.target.value)} style={{...IS,width:"auto",padding:"5px 9px",fontSize:12,resize:"none",cursor:"pointer"}}>
              {opts.map(o=><option key={o} value={o}>{o==="All"?`All ${label}s`:o}</option>)}
            </select>
          </div>
        ))}
      </div>}

      <div style={{display:"grid",gridTemplateColumns:`repeat(${activeStages.length},minmax(0,1fr))`,gap:10,overflowX:"auto"}}>
        {activeStages.map(stage=>{
          const allIn=portfolio.filter(p=>p.stage===stage);
          const ideas=sortIdeas(filterIdeas(allIn));
          const m=STAGE_META[stage];
          const t=dark?m.dark:m.light;
          return <div key={stage}>
            <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:8}}>
              <div style={{width:7,height:7,borderRadius:"50%",background:m.color}}/>
              <div style={{fontSize:11,fontWeight:700,color:t.text}}>{m.short}</div>
              <div style={{fontSize:11,color:"var(--textDim)",marginLeft:"auto"}}>{ideas.length}{allIn.length!==ideas.length?`/${allIn.length}`:""}</div>
            </div>
            <div style={{display:"flex",flexDirection:"column",gap:7}}>
              {ideas.length===0&&isFiltered&&<div style={{fontSize:11,color:"var(--textDim)",textAlign:"center",padding:"10px 0",border:"1px dashed var(--cardBorder)",borderRadius:8}}>No match</div>}
              {ideas.map(idea=>{
                const stale=idea.daysInStage>180, warn=idea.daysInStage>90&&!stale;
                return <div key={idea.id} onClick={()=>onSelectIdea(idea)}
                  style={{background:"var(--card)",border:`1px solid ${stale?"var(--red)":warn?"var(--gold)":"var(--cardBorder)"}`,borderRadius:8,padding:"10px 11px",cursor:"pointer",transition:"border-color 0.15s"}}
                  onMouseEnter={e=>e.currentTarget.style.borderColor=m.color}
                  onMouseLeave={e=>e.currentTarget.style.borderColor=stale?"var(--red)":warn?"var(--gold)":"var(--cardBorder)"}>
                  <div style={{fontSize:12,fontWeight:700,marginBottom:3,lineHeight:1.3}}>{idea.name}</div>
                  <div style={{fontSize:10,color:"var(--textMuted)",marginBottom:5}}>{(idea.sector||"").split("/")[0].trim()}</div>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:3}}>
                    <RatingDots rating={idea.rating}/>
                    {idea.rag&&<div style={{width:6,height:6,borderRadius:"50%",background:RAG_COLORS[idea.rag]?.dot||"var(--textDim)"}}/>}
                  </div>
                  {idea.capitalDeployed>0&&<div style={{fontSize:10,color:"var(--accent)",marginTop:4}}>{fmt(idea.capitalDeployed)}</div>}
                  {idea.daysInStage>90&&<div style={{fontSize:9,color:stale?"var(--red)":"var(--gold)",marginTop:3}}>{idea.daysInStage}d{stale?" · stale":""}</div>}
                  {idea.source==="external"&&<div style={{fontSize:9,color:"var(--purple)",marginTop:2}}>External</div>}
                  {idea.source==="imported"&&<div style={{fontSize:9,color:"var(--teal)",marginTop:2}}>Imported</div>}
                </div>;
              })}
            </div>
          </div>;
        })}
      </div>
    </div>
  );
}

// ── REPOSITORY ────────────────────────────────────────────────────────────────
function Repository({ portfolio, dark, isAdmin, onSelectIdea }) {
  const [search, setSearch] = useState("");
  const [fStage, setFStage] = useState("All");
  const [fSector, setFSector] = useState("All");
  const [fLead, setFLead] = useState("All");
  const [fRag, setFRag] = useState("All");
  const sectors = ["All",...new Set(portfolio.map(p=>(p.sector||"").split("/")[0].trim()).filter(Boolean))];
  const leads   = ["All",...new Set(portfolio.map(p=>p.lead).filter(Boolean))];
  const filtered = portfolio.filter(p => {
    const q=search.toLowerCase();
    return (!q||p.name.toLowerCase().includes(q)||(p.description||"").toLowerCase().includes(q)||(p.sector||"").toLowerCase().includes(q))
      &&(fStage==="All"||p.stage===fStage)&&(fSector==="All"||(p.sector||"").includes(fSector))
      &&(fLead==="All"||p.lead===fLead)&&(fRag==="All"||p.rag===fRag);
  });
  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Idea Repository</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>{portfolio.length} initiatives across all stages</div>
      <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap"}}>
        <input style={{...IS,width:240,resize:"none"}} placeholder="Search ideas, sectors, descriptions…" value={search} onChange={e=>setSearch(e.target.value)}/>
        {[["Stage",["All",...STAGES],fStage,setFStage],["Sector",sectors,fSector,setFSector],["Lead",leads,fLead,setFLead],["RAG",["All","Green","Amber","Red"],fRag,setFRag]].map(([l,opts,v,set])=>(
          <select key={l} value={v} onChange={e=>set(e.target.value)} style={{...IS,width:"auto",cursor:"pointer",resize:"none"}}>
            {opts.map(o=><option key={o} value={o}>{o==="All"?`All ${l}s`:o}</option>)}
          </select>
        ))}
        <div style={{fontSize:12,color:"var(--textMuted)",alignSelf:"center",marginLeft:"auto"}}>{filtered.length} results</div>
      </div>
      <div style={{...card,padding:0,overflow:"hidden"}}>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
            <thead>
              <tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
                {["Initiative","Stage","Lead","Sector","Rating","Capital deployed","RAG",""].map(h=>(
                  <th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",whiteSpace:"nowrap",letterSpacing:"0.4px",textTransform:"uppercase"}}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(p=>(
                <tr key={p.id} style={{borderBottom:"1px solid var(--cardBorder)",cursor:"pointer"}}
                  onClick={()=>onSelectIdea(p)}
                  onMouseEnter={e=>e.currentTarget.style.background="var(--inputBg)"}
                  onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                  <td style={{padding:"11px 14px"}}>
                    <div style={{fontWeight:700}}>{p.name}</div>
                    <div style={{fontSize:11,color:"var(--textMuted)",maxWidth:220,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{(p.description||"").slice(0,60)}{(p.description||"").length>60?"…":""}</div>
                    {p.source==="external"&&<span style={{fontSize:9,background:"var(--purpleBg)",color:"var(--purple)",padding:"1px 5px",borderRadius:10,fontWeight:600}}>External</span>}
                    {p.source==="imported"&&<span style={{fontSize:9,background:"var(--tealBg)",color:"var(--teal)",padding:"1px 5px",borderRadius:10,fontWeight:600}}>Imported</span>}
                  </td>
                  <td style={{padding:"11px 14px"}}><StageBadge stage={p.stage} dark={dark}/></td>
                  <td style={{padding:"11px 14px",color:"var(--textMuted)"}}>{p.lead||"—"}</td>
                  <td style={{padding:"11px 14px",color:"var(--textMuted)",maxWidth:140,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{(p.sector||"—").split("/")[0].trim()}</td>
                  <td style={{padding:"11px 14px"}}>{typeof p.rating==="number"?<RatingDots rating={p.rating}/>:"—"}</td>
                  <td style={{padding:"11px 14px",color:p.capitalDeployed>0?"var(--accent)":"var(--textDim)"}}>{p.capitalDeployed>0?fmt(p.capitalDeployed):"—"}</td>
                  <td style={{padding:"11px 14px"}}><RagBadge rag={p.rag} dark={dark}/></td>
                  <td style={{padding:"11px 14px",color:"var(--textMuted)",fontSize:12}}>{p.phase||"—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length===0&&<div style={{textAlign:"center",padding:"32px",color:"var(--textMuted)"}}>No ideas match your filters</div>}
      </div>
    </div>
  );
}

// ── INITIATIVE PROFILE ────────────────────────────────────────────────────────
function InitiativeProfile({ idea, dark, isAdmin, onBack, onUpdate, auditLog }) {
  const [promoting, setPromoting] = useState(false);
  const m = STAGE_META[idea.stage]||STAGE_META["Sunsetted"];
  const t = dark ? m.dark : m.light;
  const idx = STAGES.indexOf(idea.stage);
  const nextStage = idx>=0&&idx<STAGES.length-1?STAGES[idx+1]:null;

  const update = (field) => (val) => {
    onUpdate(idea.id, { [field]: val }, field, idea[field], val);
  };

  const ideaAudit = auditLog.filter(e=>e.ideaId===idea.id).slice(-5).reverse();

  return (
    <div>
      <button onClick={onBack} style={{...btn(false),marginBottom:18,fontSize:12}}>← Back to repository</button>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:22,flexWrap:"wrap",gap:12}}>
        <div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:8,flexWrap:"wrap"}}>
            <StageBadge stage={idea.stage} dark={dark}/>
            <span style={{fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:20,border:`1px solid ${idea.phase==="Live"?"var(--teal)":"var(--gold)"}`,color:idea.phase==="Live"?"var(--teal)":"var(--gold)"}}>{idea.phase||"—"}</span>
            {idea.source==="external"&&<span style={{background:"var(--purpleBg)",color:"var(--purple)",fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:20}}>External idea</span>}
            {idea.source==="imported"&&<span style={{background:"var(--tealBg)",color:"var(--teal)",fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:20}}>Imported</span>}
          </div>
          <div style={{fontSize:20,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>{idea.fullName||idea.name}</div>
          <div style={{fontSize:13,color:"var(--textMuted)"}}>{idea.sector} · {idea.origination} · Est. {idea.inceptionYear}</div>
        </div>
        {isAdmin&&nextStage&&<button onClick={()=>setPromoting(true)} style={{...btn(true),fontSize:13}}>
          Promote to {STAGE_META[nextStage]?.short} →
        </button>}
      </div>

      {promoting&&<div style={{...card,marginBottom:18,background:t.bg,border:`1px solid ${m.color}40`}}>
        <div style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:6}}>Promote {idea.name} to {nextStage}?</div>
        <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:12}}>Ensure all phase gate requirements are met before promoting.</div>
        <div style={{display:"flex",gap:8}}>
          <button onClick={()=>{update("stage")(nextStage);setPromoting(false);}} style={{...btn(true),fontSize:13}}>Confirm</button>
          <button onClick={()=>setPromoting(false)} style={{...btn(false),fontSize:13}}>Cancel</button>
        </div>
      </div>}

      <div style={{display:"grid",gridTemplateColumns:"2fr 1fr",gap:16}}>
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <div style={card}>
            <div style={{fontWeight:700,marginBottom:14}}>Core Details</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
              <EditableField label="Lead" value={idea.lead} onChange={update("lead")} isAdmin={isAdmin}/>
              <EditableField label="Origination" value={idea.origination} onChange={update("origination")} isAdmin={isAdmin}/>
              <EditableField label="Inception Year" value={String(idea.inceptionYear||"")} onChange={update("inceptionYear")} isAdmin={isAdmin}/>
              <EditableField label="Sector" value={idea.sector} onChange={update("sector")} isAdmin={isAdmin}/>
              <EditableField label="Target Customer" value={idea.targetCustomer} onChange={update("targetCustomer")} isAdmin={isAdmin} multiline/>
              <EditableField label="Expected Revenue" value={idea.expectedRevenue} onChange={update("expectedRevenue")} isAdmin={isAdmin} multiline/>
            </div>
          </div>
          <div style={card}>
            <div style={{fontWeight:700,marginBottom:10}}>Problem Statement</div>
            <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.7}}>{idea.description||"—"}</div>
          </div>
          <div style={card}>
            <div style={{fontWeight:700,marginBottom:12}}>Progress & Next Steps</div>
            <div style={{marginBottom:14}}>
              <EditableField label="Current Milestones" value={idea.milestones} onChange={update("milestones")} isAdmin={isAdmin} multiline/>
            </div>
            <EditableField label="Next Step" value={idea.nextStep} onChange={update("nextStep")} isAdmin={isAdmin} multiline/>
          </div>
          {ideaAudit.length>0&&<div style={card}>
            <div style={{fontWeight:700,marginBottom:12}}>Audit Trail</div>
            {ideaAudit.map((e,i)=>(
              <div key={i} style={{fontSize:12,color:"var(--textMuted)",padding:"5px 0",borderBottom:"1px solid var(--cardBorder)"}}>
                <span style={{color:"var(--text)",fontWeight:600}}>{e.field}</span> changed {e.oldVal?`from "${String(e.oldVal).slice(0,30)}"`:""} to "<span style={{color:"var(--accent)"}}>{String(e.newVal).slice(0,30)}</span>" · {e.timestamp}
              </div>
            ))}
          </div>}
        </div>

        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          <div style={card}>
            <div style={{fontWeight:700,marginBottom:12}}>Financials</div>
            <div style={{marginBottom:10}}>
              <EditableField label="Capital Deployed (₦)" value={idea.capitalDeployed>0?String(idea.capitalDeployed):""} onChange={v=>update("capitalDeployed")(parseFloat(v)||0)} type="number" isAdmin={isAdmin}/>
            </div>
            <div style={{marginBottom:10}}>
              <EditableField label="Monthly Burn (₦)" value={idea.burnRate?String(idea.burnRate):""} onChange={v=>update("burnRate")(parseFloat(v)||null)} type="number" isAdmin={isAdmin}/>
            </div>
            <div style={{marginBottom:10}}>
              <EditableField label="Revenue MTD (₦000)" value={idea.revenueMTD?String(idea.revenueMTD):""} onChange={v=>update("revenueMTD")(parseFloat(v)||null)} type="number" isAdmin={isAdmin}/>
            </div>
            {idea.burnRate>0&&idea.capitalDeployed>0&&(
              <div style={{padding:"8px 10px",background:"var(--accentBg)",borderRadius:7,fontSize:12,color:"var(--accent)"}}>
                Runway: ~{Math.round(idea.capitalDeployed/idea.burnRate)} months at current burn
              </div>
            )}
          </div>

          <div style={card}>
            <div style={{fontWeight:700,marginBottom:12}}>Status</div>
            <div style={{marginBottom:12}}>
              <EditableField label="RAG Status" value={idea.rag} onChange={update("rag")} options={["Green","Amber","Red"]} isAdmin={isAdmin}/>
            </div>
            <div style={{marginBottom:12}}>
              <EditableField label="Phase" value={idea.phase} onChange={update("phase")} options={["IC","In-development","Live","Sunsetted","Reserved","Awaiting Review"]} isAdmin={isAdmin}/>
            </div>
            <div>
              <span style={lbl}>Internal Rating</span>
              {isAdmin?(
                <div style={{display:"flex",gap:8,alignItems:"center",marginTop:4}}>
                  {[1,2,3,4,5].map(i=>(
                    <div key={i} onClick={()=>update("rating")(i)}
                      style={{width:28,height:28,borderRadius:"50%",background:i<=(idea.rating||0)?"var(--gold)":"var(--inputBg)",border:`1px solid ${i<=(idea.rating||0)?"var(--gold)":"var(--cardBorder)"}`,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,color:i<=(idea.rating||0)?"#fff":"var(--textMuted)",fontWeight:600}}>
                      {i}
                    </div>
                  ))}
                </div>
              ):<RatingDots rating={idea.rating}/>}
            </div>
          </div>

          {isAdmin&&(
            <div style={card}>
              <div style={{fontWeight:700,marginBottom:12}}>Stage Gate</div>
              {(idea.stage==="Idea"?["IC presentation completed","Problem validation evidence","Sponsor identified","Assessment score ≥57"]:
                idea.stage==="Pretotype"?["Pretotype built and tested","User feedback (≥10)","Technical feasibility confirmed","Resource plan approved"]:
                ["Pilot metrics achieved","Revenue evidence","Team capacity confirmed","Board sign-off"]).map((item,i)=>(
                <div key={i} style={{display:"flex",gap:8,alignItems:"center",padding:"5px 0",fontSize:12,color:"var(--textMuted)"}}>
                  <div style={{width:14,height:14,borderRadius:3,border:"1px solid var(--cardBorder)",background:i<(idea.stage==="Idea"?2:1)?"var(--tealBg)":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                    {i<(idea.stage==="Idea"?2:1)&&<span style={{fontSize:9,color:"var(--teal)"}}>✓</span>}
                  </div>
                  {item}
                </div>
              ))}
              <a href={TRIASSESS_URL} target="_blank" rel="noreferrer"
                style={{display:"block",marginTop:12,padding:"8px 12px",background:"var(--accentBg)",borderRadius:7,fontSize:12,color:"var(--accent)",fontWeight:600,textAlign:"center"}}>
                Assess in TriumAssess ↗
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── INTAKE ────────────────────────────────────────────────────────────────────
function Intake({ onAdd }) {
  const [mode, setMode] = useState("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [extracted, setExtracted] = useState(null);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const fileRef = useRef();

  const PROMPT = (content) => `Extract structured information from this business idea. Reply ONLY with JSON:
{"name":"<short codename>","fullName":"<full idea name>","problem":"<core problem>","solution":"<proposed solution>","sector":"<industry sector>","targetCustomer":"<target customers>","goToMarket":"<go-to-market>","monetization":"<revenue model>","similarSolutions":"<competitors>","description":"<1-2 sentence problem statement>"}
Content:\n${content.slice(0,4000)}`;

  const doExtract = async (content) => {
    setExtracting(true); setErr(""); setExtracted(null); setSaved(false);
    try {
      const result = parseJSON(await callClaude(PROMPT(content)));
      setExtracted(result);
    } catch(e) { setErr("Extraction failed: "+e.message); }
    setExtracting(false);
  };

  const setEF = k => e => setExtracted(ex=>({...ex,[k]:e.target.value}));

  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Idea Intake</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>Submit an external idea via text or document upload — AI extracts and structures it, added to repository as External Idea</div>

      {saved&&<div style={{...card,marginBottom:18,background:"var(--tealBg)",border:"1px solid var(--teal)40"}}>
        <div style={{fontWeight:700,color:"var(--teal)",marginBottom:4}}>✓ Idea added to repository</div>
        <div style={{fontSize:13,color:"var(--textMuted)"}}>Added and marked as External. Send it to TriumAssess for full assessment.</div>
      </div>}

      <div style={{display:"inline-flex",gap:4,background:"var(--inputBg)",borderRadius:9,padding:4,marginBottom:20,border:"1px solid var(--cardBorder)"}}>
        {[["text","✏ Enter text"],["file","📎 Upload file"]].map(([id,lbl])=>(
          <button key={id} onClick={()=>{setMode(id);setExtracted(null);setErr("");setSaved(false);}}
            style={{...btn(mode===id),padding:"7px 20px",borderRadius:7,fontSize:13,border:"none"}}>
            {lbl}
          </button>
        ))}
      </div>

      {mode==="text"&&<div style={{...card,marginBottom:16}}>
        <span style={lbl}>Paste idea content — pitch text, problem statement, any document</span>
        <textarea value={text} onChange={e=>setText(e.target.value)}
          style={{...IS,minHeight:180,lineHeight:1.7,marginBottom:12}}
          placeholder="Paste the full content here — problem, solution, target market, revenue model, competition analysis. The more detail, the better the extraction."/>
        <button onClick={()=>doExtract(text)} disabled={extracting||!text.trim()} style={{...btn(true)}}>
          {extracting?"Extracting…":"Extract & structure →"}
        </button>
      </div>}

      {mode==="file"&&<div style={{...card,marginBottom:16,borderStyle:"dashed",textAlign:"center",padding:"36px 20px",cursor:"pointer"}}
        onClick={()=>fileRef.current?.click()}>
        <div style={{fontSize:14,fontWeight:700,marginBottom:6}}>{file?file.name:"Click to upload a document"}</div>
        <div style={{fontSize:12,color:"var(--textMuted)",marginBottom:14}}>PDF, Word (.docx), PowerPoint, or plain text</div>
        {file&&<button onClick={async e=>{e.stopPropagation();const t=await file.text();doExtract(t);}} disabled={extracting}
          style={{...btn(true)}}>{extracting?"Extracting…":"Extract & structure →"}</button>}
        <input ref={fileRef} type="file" accept=".txt,.pdf,.docx,.pptx" style={{display:"none"}} onChange={e=>{setFile(e.target.files?.[0]);setErr("");}}/>
      </div>}

      {err&&<div style={{fontSize:13,color:"var(--red)",padding:"10px 12px",background:"var(--redBg)",borderRadius:8,marginBottom:14}}>{err}</div>}

      {extracted&&<div style={card}>
        <div style={{fontWeight:700,marginBottom:4}}>Review extracted fields</div>
        <div style={{fontSize:12,color:"var(--textMuted)",marginBottom:16}}>AI has structured the idea. Edit any field before adding to repository.</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:14}}>
          {[["name","Short name / codename"],["fullName","Full idea name"],["sector","Sector"],["targetCustomer","Target customers"]].map(([k,l])=>(
            <div key={k}><label style={lbl}>{l}</label><input style={{...IS,resize:"none"}} value={extracted[k]||""} onChange={setEF(k)}/></div>
          ))}
        </div>
        {[["problem","Problem statement"],["solution","Proposed solution"],["monetization","Revenue / monetization model"],["similarSolutions","Similar / existing solutions"],["goToMarket","Go-to-market strategy"]].map(([k,l])=>(
          <div key={k} style={{marginBottom:10}}><label style={lbl}>{l}</label><textarea style={{...IS,minHeight:60}} value={extracted[k]||""} onChange={setEF(k)}/></div>
        ))}
        <div style={{display:"flex",gap:10,marginTop:12}}>
          <button onClick={()=>{
            onAdd({id:"ext_"+Date.now(),name:extracted.name||"Unnamed",fullName:extracted.fullName||extracted.name,origination:"External",inceptionYear:new Date().getFullYear(),lead:"—",stage:"Idea",phase:"Awaiting Review",rating:null,capitalDeployed:0,sector:extracted.sector||"",description:extracted.problem||"",targetCustomer:extracted.targetCustomer||"",expectedRevenue:extracted.monetization||"",milestones:"Extracted from external document",nextStep:"Review and assess in TriumAssess",source:"external",rag:"Amber",burnRate:null,runway:null,revenueMTD:null});
            setSaved(true);setExtracted(null);setText("");setFile(null);
          }} style={{...btn(true),fontSize:14}}>Add to repository →</button>
          <a href={TRIASSESS_URL} target="_blank" rel="noreferrer" style={{...btn(false),fontSize:13,display:"inline-flex",alignItems:"center"}}>Assess in TriumAssess ↗</a>
        </div>
      </div>}
    </div>
  );
}

// ── FINANCIAL SUMMARY ─────────────────────────────────────────────────────────
function FinancialSummary({ portfolio, isAdmin, onUpdate }) {
  const totalDep = portfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);
  const totalRev = portfolio.reduce((s,p)=>s+(p.revenueMTD||0),0);
  const withBurn = portfolio.filter(p=>p.burnRate>0&&p.capitalDeployed>0);
  const avgRunway = withBurn.length>0 ? Math.round(withBurn.reduce((s,p)=>s+p.capitalDeployed/p.burnRate,0)/withBurn.length) : null;

  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Financial Summary</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>Capital deployment, burn rates, and revenue tracking across the portfolio</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:12,marginBottom:20}}>
        <StatCard label="Total Capital Deployed" value={fmt(totalDep)} color="var(--accent)"/>
        <StatCard label="Revenue MTD" value={totalRev>0?fmt(totalRev*1000):"—"} color="var(--teal)"/>
        <StatCard label="Avg Runway (active)" value={avgRunway?`${avgRunway}mo`:"—"} color="var(--gold)"/>
      </div>
      <div style={{...card,padding:0,overflow:"hidden"}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
          <thead>
            <tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
              {["Initiative","Stage","Capital Deployed","Monthly Burn","Runway","Revenue MTD","RAG"].map(h=>(
                <th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase",whiteSpace:"nowrap"}}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {portfolio.filter(p=>p.stage!=="Sunsetted").map(p=>{
              const runway = p.burnRate>0&&p.capitalDeployed>0?Math.round(p.capitalDeployed/p.burnRate):null;
              return (
                <tr key={p.id} style={{borderBottom:"1px solid var(--cardBorder)"}}>
                  <td style={{padding:"11px 14px",fontWeight:700}}>{p.name}</td>
                  <td style={{padding:"11px 14px"}}><StageBadge stage={p.stage} dark={false}/></td>
                  <td style={{padding:"11px 14px",color:p.capitalDeployed>0?"var(--accent)":"var(--textDim)",fontWeight:p.capitalDeployed>0?700:400}}>{p.capitalDeployed>0?fmt(p.capitalDeployed):"—"}</td>
                  <td style={{padding:"11px 14px",color:"var(--textMuted)"}}>{p.burnRate>0?fmt(p.burnRate):"N/A"}</td>
                  <td style={{padding:"11px 14px",color:runway!==null&&runway<3?"var(--red)":runway!==null&&runway<6?"var(--gold)":"var(--textMuted)"}}>
                    {runway!==null?`${runway}mo`:"N/A"}
                  </td>
                  <td style={{padding:"11px 14px",color:"var(--textMuted)"}}>{p.revenueMTD>0?`₦${p.revenueMTD}k`:"N/A"}</td>
                  <td style={{padding:"11px 14px"}}><RagBadge rag={p.rag} dark={false}/></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{borderTop:"2px solid var(--cardBorder)",background:"var(--inputBg)"}}>
              <td colSpan={2} style={{padding:"11px 14px",fontWeight:700}}>Totals</td>
              <td style={{padding:"11px 14px",fontWeight:700,color:"var(--accent)"}}>{fmt(totalDep)}</td>
              <td colSpan={4} style={{padding:"11px 14px",color:"var(--textMuted)",fontSize:12}}>Revenue MTD: {totalRev>0?`₦${totalRev}k`:"—"}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ── RISK RADAR ────────────────────────────────────────────────────────────────
function RiskRadar({ portfolio, decisions, actions, dark }) {
  const flags = [];
  portfolio.forEach(p => {
    if (p.rag==="Red") flags.push({ name:p.name, type:"Red RAG", severity:"critical", detail:"Marked Red — requires immediate attention" });
    if (p.daysInStage>180) flags.push({ name:p.name, type:"Stalled", severity:"high", detail:`${p.daysInStage} days in ${STAGE_META[p.stage]?.short||p.stage} with no stage change` });
    if (p.capitalDeployed>0&&p.burnRate>0&&(p.capitalDeployed/p.burnRate)<3) flags.push({ name:p.name, type:"Low runway", severity:"critical", detail:`Only ~${Math.round(p.capitalDeployed/p.burnRate)} months of runway remaining` });
    if (p.stage!=="Sunsetted"&&!p.lead||p.lead==="—") flags.push({ name:p.name, type:"No lead", severity:"medium", detail:"No lead assigned — accountability gap" });
    if (p.rating===1) flags.push({ name:p.name, type:"Low rating", severity:"medium", detail:"Internal rating of 1/5 — consider review or sunset" });
  });
  actions.forEach(a => {
    if (isOverdue(a.dueDate)&&a.status!=="Closed") flags.push({ name:a.venture, type:"Overdue action", severity:"high", detail:`"${a.action.slice(0,60)}…" — was due ${new Date(a.dueDate).toLocaleDateString("en-GB",{day:"2-digit",month:"short"})}` });
  });
  decisions.forEach(d => {
    if (isOverdue(d.deadline)&&d.status==="Pending") flags.push({ name:d.venture, type:"Overdue decision", severity:"critical", detail:`"${d.decision}" — was due ${new Date(d.deadline).toLocaleDateString("en-GB",{day:"2-digit",month:"short"})}` });
  });

  const severity = { critical:"var(--red)", high:"var(--gold)", medium:"var(--accent)" };
  const severityBg = { critical:"var(--redBg)", high:"var(--goldBg)", medium:"var(--accentBg)" };
  const sorted = [...flags].sort((a,b)=>["critical","high","medium"].indexOf(a.severity)-["critical","high","medium"].indexOf(b.severity));

  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Risk Radar</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>All portfolio risk flags in one place — updated in real time</div>
      {sorted.length===0&&<div style={{textAlign:"center",padding:"40px 0",color:"var(--textMuted)"}}>
        <div style={{fontSize:18,marginBottom:8}}>✓ No risk flags detected</div>
        <div style={{fontSize:13}}>Your portfolio looks healthy across all monitored dimensions.</div>
      </div>}
      <div style={{display:"grid",gap:10}}>
        {sorted.map((f,i)=>(
          <div key={i} style={{...cardSm,borderLeft:`3px solid ${severity[f.severity]}`,display:"flex",alignItems:"flex-start",gap:12}}>
            <div style={{background:severityBg[f.severity],color:severity[f.severity],fontSize:10,fontWeight:700,padding:"3px 8px",borderRadius:20,flexShrink:0,marginTop:1,textTransform:"uppercase",letterSpacing:"0.3px"}}>{f.severity}</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:3,flexWrap:"wrap"}}>
                <span style={{fontWeight:700,fontSize:13}}>{f.name}</span>
                <span style={{fontSize:11,color:"var(--textMuted)",background:"var(--inputBg)",padding:"1px 7px",borderRadius:20}}>{f.type}</span>
              </div>
              <div style={{fontSize:12,color:"var(--textMuted)",lineHeight:1.5}}>{f.detail}</div>
            </div>
          </div>
        ))}
      </div>
      {sorted.length>0&&(
        <div style={{...card,marginTop:20,background:"var(--inputBg)"}}>
          <div style={{fontWeight:700,marginBottom:8}}>Risk summary</div>
          <div style={{display:"flex",gap:16,flexWrap:"wrap"}}>
            {["critical","high","medium"].map(s=>{
              const count=sorted.filter(f=>f.severity===s).length;
              return <div key={s} style={{display:"flex",alignItems:"center",gap:6,fontSize:13}}>
                <div style={{width:8,height:8,borderRadius:"50%",background:severity[s]}}/>
                {count} {s}
              </div>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── MONTHLY REPORT ────────────────────────────────────────────────────────────
function MonthlyReport({ portfolio, decisions, actions }) {
  const [report, setReport] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const generateReport = async () => {
    setLoading(true); setErr("");
    try {
      const active = portfolio.filter(p=>p.stage!=="Sunsetted");
      const totalDep = portfolio.reduce((s,p)=>s+(p.capitalDeployed||0),0);
      const summary = portfolio.map(p=>`${p.name} | ${p.stage} | ${p.rag} | Lead: ${p.lead||"—"} | Deployed: ${fmt(p.capitalDeployed)} | ${p.milestones?.slice(0,80)||""}`).join("\n");
      const decisionsText = decisions.map(d=>`${d.venture}: ${d.decision} (${d.status})`).join("; ");
      const actionsText = actions.filter(a=>a.status!=="Closed").map(a=>`${a.venture}: ${a.action.slice(0,60)}`).join("; ");

      const text = await callClaude(`You are writing the monthly portfolio review for Trium Limited, a Nigerian venture builder.
Write a professional, structured Monthly Portfolio Report (MPR) narrative for ${new Date().toLocaleDateString("en-GB",{month:"long",year:"numeric"})}.

Data:
- Active initiatives: ${active.length}
- Total capital deployed: ${fmt(totalDep)}
- Portfolio: ${summary}
- Pending decisions: ${decisionsText}
- Open actions: ${actionsText}

Structure the report with these sections:
1. Portfolio Health Summary (2-3 sentences)
2. Stage Movements & Progress (what moved, what's progressing)
3. Capital Deployment Status (where money is going)
4. Key Decisions Required (from leadership)
5. Risks & Items Requiring Attention
6. Recommended Actions for Next Month

Write in formal professional English appropriate for Nigerian corporate investors. Be specific about initiative names. 3-4 sentences per section.`, 2048);

      setReport(text);
    } catch(e) { setErr("Could not generate report: "+e.message); }
    setLoading(false);
  };

  const downloadReport = () => {
    const blob = new Blob([report], {type:"text/plain"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href=url; a.download=`Trium_MPR_${new Date().toISOString().slice(0,7)}.txt`;
    document.body.appendChild(a); a.click();
    setTimeout(()=>{URL.revokeObjectURL(url);document.body.removeChild(a);},1000);
  };

  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Monthly Portfolio Report</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>AI-generated MPR narrative based on your current portfolio data</div>
      <div style={{display:"flex",gap:10,marginBottom:20}}>
        <button onClick={generateReport} disabled={loading} style={{...btn(true),fontSize:14}}>
          {loading?"Generating report…":report?"↻ Regenerate report":"Generate MPR →"}
        </button>
        {report&&<button onClick={downloadReport} style={{...btn(false),fontSize:13}}>Download .txt</button>}
      </div>
      {err&&<div style={{fontSize:13,color:"var(--red)",padding:"10px 12px",background:"var(--redBg)",borderRadius:8,marginBottom:14}}>{err}</div>}
      {report&&(
        <div style={{...card,lineHeight:1.8}}>
          {report.split("\n").map((line,i)=>(
            <p key={i} style={{marginBottom:line.trim()?8:4,fontSize:13,color:line.match(/^\d\./)||line.match(/^#+/)?"var(--text)":"var(--textMuted)",fontWeight:line.match(/^\d\./)||line.match(/^#+/)?700:400}}>
              {line}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

// ── AI ASK ────────────────────────────────────────────────────────────────────
function AiAsk({ portfolio, decisions, actions }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const inputRef = useRef();

  const SUGGESTIONS = [
    "Which ideas have been in Pretotype the longest?",
    "What is our total capital exposure and how is it distributed?",
    "Which initiatives have no lead assigned?",
    "Summarise all Red RAG initiatives and why they might be underperforming",
    "Which decisions are most overdue?",
    "What is our sector concentration — are we too heavily weighted anywhere?",
    "Which ideas from the pipeline are closest to venture stage?",
  ];

  const ask = async (q) => {
    if (!q.trim()) return;
    setLoading(true); setAnswer("");
    const context = portfolio.map(p=>`${p.name}|${p.stage}|${p.rag}|Lead:${p.lead||"—"}|Sector:${p.sector}|Rating:${p.rating||"—"}|Deployed:${fmt(p.capitalDeployed)}|Burn:${p.burnRate?fmt(p.burnRate):"N/A"}|Days:${p.daysInStage||"—"}|Milestones:${(p.milestones||"").slice(0,80)}`).join("\n");
    const decCtx = decisions.map(d=>`${d.venture}:${d.decision}(${d.status},due:${d.deadline})`).join("; ");
    const actCtx = actions.filter(a=>a.status!=="Closed").slice(0,5).map(a=>`${a.venture}:${a.action.slice(0,60)}(${a.priority})`).join("; ");
    try {
      const resp = await callClaude(`You are a venture portfolio analyst for Trium Limited, a Nigerian venture builder. Answer the following question using ONLY the portfolio data provided. Be specific, factual, and concise. Reference initiative names directly.

Portfolio data:
${context}

Pending decisions: ${decCtx}
Open actions: ${actCtx}

Question: ${q}

Answer in 3-6 sentences. Be direct and specific. If the data doesn't support a definitive answer, say so.`);
      setHistory(h=>[{q,a:resp,time:new Date().toLocaleTimeString()},...h.slice(0,9)]);
      setAnswer(resp);
    } catch(e) { setAnswer("Error: "+e.message); }
    setLoading(false);
  };

  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>AI Portfolio Assistant</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>Ask any question about your portfolio — AI answers using your actual data</div>

      <div style={{...card,marginBottom:16}}>
        <div style={{display:"flex",gap:10,marginBottom:12}}>
          <input ref={inputRef} style={{...IS,resize:"none",flex:1}} value={question} onChange={e=>setQuestion(e.target.value)}
            onKeyDown={e=>e.key==="Enter"&&!loading&&ask(question)}
            placeholder="Ask anything about your portfolio…"/>
          <button onClick={()=>ask(question)} disabled={loading||!question.trim()} style={{...btn(true),whiteSpace:"nowrap"}}>
            {loading?"Thinking…":"Ask →"}
          </button>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          {SUGGESTIONS.slice(0,4).map((s,i)=>(
            <button key={i} onClick={()=>{setQuestion(s);ask(s);}}
              style={{fontSize:11,padding:"4px 10px",background:"var(--inputBg)",border:"1px solid var(--cardBorder)",borderRadius:20,cursor:"pointer",color:"var(--textMuted)"}}>
              {s.slice(0,40)}{s.length>40?"…":""}
            </button>
          ))}
        </div>
      </div>

      {answer&&(
        <div style={{...card,marginBottom:16,borderLeft:"3px solid var(--accent)"}}>
          <div style={{fontSize:11,fontWeight:700,color:"var(--textMuted)",marginBottom:8,textTransform:"uppercase",letterSpacing:"0.4px"}}>Answer</div>
          <div style={{fontSize:13,lineHeight:1.7}}>{answer}</div>
        </div>
      )}

      {history.length>0&&(
        <div style={card}>
          <div style={{fontWeight:700,marginBottom:14}}>Recent questions</div>
          {history.slice(0,5).map((h,i)=>(
            <div key={i} style={{marginBottom:14,paddingBottom:14,borderBottom:i<history.length-1?"1px solid var(--cardBorder)":"none"}}>
              <div style={{fontSize:12,color:"var(--accent)",fontWeight:600,marginBottom:4,cursor:"pointer"}} onClick={()=>{setQuestion(h.q);setAnswer(h.a);}}>Q: {h.q}</div>
              <div style={{fontSize:12,color:"var(--textMuted)",lineHeight:1.6}}>{h.a.slice(0,200)}{h.a.length>200?"…":""}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── DECISIONS ─────────────────────────────────────────────────────────────────
function Decisions({ decisions, actions, isAdmin, onUpdateDecision, onUpdateAction }) {
  const urgColor = (d) => { const dd=daysDue(d); return dd!==null&&dd<=0?"var(--red)":dd!==null&&dd<=7?"var(--gold)":"var(--textMuted)"; };
  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Decisions & Actions</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:22}}>Leadership decisions required and portfolio action items</div>

      <div style={{fontWeight:700,marginBottom:12}}>Decisions Required from Leadership / IC</div>
      <div style={{...card,padding:0,marginBottom:24,overflow:"hidden"}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
          <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
            {["Venture","Decision","Deadline","Owner","Status",""].map(h=><th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase"}}>{h}</th>)}
          </tr></thead>
          <tbody>{decisions.map(d=>{
            const dd=daysDue(d.deadline);
            return <tr key={d.id} style={{borderBottom:"1px solid var(--cardBorder)"}}>
              <td style={{padding:"11px 14px",fontWeight:700}}>{d.venture}</td>
              <td style={{padding:"11px 14px",color:"var(--textMuted)",maxWidth:200}}>{d.decision}</td>
              <td style={{padding:"11px 14px",color:urgColor(d.deadline),whiteSpace:"nowrap",fontWeight:dd!==null&&dd<=0?700:400}}>
                {d.deadline?new Date(d.deadline).toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"—"}
                {dd!==null&&dd<=0&&<span style={{fontSize:10,marginLeft:4}}>OVERDUE</span>}
              </td>
              <td style={{padding:"11px 14px",color:"var(--textMuted)"}}>{d.owner}</td>
              <td style={{padding:"11px 14px"}}>
                <span style={{fontSize:11,fontWeight:600,padding:"2px 9px",borderRadius:20,background:d.status==="Approved"?"var(--tealBg)":d.status==="Declined"?"var(--redBg)":"var(--goldBg)",color:d.status==="Approved"?"var(--teal)":d.status==="Declined"?"var(--red)":"var(--gold)"}}>{d.status}</span>
              </td>
              <td style={{padding:"11px 14px"}}>
                {isAdmin&&d.status==="Pending"&&<div style={{display:"flex",gap:6}}>
                  <button onClick={()=>onUpdateDecision(d.id,"Approved")} style={{...btn(true),padding:"4px 10px",fontSize:11}}>Approve</button>
                  <button onClick={()=>onUpdateDecision(d.id,"Declined")} style={{...btn(false,true),padding:"4px 10px",fontSize:11}}>Decline</button>
                </div>}
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>

      <div style={{fontWeight:700,marginBottom:12}}>Action Items & Follow-ups</div>
      <div style={{...card,padding:0,overflow:"hidden"}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
          <thead><tr style={{borderBottom:"1px solid var(--cardBorder)"}}>
            {["Action Item","Venture","Owner","Due","Priority","Status",""].map(h=><th key={h} style={{padding:"10px 14px",textAlign:"left",fontSize:11,fontWeight:700,color:"var(--textMuted)",letterSpacing:"0.4px",textTransform:"uppercase"}}>{h}</th>)}
          </tr></thead>
          <tbody>{actions.map(a=>{
            const dd=daysDue(a.dueDate);
            return <tr key={a.id} style={{borderBottom:"1px solid var(--cardBorder)"}}>
              <td style={{padding:"11px 14px",color:"var(--textMuted)",maxWidth:260,lineHeight:1.4}}>{a.action}</td>
              <td style={{padding:"11px 14px",fontWeight:700}}>{a.venture}</td>
              <td style={{padding:"11px 14px",color:"var(--textMuted)"}}>{a.owner}</td>
              <td style={{padding:"11px 14px",color:urgColor(a.dueDate),whiteSpace:"nowrap",fontWeight:dd!==null&&dd<=0?700:400}}>
                {a.dueDate?new Date(a.dueDate).toLocaleDateString("en-GB",{day:"2-digit",month:"short"}):"—"}
                {dd!==null&&dd<=0&&<span style={{fontSize:10,marginLeft:4}}>OVERDUE</span>}
              </td>
              <td style={{padding:"11px 14px"}}>
                <span style={{fontSize:11,fontWeight:600,padding:"2px 9px",borderRadius:20,background:a.priority==="High"?"var(--redBg)":a.priority==="Medium"?"var(--goldBg)":"var(--tealBg)",color:a.priority==="High"?"var(--red)":a.priority==="Medium"?"var(--gold)":"var(--teal)"}}>{a.priority}</span>
              </td>
              <td style={{padding:"11px 14px"}}>
                <span style={{fontSize:11,fontWeight:600,padding:"2px 9px",borderRadius:20,background:a.status==="On Track"?"var(--tealBg)":a.status==="Closed"?"var(--inputBg)":"var(--goldBg)",color:a.status==="On Track"?"var(--teal)":a.status==="Closed"?"var(--textMuted)":"var(--gold)"}}>{a.status}</span>
              </td>
              <td style={{padding:"11px 14px"}}>
                {isAdmin&&a.status!=="Closed"&&<button onClick={()=>onUpdateAction(a.id,"Closed")} style={{...btn(false),padding:"4px 10px",fontSize:11,opacity:0.7}}>Close</button>}
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

// ── SERVICES ──────────────────────────────────────────────────────────────────
function ServicesView({ services, dark, isAdmin }) {
  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Services Portfolio</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:20}}>Client engagements and co-build partnerships — tracked separately from the venture portfolio</div>
      <div style={{display:"grid",gap:16}}>
        {services.map(s=>(
          <div key={s.id} style={card}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16,flexWrap:"wrap",gap:12}}>
              <div>
                <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:6,flexWrap:"wrap"}}>
                  <StageBadge stage={s.stage||"Idea"} dark={dark}/>
                  <RagBadge rag={s.rag} dark={dark}/>
                </div>
                <div style={{fontSize:18,fontWeight:700}}>{s.name}</div>
              </div>
              <div style={{textAlign:"right"}}>
                <span style={lbl}>Deal Value</span>
                <div style={{fontSize:16,fontWeight:700,color:"var(--accent)"}}>{s.dealValue||"—"}</div>
              </div>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:14,marginBottom:14}}>
              {[["Client",s.client],["Engagement type",s.engagementType],["Fee structure",s.feeStructure],["Trium lead",s.triumLead],["Client contact",s.clientContact||"—"],["Origination",s.origination]].map(([l,v])=>(
                <div key={l}><span style={lbl}>{l}</span><div style={{fontSize:13}}>{v||"—"}</div></div>
              ))}
            </div>
            <div style={{borderTop:"1px solid var(--cardBorder)",paddingTop:14,marginBottom:10}}>
              <span style={lbl}>Monthly update</span>
              <div style={{fontSize:13,color:"var(--textMuted)",lineHeight:1.6}}>{s.monthlyUpdate||"—"}</div>
            </div>
            <span style={lbl}>Next step</span>
            <div style={{fontSize:13,color:"var(--accent)"}}>{s.nextStep||"—"}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── IDEA BANK ─────────────────────────────────────────────────────────────────
function IdeaBank({ bank, isAdmin, onRevive }) {
  const [search, setSearch] = useState("");
  const filtered = bank.filter(b=>!search||b.name.toLowerCase().includes(search.toLowerCase())||b.sector.toLowerCase().includes(search.toLowerCase())||b.description.toLowerCase().includes(search.toLowerCase()));
  return (
    <div>
      <div style={{fontSize:24,fontWeight:700,marginBottom:4,fontFamily:"'DM Serif Display',serif"}}>Idea Bank</div>
      <div style={{fontSize:13,color:"var(--textMuted)",marginBottom:6}}>{bank.length} reserved ideas — parked, not discarded</div>
      <div style={{...cardSm,marginBottom:18,background:"var(--purpleBg)",border:"1px solid var(--purple)30"}}>
        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
          <div style={{width:7,height:7,borderRadius:"50%",background:"var(--purple)"}}/>
          <div style={{fontSize:12,fontWeight:700,color:"var(--purple)"}}>AI Revival Scanner — Phase 2</div>
          <span style={{fontSize:10,background:"var(--purple)",color:"#fff",padding:"1px 7px",borderRadius:20,fontWeight:600}}>Coming soon</span>
        </div>
        <div style={{fontSize:12,color:"var(--textMuted)",lineHeight:1.6}}>Will scan the Bank against portfolio gaps and flag ideas worth revisiting. E.g. <em style={{color:"var(--text)"}}"UniScore could fill the credit infrastructure gap — no active venture addresses this."</em></div>
      </div>
      <input style={{...IS,width:300,resize:"none",marginBottom:18}} placeholder="Search reserved ideas…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:12}}>
        {filtered.map(b=>(
          <div key={b.id} style={{...card,borderLeft:"3px solid var(--cardBorder)"}}>
            <div style={{fontWeight:700,marginBottom:3}}>{b.name}</div>
            <div style={{fontSize:11,color:"var(--textMuted)",marginBottom:8}}>{b.sector}</div>
            <div style={{fontSize:12,color:"var(--textMuted)",lineHeight:1.5,marginBottom:12}}>{b.description}</div>
            {isAdmin&&<button onClick={()=>onRevive(b)} style={{...btn(false),fontSize:11,padding:"4px 12px",color:"var(--accent)",border:"1px solid var(--accent)40"}}>Revive idea →</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────────────────────
const NAV = [
  { id:"dashboard",  label:"Dashboard",        icon:"◈" },
  { id:"repository", label:"Repository",       icon:"⊞" },
  { id:"intake",     label:"Idea Intake",      icon:"⊕" },
  { id:"financials", label:"Financials",       icon:"₦" },
  { id:"risk",       label:"Risk Radar",       icon:"◉" },
  { id:"report",     label:"Monthly Report",   icon:"◧" },
  { id:"ask",        label:"AI Ask",           icon:"?" },
  { id:"decisions",  label:"Decisions",        icon:"⚑" },
  { id:"services",   label:"Services",         icon:"◇" },
  { id:"bank",       label:"Idea Bank",        icon:"⊟" },
];

export default function App() {
  const { theme, toggle, dark } = useTheme();
  const [view,        setView]        = useState("dashboard");
  const [portfolio,   setPortfolio]   = useState(() => LS.get("vanta_portfolio")||INIT_PORTFOLIO);
  const [bank,        setBank]        = useState(() => LS.get("vanta_bank")||INIT_BANK);
  const [services,    setServices]    = useState(() => LS.get("vanta_services")||INIT_SERVICES);
  const [decisions,   setDecisions]   = useState(() => LS.get("vanta_decisions")||INIT_DECISIONS);
  const [actions,     setActions]     = useState(() => LS.get("vanta_actions")||INIT_ACTIONS);
  const [auditLog,    setAuditLog]    = useState(() => LS.get("vanta_audit")||[]);
  const [selectedIdea,setSelectedIdea]= useState(null);
  const [isAdmin,     setIsAdmin]     = useState(false);
  const [showPin,     setShowPin]     = useState(false);
  const [pin,         setPin]         = useState("");
  const [pinErr,      setPinErr]      = useState("");
  const [showImport,  setShowImport]  = useState(false);

  // Persist to localStorage
  useEffect(()=>{ LS.set("vanta_portfolio",portfolio); },[portfolio]);
  useEffect(()=>{ LS.set("vanta_bank",bank); },[bank]);
  useEffect(()=>{ LS.set("vanta_services",services); },[services]);
  useEffect(()=>{ LS.set("vanta_decisions",decisions); },[decisions]);
  useEffect(()=>{ LS.set("vanta_actions",actions); },[actions]);
  useEffect(()=>{ LS.set("vanta_audit",auditLog.slice(-200)); },[auditLog]);

  const verifyPin = () => {
    if (pin===ADMIN_PIN) { setIsAdmin(true); setShowPin(false); setPin(""); setPinErr(""); }
    else { setPinErr("Incorrect PIN."); setPin(""); }
  };

  const handleUpdateIdea = useCallback((id, changes, field, oldVal, newVal) => {
    setPortfolio(prev => prev.map(p => p.id===id ? {...p,...changes} : p));
    setSelectedIdea(prev => prev&&prev.id===id ? {...prev,...changes} : prev);
    if (field) {
      const entry = { ...newAuditEntry(field, oldVal, newVal), ideaId: id };
      setAuditLog(prev => [...prev, entry]);
    }
  }, []);

  const handleAddIdea = useCallback((idea) => {
    setPortfolio(prev => [idea,...prev]);
    setView("repository"); setSelectedIdea(null);
  }, []);

  const handleRevive = useCallback((b) => {
    handleAddIdea({ id:"rev_"+b.id, name:b.name, fullName:b.name, origination:"Trium", inceptionYear:new Date().getFullYear(), lead:"—", stage:"Idea", phase:"Awaiting Review", rating:null, capitalDeployed:0, sector:b.sector, description:b.description, milestones:"Revived from Idea Bank", nextStep:"Assess and validate", source:"internal", rag:"Amber", burnRate:null, runway:null, revenueMTD:null });
  }, [handleAddIdea]);

  const handleImport = useCallback(({ portfolio: np, bank: nb, services: ns, decisions: nd, actions: na }) => {
    setPortfolio(np);
    if (nb) setBank(nb);
    if (ns) setServices(ns);
    if (nd) setDecisions(nd);
    if (na) setActions(na);
  }, []);

  const overdue = actions.filter(a=>isOverdue(a.dueDate)&&a.status!=="Closed").length;
  const pending = decisions.filter(d=>d.status==="Pending").length;
  const riskCount = portfolio.filter(p=>p.rag==="Red"||p.daysInStage>180).length + overdue;

  const navItem = (id, icon, label) => {
    const active = view===id&&!selectedIdea;
    return (
      <button key={id} onClick={()=>{setView(id);setSelectedIdea(null);}}
        style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 18px",width:"100%",background:"transparent",border:"none",borderLeft:active?"3px solid var(--accent)":"3px solid transparent",color:active?"var(--accent)":"var(--textMuted)",fontSize:13,fontWeight:active?700:400,cursor:"pointer",textAlign:"left",gap:8}}>
        <div style={{display:"flex",gap:8,alignItems:"center"}}>
          <span style={{fontSize:14,opacity:0.7}}>{icon}</span>
          {label}
        </div>
        {id==="decisions"&&(pending+overdue)>0&&<span style={{background:"var(--redBg)",color:"var(--red)",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{pending+overdue}</span>}
        {id==="risk"&&riskCount>0&&<span style={{background:"var(--redBg)",color:"var(--red)",fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20}}>{riskCount}</span>}
      </button>
    );
  };

  const renderView = () => {
    if (selectedIdea) return <InitiativeProfile idea={selectedIdea} dark={dark} isAdmin={isAdmin} onBack={()=>setSelectedIdea(null)} onUpdate={handleUpdateIdea} auditLog={auditLog}/>;
    switch(view) {
      case "dashboard":  return <Dashboard portfolio={portfolio} dark={dark} decisions={decisions} actions={actions} onSelectIdea={setSelectedIdea} onNav={v=>{setView(v);setSelectedIdea(null);}}/>;
      case "repository": return <Repository portfolio={portfolio} dark={dark} isAdmin={isAdmin} onSelectIdea={setSelectedIdea}/>;
      case "intake":     return <Intake onAdd={handleAddIdea}/>;
      case "financials": return <FinancialSummary portfolio={portfolio} isAdmin={isAdmin} onUpdate={handleUpdateIdea}/>;
      case "risk":       return <RiskRadar portfolio={portfolio} decisions={decisions} actions={actions} dark={dark}/>;
      case "report":     return <MonthlyReport portfolio={portfolio} decisions={decisions} actions={actions}/>;
      case "ask":        return <AiAsk portfolio={portfolio} decisions={decisions} actions={actions}/>;
      case "decisions":  return <Decisions decisions={decisions} actions={actions} isAdmin={isAdmin} onUpdateDecision={(id,status)=>setDecisions(prev=>prev.map(d=>d.id===id?{...d,status}:d))} onUpdateAction={(id,status)=>setActions(prev=>prev.map(a=>a.id===id?{...a,status}:a))}/>;
      case "services":   return <ServicesView services={services} dark={dark} isAdmin={isAdmin}/>;
      case "bank":       return <IdeaBank bank={bank} isAdmin={isAdmin} onRevive={handleRevive}/>;
      default:           return null;
    }
  };

  return (
    <div style={{display:"flex",minHeight:"100vh"}}>
      {showImport&&<ImportModal onClose={()=>setShowImport(false)} currentPortfolio={portfolio} onImport={handleImport}/>}

      {/* Sidebar */}
      <aside style={{width:224,minWidth:224,background:"var(--sidebar)",borderRight:"1px solid var(--cardBorder)",display:"flex",flexDirection:"column",height:"100vh",position:"fixed",top:0,left:0,zIndex:50}}>
        <div style={{padding:"20px 18px 16px"}}>
          <div style={{fontFamily:"'DM Serif Display',serif",fontSize:22,fontWeight:400,letterSpacing:"-0.5px"}}>Vanta</div>
          <div style={{fontSize:10,color:"var(--textMuted)",letterSpacing:"1.5px",textTransform:"uppercase",marginTop:1}}>by Trium · v2</div>
        </div>

        <nav style={{flex:1,overflowY:"auto"}}>
          {NAV.map(n => navItem(n.id, n.icon, n.label))}
        </nav>

        <div style={{padding:"12px 14px",borderTop:"1px solid var(--cardBorder)"}}>
          {/* Import button */}
          {isAdmin&&<button onClick={()=>setShowImport(true)}
            style={{...btn(false),width:"100%",marginBottom:8,fontSize:12,display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"7px"}}>
            ⬆ Import Excel portfolio
          </button>}

          {/* Theme toggle */}
          <button onClick={toggle}
            style={{...btn(false),width:"100%",marginBottom:8,fontSize:12,display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"7px"}}>
            {dark?"☀ Light mode":"◐ Dark mode"}
          </button>

          {/* Admin */}
          {!isAdmin ? <>
            <button onClick={()=>{setShowPin(p=>!p);setPinErr("");setPin("");}}
              style={{...btn(false),width:"100%",fontSize:12,padding:"7px"}}>
              Admin access
            </button>
            {showPin&&<div style={{marginTop:8}}>
              <input type="password" style={{...IS,fontSize:12,resize:"none",marginBottom:6}} value={pin} onChange={e=>setPin(e.target.value)} onKeyDown={e=>e.key==="Enter"&&verifyPin()} placeholder="Admin PIN" autoFocus/>
              <button onClick={verifyPin} style={{...btn(true),width:"100%",fontSize:12}}>Sign in</button>
              {pinErr&&<div style={{fontSize:11,color:"var(--red)",marginTop:4}}>{pinErr}</div>}
            </div>}
          </> : <div style={{display:"flex",gap:6,alignItems:"center"}}>
            <span style={{fontSize:11,fontWeight:700,padding:"2px 9px",borderRadius:20,background:"var(--tealBg)",color:"var(--teal)"}}>Admin</span>
            <button onClick={()=>{setIsAdmin(false);setShowPin(false);}} style={{...btn(false),padding:"4px 8px",fontSize:11,flex:1,opacity:0.6}}>Sign out</button>
          </div>}

          <div style={{marginTop:10,paddingTop:10,borderTop:"1px solid var(--cardBorder)"}}>
            <a href={TRIASSESS_URL} target="_blank" rel="noreferrer" style={{fontSize:11,color:"var(--textMuted)",display:"flex",alignItems:"center",gap:4}}>
              ↗ Open TriumAssess
            </a>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main style={{marginLeft:224,flex:1,padding:"28px 32px",minHeight:"100vh",maxWidth:"calc(100vw - 224px)"}}>
        {renderView()}
      </main>
    </div>
  );
}
