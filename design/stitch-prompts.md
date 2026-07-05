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

## SCREEN 3 — Portfolio Dashboard (living summary — NOT a list of initiatives)

Portfolio pulse dashboard. Persistent top bar. IMPORTANT: this screen must NOT explicitly list all portfolio initiatives — no full table, no kanban, no card grid of everything. It is a summary of what is happening across the portfolio, with motion, and every element can be drilled into.

Layout, top to bottom:

1. **Pulse header**: "Portfolio" title with a one-line health sentence ("22 initiatives · 3 need attention · $4.2M deployed"), a date range chip, and an orange "Add Initiative" button.

2. **Live summary band** (one row of white cards): animated stage distribution bar (segmented, stage colors, counts on hover), RAG donut that sweeps in, capital deployed vs needed progress bar, and a "momentum" tile (initiatives that moved stage this month, with up-arrows).

3. **"What's happening" — the hero element (60% of the canvas)**: an auto-sliding updates feed. Large carousel cards that rotate every 6 seconds (with a thin progress ring and pause-on-hover): each slide is one initiative's latest story — monogram + name + stage pill on top, then its Latest Update in large comfortable reading type (18px+), Next Milestone in an accent-tinted panel, RAG status and capital chip. Slide transition: horizontal glide with direction. Below the carousel, dot indicators plus a small "view all updates" ghost link. Clicking a slide expands it in place (or opens a spring drawer) with the full initiative detail — stage journey stepper, capital figures, RAG history — WITHOUT navigating away.

4. **Key milestones rail** (right column, 320px): a vertical timeline of upcoming/next milestones across the portfolio, soonest first — each entry: date chip, initiative name, milestone text, stage-colored dot on the timeline spine. The rail auto-scrolls slowly; hovering pauses it.

5. **Attention strip** (bottom): compact horizontally-scrolling chips for red-flag initiatives and overdue actions; clicking a chip drills into that initiative's expanded view.

Everything is a summary that moves; details appear only on selection (expand-in-place or drawer), never as a default list. Light and dark variants.

---

## SCREEN 4 — Single View: initiative display (focus stage panel)

Full-screen boardroom presentation mode (no persistent top bar; it has its own slim header with Focus/Table/Cards segmented control, phase filter, dark toggle, customise, print, exit). Keep the existing stage navigation concept: pill navigator with stage colors + prev/next round buttons + "Stage 2 of 5" + a clickable distribution bar. THIS PART IS APPROVED — do not change its logic, only polish it.

PURPOSE: this view exists to put the viewer's eyes on the KEY INFORMATION — Latest Update and Next Milestone above all, then RAG and capital. The initiative content must DOMINATE the viewport no matter how many initiatives the stage has. A stage with one initiative must still fill the canvas — never a lone small card floating in empty space.

Redesign the initiative display inside the active stage panel as an adaptive master-detail stage board:

- **Detail canvas (always ≥70% of the viewport)**: the selected initiative rendered large — its name in display type, phase + lead + RAG pills, then the two key blocks side by side: "Latest Update" (large comfortable reading type, 18–20px, generous line height, full text) and "Next Milestone" (stage-colored panel, equally large type). Below: a capital strip (deployed vs needed, animated progress bar) and a "journey" stepper showing its path through the stages with dates. Typography scales fluidly: the fewer initiatives and the shorter the text, the LARGER the type — a single-initiative stage reads like a keynote slide.
- **Initiative selector — adaptive**: when the stage has 4+ initiatives, a left rail (280px) of compact rows (monogram, name, RAG dot, capital) with a sliding orange selection indicator; when the stage has 1–3 initiatives, NO rail — just small selector chips above the detail canvas, so the full width belongs to the content.
- Selecting another initiative crossfades + slides the detail canvas (280ms, direction-aware). Auto-play mode: a subtle play button cycles through initiatives every 8s with a thin progress ring — built for a boardroom screen.

Per-stage header above: huge stage title in the stage color (Plus Jakarta Sans), stage description, and mini-stats (Volume, Deployed, Sunsetted). Everything breathes; nothing is truncated; no wasted empty space. Light and dark variants. Show TWO example states: an MVP stage with exactly one initiative filling the canvas keynote-style, and a Pretotype stage with six initiatives using the left rail.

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
