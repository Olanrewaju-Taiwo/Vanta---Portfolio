/**
 * templatePresets.js — starter structures for LP reporting.
 *
 * A fund with no template of its own should not be handed a blank page. These
 * are the shapes LP updates actually take, so extraction has something sensible
 * to aim at from the first upload, and a fund can adopt one and edit it rather
 * than inventing a structure from scratch.
 *
 * The fund-level shape follows the convention established across the industry
 * (market → new investments → portfolio → performance → fund news), which is
 * what LPs are used to reading. Two things worth knowing about why it is
 * ordered that way:
 *
 *   - Market first, because an LP reading a fund update is partly buying
 *     access to the manager's view. Leading with portfolio mechanics buries
 *     the thing that makes the letter worth reading.
 *   - Performance after portfolio, not before. Numbers land differently once
 *     the reader knows what produced them, and a table at the top invites
 *     skimming straight past the commentary that explains it.
 *
 * The company-level shape is a different document with a different job — one
 * portfolio company reporting to its investors — and should not be confused
 * with the fund shape even though both end up in front of LPs.
 */

export const TEMPLATE_PRESETS = [
  {
    id: "fund-quarterly",
    name: "Quarterly LP Update (fund)",
    audience: "fund",
    cadence: "quarterly",
    description: "The standard quarterly letter from a fund to its LPs.",
    sections: [
      {
        heading: "Market Overview",
        guidance: "Your read on the market this quarter — what moved, what it means, where you think it is going. Many LPs invest partly to learn from the manager, and this is the section that delivers that. Write in your own voice.",
      },
      {
        heading: "New Investments",
        guidance: "Companies added this period: what they do, why you backed them, cheque size and stage. One short paragraph each. Say what convinced you, not just what the company does.",
      },
      {
        heading: "Portfolio Updates",
        guidance: "Progress across existing holdings — material developments, raises, milestones, and any losses. Be even-handed: an update that only carries good news stops being believed.",
      },
      {
        heading: "Performance Metrics",
        guidance: "Fund-level figures: capital deployed, called, reserves, NAV or marks, and any headline portfolio metrics. Put the numbers here rather than scattering them through the commentary.",
      },
      {
        heading: "Key Fund Updates",
        guidance: "Team changes, upcoming closes, operational news, and anything you are asking of LPs — intros, referrals, events.",
      },
    ],
  },
  {
    id: "company-quarterly",
    name: "Portfolio Company Update",
    audience: "company",
    cadence: "quarterly",
    description: "What a portfolio company sends its investors — the shape most founder decks already follow.",
    sections: [
      { heading: "Summary",     guidance: "The quarter in a few sentences — what a reader gets if they read nothing else." },
      { heading: "Key Metrics", guidance: "Revenue, growth, burn, runway, headcount, and the one metric that matters most to this business." },
      { heading: "Highlights",  guidance: "What went well: wins, launches, hires, customers." },
      { heading: "Lowlights",   guidance: "What did not: misses, churn, delays. Include the reason, not just the number." },
      { heading: "Financials",  guidance: "Cash position, burn rate, runway in months, and any change to the raise plan." },
      { heading: "Asks",        guidance: "Specific things the company wants from investors — intros, hires, advice." },
    ],
  },
  {
    id: "fund-annual",
    name: "Annual LP Letter (fund)",
    audience: "fund",
    cadence: "annual",
    description: "A longer, more reflective year-end letter.",
    sections: [
      { heading: "Year in Review",       guidance: "The year's arc: thesis, what you got right, what you got wrong." },
      { heading: "Market Overview",      guidance: "Where the market went and where you think it goes next." },
      { heading: "Portfolio Review",     guidance: "Company by company, or grouped by cohort. Include write-offs explicitly." },
      { heading: "Performance & Marks",  guidance: "Full fund performance: TVPI, DPI, IRR, NAV, and the methodology behind the marks." },
      { heading: "Realisations",         guidance: "Exits, secondaries, distributions made during the year." },
      { heading: "Fund Operations",      guidance: "Team, systems, fund admin, audit, and any LPA or structural changes." },
      { heading: "Looking Ahead",        guidance: "Deployment plan, reserves strategy, and what you are asking of LPs." },
    ],
  },
];

export const presetById = (id) => TEMPLATE_PRESETS.find((p) => p.id === id) ?? null;
