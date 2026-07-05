# VANTA — Stitch Prompt Package (full UI redesign)

Stitch generates one screen at a time and has no memory between screens.
**For every screen: paste the DESIGN SYSTEM block first, then the screen block.**

---

## DESIGN SYSTEM (paste at the top of every prompt)

Design for "Vanta" — a confidential venture-portfolio intelligence platform by Trium Limited.

Style: modern soft-ambient SaaS. Light mode: warm paper background (#F6F5F2), pure white cards, single soft diffused shadows (0 10px 30px, ~8% opacity), NO hard borders on cards, NO glassmorphism, NO neumorphism. Dark mode: warm charcoal background (#121110), dark cards (#1E1D1B), faint warm glow instead of shadows. Corners rounded 16–18px. Generous whitespace.

Color: single accent orange #F97316 used sparingly (primary buttons, active states, key numbers). Muted category colors: violet #7F77DD (Idea), amber #BA7517 (Pretotype), green #1D9E75 (MVP), blue #185FA5 (Venture Built), indigo #534AB7 (Venture Invested). RAG status: green #1D9E75, amber #BA7517, red #E24B4A. Section colors: orange #F97316 (Portfolio), blue #1B6FC8 (Operations), green #12A67A (Intelligence), purple #6B56E8 (Investor Relations).

Typography: Lato for all body text and UI labels; Plus Jakarta Sans (bold, tight letter-spacing) for hero headlines, display numbers and page titles only. Micro-labels are 10px uppercase letterspaced. Icons: Material Symbols Outlined, thin weight.

Motion (indicate visually where possible): staggered card entrances, hover lift with growing shadow, animated counters, smooth 250–350ms easing everywhere, skeleton shimmer for loading. The UI should feel alive and fluid, boardroom-premium, easy on the eyes. Never cramped, never decorated with gradients-on-everything.

Persistent chrome on every logged-in screen EXCEPT the full-screen Single View: a slim 56px top bar (frosted, subtle) with the orange "V" logo, an "apps" Menu button opening a grouped mega-menu (Portfolio / Operations / Intelligence / Investor Relations / Admin), current page title, and right-side icon buttons (refresh, admin lock, theme toggle, sign out). Users can jump to any of the 17 views from anywhere.

---

## SCREEN 1 — Landing / Login

Full-screen landing for Vanta. Split layout: left 55% is a near-black (#0A0A08) cinematic panel with a slow-drifting radial orange glow and a faint animated dot-grid; on it, the "V" logo, "VANTA" wordmark (Plus Jakarta Sans, wide letterspacing), tagline "Venture Analytics & Tracking Architecture", and three small animated stat pills that fade in one after another ("22 initiatives tracked", "$4.2M deployed", "5 stages of truth"). Right 45% is warm paper (#F6F5F2): a centered white card (soft shadow, 20px radius) with "Welcome back", email + password fields (white, subtle inset focus ring in orange), a full-width orange sign-in button with hover lift, and a muted "Confidential · Trium Limited" footnote. Include a subtle page-load choreography: left panel elements slide up staggered, the card fades in from below. Dark variant too.

---

## SCREEN 2 — Home / Command Centre (entry page after login)

The post-login home of Vanta. Persistent top bar (see chrome above). Below it, a compact hero strip — NOT a giant dark block: warm paper background, left side has "Good morning, Trium" (Plus Jakarta Sans display), today's date pill, and a one-line portfolio pulse sentence ("3 red flags need attention · 5 ideas awaiting assessment"). Right side: 4 animated KPI stat tiles (Total Initiatives, Capital Deployed, Red Flags, Pending Assess) — white cards, big display numbers that count up, tiny sparkline under each.

Main area: a bento grid of navigation cards, grouped by section color dots — Portfolio (Portfolio, Idea Bank, TriumAssess, Idea Intake), Operations (Financials, Services, Risk Radar, Decisions), Intelligence (Single View, Monthly Report, AI Ask), Investor Relations (Investors, Engagements, Fundraising). Each nav card: white, soft shadow, NO border lines, a thin-weight Material icon in a tinted circle, title, one-line description, live count badge, and a chevron that slides right on hover; the whole card lifts 4px on hover. Two cards are "featured" double-width with a mini live chart inside: Portfolio (stage distribution bar) and Risk Radar (red-flag list preview). Cards stagger-animate in on page load, section by section. Footer: slim, muted. Light and dark variants.

---

## SCREEN 3 — Portfolio (main dashboard — NOT stage columns)

Portfolio management workspace. Persistent top bar. Header row: page title "Portfolio", phase + stage + RAG filter chips, a search field, view density toggle, and an orange "Add Initiative" button.

Main layout: a rich interactive data table on white card (soft shadow), NOT a kanban board, NOT stage columns. Columns: Initiative (name + monogram avatar), Stage (colored pill), Phase, RAG (dot + label), Lead, Capital Deployed, Last Update (truncated), Next Milestone (truncated), Days in Stage (small heat-colored chip). Rows are airy (56px), zebra-free, separated only by hairline dividers; row hover tints warm and reveals quick actions (view, edit, promote). Clicking a row slides in a right-side detail drawer (420px): initiative name, stage progress stepper (Idea → Pretotype → MVP → Venture with the current stage glowing), full Update and Next text, capital figures, RAG history mini-timeline, and action buttons. The drawer animates in with a spring; the table compresses slightly.

Above the table: a slim insights strip — total count, capital deployed, stage distribution bar (segmented, animated widths), and RAG summary donut, all in one horizontal white card. Sortable headers with animated sort arrows. Light and dark variants.

---

## SCREEN 4 — Single View: initiative display (focus stage panel)

Full-screen boardroom presentation mode (no persistent top bar; it has its own slim header with Focus/Table/Cards segmented control, phase filter, dark toggle, customise, print, exit). Keep the existing stage navigation concept: pill navigator with stage colors + prev/next round buttons + "Stage 2 of 5" + a clickable distribution bar. THIS PART IS APPROVED — do not change its logic, only polish it.

Redesign the initiative display inside the active stage panel as a master-detail stage board: left rail (300px) lists the stage's initiatives as compact rows (monogram, name, RAG dot, capital) with the selected one highlighted by a sliding orange indicator; the rest of the canvas is a large detail stage for the selected initiative — its name in display type, phase + lead + RAG pills, a big two-column story block: "Latest Update" (full text, comfortable 16px reading size) and "Next Milestone" (stage-colored panel), a capital strip (deployed vs needed, animated progress bar), and a small "journey" stepper showing its path through stages with dates. Selecting another initiative crossfades + slides the detail stage (280ms). Auto-play mode: a subtle play button cycles through initiatives every 8s with a thin progress ring. Per-stage header above: huge stage title in the stage color (Plus Jakarta Sans), stage description, and mini-stats (Volume, Deployed, Sunsetted). Everything breathes; nothing is truncated. Light and dark variants.

---

## SCREEN 5 — Idea Bank

Pipeline review workspace. Persistent top bar. Four phase lanes as horizontal swimlane sections (Awaiting Review amber, Passed green, Reserved violet, Declined red) — each a full-width white card containing a horizontal scroll of compact idea cards (name, one-line pitch, submitter, date, score chip). Section headers show count + a tinted phase icon. Cards fan in with stagger on load; drag between lanes implied by a subtle grab cursor and drop-zone glow. A header strip has search, sort, and an "Assess next" orange CTA that deep-links to TriumAssess. Light and dark variants.

---

## SCREEN 6 — Financials

Capital intelligence view. Persistent top bar. Top: 4 KPI tiles (Capital Deployed, Capital Needed, Burn Rate, Runway) with count-up numbers and delta arrows. Middle: two side-by-side white cards — "Deployment by Stage" (horizontal stacked bar, stage colors, animated) and "Deployment over Time" (area chart, orange gradient fill fading to transparent). Bottom: a deployment table by initiative with inline progress bars (deployed vs needed). Charts draw themselves on load (line traces in, bars grow). Light and dark variants.

---

## SCREEN 7 — Risk Radar

Risk triage view. Persistent top bar. Left: a summary column — big red-flag count with a pulsing halo, RAG donut, "overdue actions" list. Right: a prioritized risk feed — each risk a white card with a colored left edge (red/amber), initiative name, risk driver sentence, days-overdue chip, owner avatar, and a "resolve" ghost button; cards sort-animate when severity changes. Light and dark variants.

---

## SCREEN 8 — Investor Relations (pattern for Investors / Engagements / Fundraising)

CRM-style relationship workspace. Persistent top bar. Tabs: Investors · Engagements · Fundraising with an animated underline. Investors tab shown: searchable card grid of investor profiles (monogram, name, firm, type pill, relationship-strength meter as 5 dots, last-touch date, next-step line); hovering reveals quick actions (log touchpoint, view history). A right stats rail: total LPs, active conversations, pipeline value, next 3 scheduled meetings as a mini agenda. Light and dark variants.

---

## SCREEN 9 — Monthly Report

Board-report composer. Persistent top bar. Left 65%: a live paginated report preview styled like a clean print document (cover block with logo + month, KPI summary, stage sections with initiative updates) inside a subtle page-shadow frame; pages flip with a soft transition. Right rail: section toggles (checkbox list), month picker, export buttons (PDF orange primary, Excel ghost), and a "generated in 4s" status line with a progress shimmer while building. Light and dark variants.

---

## SCREEN 10 — AI Ask

Conversational portfolio intelligence. Persistent top bar. Centered column (760px): a welcoming empty state with suggestion chips ("Which initiatives are at risk?", "Summarise MVP stage", "Capital deployed this quarter?"), then a chat thread — user bubbles right (orange tint), Vanta answers left on white cards that can embed mini artifacts: a stat row, a small stage-distribution bar, an initiative reference chip that deep-links. Answer text streams in with a typing shimmer. Bottom: a floating rounded input bar with mic and send (orange circular button). Light and dark variants.

---

## MOTION SPEC (for our implementation; give Stitch visual hints only)

- Page transitions: 250ms fade + 12px rise; content sections stagger 40ms apart.
- Cards: entrance stagger; hover translateY(-4px) + shadow grow; press scale(0.98).
- Numbers: count-up on first paint; deltas pulse once.
- Charts: draw-in on mount (bars grow, lines trace, donuts sweep).
- Drawers/panels: spring slide (stiffness ~260, damping ~28); backdrop fades.
- Stage changes in Single View: crossfade + horizontal slide, direction-aware.
- Lists: FLIP reorder animations on sort/filter.
- Loading: skeleton shimmer, never spinners inside cards.
- Respect prefers-reduced-motion: fall back to fades.
