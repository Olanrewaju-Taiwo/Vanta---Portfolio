import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

const client = new ConvexHttpClient("https://bold-crow-754.eu-west-1.convex.cloud");

const assessments = [
  {
    ideaName: "MiniGrid Billing Gateway",
    prelimScore: 77,
    prelimGrade: "A",
    prelimStatus: "passed",
    prelimRationale: "Strong regulatory tailwind from Electricity Act 2023 deregulation. Clear, quantified pain point (20% revenue leakage) for mini-grid operators. IoT + USSD + NIP settlement is technically sound and appropriate for rural Nigerian markets. Market is niche but growing. Hardware component adds complexity but also creates moat. Good synergies with Trium fintech portfolio.",
    prelimCriteria: [
      { key: "strategic_alignment", score: 16, reason: "Strong fit with Trium African infrastructure thesis; Electricity Act 2023 creates regulatory tailwind for mini-grid operators." },
      { key: "customer_problem", score: 17, reason: "Clear, quantified pain point: 20% revenue leakage from offline cash collection. Real, urgent need for mini-grid operators." },
      { key: "solution_fit", score: 12, reason: "IoT smart meter + USSD + NIP settlement is well-suited for rural Nigerian infrastructure. USSD does not require smartphones." },
      { key: "market_opportunity", score: 11, reason: "Growing mini-grid market post-deregulation but still niche. Addressable operators are limited but expanding." },
      { key: "differentiation", score: 7, reason: "Hardware + software integration and NIP payment rail specificity create barrier. Few Nigeria-localized competitors." },
      { key: "sustainable_advantage", score: 7, reason: "Recurring SaaS revenue model. Trium payment/fintech portfolio synergies. Switching costs once hardware installed." },
      { key: "feasibility", score: 7, reason: "Hardware component adds capex and field deployment complexity. USSD integration is proven. Scalable across mini-grid operators." },
    ],
  },
  {
    ideaName: "TaxPro Bridge API",
    prelimScore: 85,
    prelimGrade: "A",
    prelimStatus: "passed",
    prelimRationale: "Exceptional regulatory-driven demand from FIRS National E-Invoicing Mandate. Mandatory compliance creates non-optional adoption for every Nigerian corporate entity. Middleware API pattern is architecturally sound. Software-only solution means low capex and high scalability. First-mover advantage in FIRS TaxPro Max integration with deep regulatory domain knowledge as moat. Can expand to other African countries with similar mandates.",
    prelimCriteria: [
      { key: "strategic_alignment", score: 18, reason: "Mandatory regulatory compliance creates captive demand. RegTech is a growing vertical perfectly aligned with Trium Nigerian market focus." },
      { key: "customer_problem", score: 18, reason: "Non-optional need: every corporate entity must comply with FIRS e-invoicing. Mid-market companies lack in-house integration capability." },
      { key: "solution_fit", score: 13, reason: "Middleware API bridging existing ERPs to FIRS is the right architecture. Well-defined technical scope." },
      { key: "market_opportunity", score: 13, reason: "Every tax-filing Nigerian company is a potential customer. Mandatory compliance means adoption is not discretionary." },
      { key: "differentiation", score: 7, reason: "First-mover in FIRS TaxPro Max API integration. Deep regulatory knowledge as moat. But FIRS may certify multiple providers." },
      { key: "sustainable_advantage", score: 8, reason: "Recurring API revenue. Expansion to other African fiscal mandates. Trium regulatory connections provide edge." },
      { key: "feasibility", score: 8, reason: "Software-only, feasible with standard API engineering. FIRS certification may be required. Highly scalable once built." },
    ],
  },
  {
    ideaName: "AgriTrack B2B (Indonesia Model)",
    prelimScore: 68,
    prelimGrade: "B",
    prelimStatus: "passed",
    prelimRationale: "Addresses real infrastructure gap in Nigerian grain supply chain (85% informal). Quality grading app with escrow and warehouse receipt integration is compelling but historically challenging in Nigerian agritech. Market is large but adoption requires significant field agent networks. Indonesia model reference provides blueprint but African replication adds execution risk. Moderate differentiation from warehouse receipt system integration.",
    prelimCriteria: [
      { key: "strategic_alignment", score: 15, reason: "Agriculture is a priority sector for Nigeria and Africa. Supply chain digitization aligns with Trium thesis but is not core focus." },
      { key: "customer_problem", score: 14, reason: "Real problem (85% informal, no quality standards) but willingness to pay and urgency for rural aggregators is uncertain." },
      { key: "solution_fit", score: 11, reason: "Quality grading + escrow + warehouse receipts addresses trust gap. Indonesia model provides validation but African context differs." },
      { key: "market_opportunity", score: 10, reason: "Large addressable market but Nigerian agritech historically has low margins and high customer acquisition costs." },
      { key: "differentiation", score: 6, reason: "Warehouse receipt system integration is a moat. Quality standards could become benchmark. Some existing agritech players." },
      { key: "sustainable_advantage", score: 6, reason: "Network effects as aggregators and millers join. Transaction-based revenue. Limited studio synergies." },
      { key: "feasibility", score: 6, reason: "Rural field adoption is challenging. Needs agent networks and training. Quality grading calibration adds technical complexity." },
    ],
  },
  {
    ideaName: "OmniStore POS (Indonesia Model)",
    prelimScore: 62,
    prelimGrade: "C",
    prelimStatus: "failed",
    prelimRationale: "Addresses a real gap (90% lack digital systems) but the Nigerian POS and retail-tech space is extremely crowded with well-funded incumbents (Moniepoint, Paystack, Flutterwave). All-in-one bundling risks being mediocre across features. Hardware distribution is capex-heavy with challenging unit economics for small provision stores. The Indonesia model may not translate well given different market maturity and existing competition. Reserved for further analysis.",
    prelimCriteria: [
      { key: "strategic_alignment", score: 15, reason: "Retail digitization and SME inclusion align with Trium focus, but no unique studio advantage in this crowded space." },
      { key: "customer_problem", score: 13, reason: "Real problem (90% lack digital systems) but provision store owners have low technology adoption rates and thin margins." },
      { key: "solution_fit", score: 10, reason: "All-in-one approach is comprehensive but bundling too many features risks mediocrity. Offline capability is good." },
      { key: "market_opportunity", score: 10, reason: "Massive TAM but highly fragmented. Unit economics for small stores are challenging. Customer lifetime value is low." },
      { key: "differentiation", score: 4, reason: "Very crowded space with existing well-funded players. Difficult to differentiate meaningfully." },
      { key: "sustainable_advantage", score: 5, reason: "Low switching costs for merchants. Distributor integration adds some stickiness but competitors can replicate." },
      { key: "feasibility", score: 5, reason: "Hardware distribution is capex-heavy. Field support needed. Agent networks required. Scaling is capital-intensive." },
    ],
  },
];

const count = await client.mutation(anyApi.scouter.applyRevaAssessments, { assessments });
console.log("Updated", count, "initiatives with Claude assessments");
