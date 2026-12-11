---
name: PortCo Reporting Hub
colors:
  surface: '#f7f9fb'
  surface-dim: '#d8dadc'
  surface-bright: '#f7f9fb'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f4f6'
  surface-container: '#eceef0'
  surface-container-high: '#e6e8ea'
  surface-container-highest: '#e0e3e5'
  on-surface: '#191c1e'
  on-surface-variant: '#45464d'
  inverse-surface: '#2d3133'
  inverse-on-surface: '#eff1f3'
  outline: '#76777d'
  outline-variant: '#c6c6cd'
  surface-tint: '#565e74'
  primary: '#000000'
  on-primary: '#ffffff'
  primary-container: '#131b2e'
  on-primary-container: '#7c839b'
  inverse-primary: '#bec6e0'
  secondary: '#545f73'
  on-secondary: '#ffffff'
  secondary-container: '#d5e0f8'
  on-secondary-container: '#586377'
  tertiary: '#000000'
  on-tertiary: '#ffffff'
  tertiary-container: '#271901'
  on-tertiary-container: '#98805d'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dae2fd'
  primary-fixed-dim: '#bec6e0'
  on-primary-fixed: '#131b2e'
  on-primary-fixed-variant: '#3f465c'
  secondary-fixed: '#d8e3fb'
  secondary-fixed-dim: '#bcc7de'
  on-secondary-fixed: '#111c2d'
  on-secondary-fixed-variant: '#3c475a'
  tertiary-fixed: '#fcdeb5'
  tertiary-fixed-dim: '#dec29a'
  on-tertiary-fixed: '#271901'
  on-tertiary-fixed-variant: '#574425'
  background: '#f7f9fb'
  on-background: '#191c1e'
  surface-variant: '#e0e3e5'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 36px
    fontWeight: '600'
    lineHeight: 44px
    letterSpacing: -0.025em
  display-lg-mobile:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.01em
  title-md:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '500'
    lineHeight: 22px
  body-lg:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 22px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  label-lg:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system establishes a calm, authoritative, and high-precision environment tailored for venture capital and private equity fund controllers, CFOs, and investment principals. The interface prioritizes financial clarity and operational trust, stripping away decorative noise so users can audit quarterly portfolio company metrics, reconcile cap tables, and sign off on LP reporting packages with confidence.

The visual language blends **Corporate / Modern** structure with **Minimalism**:
- **High Data-to-Ink Ratio:** Dense financial tables, KPI summaries, and audit trails are organized with crisp hairline borders and generous breathing room.
- **Restrained Authority:** Deep navy and charcoal anchors the hierarchy, reserving color strictly for semantic status indicators and primary actions.
- **Tactile Precision:** Subtle hover states, crisp 1px borders, and aligned tabular numerals create an interface that feels engineered rather than decorated.

## Colors

The palette is anchored in a light-mode slate architecture designed for extended reading and spreadsheet-like data scanning.

- **Primary (`#0F172A`):** Deep Navy used for primary CTAs, active navigation states, key headings, and primary text.
- **Secondary (`#1E293B`):** Charcoal Slate used for secondary headings, table headers, and dark-surface accents.
- **Neutral Canvas (`#F8FAFC`):** Crisp slate background that reduces glare while providing subtle contrast against `#FFFFFF` elevated cards and `#E2E8F0` hairline borders.

### Semantic Status Palette
Status colors are used exclusively for workflow states and validation feedback—never as decorative accents:
- **Draft (Gray):** Neutral slate background (`#F1F5F9`) with `#475569` text and `#CBD5E1` border.
- **Pending Approval (Amber):** Soft amber background (`#FEF3C7`) with `#B45309` text and `#FDE68A` border.
- **Approved / Sent (Green):** Crisp emerald background (`#DCFCE7`) with `#15803D` text and `#BBF7D0` border.
- **Needs Attention (Red):** Muted rose background (`#FEE2E2`) with `#B91C1C` text and `#FECACA` border.

## Typography

**Inter** is used across all typographic roles to maintain a cohesive, utilitarian, and highly legible interface. Tight negative tracking on display and headline levels (`-0.01em` to `-0.025em`) gives large KPIs and page titles a crisp, engineered presence, while `14px` (`body-md`) serves as the workhorse size for dense tables and form controls.

### Financial & Numerical Formatting
- **Tabular Numerals:** All financial figures, percentages, dates, and table columns must apply `font-variant-numeric: tabular-nums` so columns align vertically during rapid scanning.
- **Right Alignment:** Monetary values and numeric metrics in tables must be right-aligned, while text labels remain left-aligned.
- **Uppercase Micro-Labels:** `label-sm` is reserved for table column headers and section eyebrows, rendered in uppercase with `0.04em` letter spacing.

## Layout & Spacing

The application uses a **12-column fluid grid** inside the main workspace, paired with a fixed-width (`240px`) collapsible left navigation rail on desktop. This maximizes horizontal real estate for wide financial tables while keeping global navigation predictable.

### Responsive Adaptation
- **Desktop (`>= 1024px`):** Persistent left sidebar, `1.5rem` (`24px`) outer canvas margins, and `1rem` (`16px`) grid gutters. Multi-column KPI strips span 3 or 4 columns per card.
- **Tablet (`768px - 1023px`):** Navigation collapses into a slide-over drawer. KPI cards reflow to 2-column rows (`6` columns each), and complex data tables enable horizontal scrolling with a sticky first column.
- **Mobile (`< 768px`):** Single-column stacked layout with `1rem` (`16px`) outer margins. `display-lg-mobile` replaces `display-lg`, and action bars pin to the bottom or collapse into overflow menus.

## Elevation & Depth

Hierarchy is communicated primarily through **low-contrast outlines** and **tonal surface separation** rather than heavy drop shadows:
- **Canvas vs. Surface:** The `#F8FAFC` application canvas sits behind `#FFFFFF` cards and table containers, separated by `1px solid #E2E8F0` hairline borders.
- **Interactive Hover:** Table rows and list items shift subtly to `#F1F5F9` on hover without altering border weight.
- **Floating Overlays:** Ambient shadows are reserved strictly for transient layers—dropdown menus, date pickers, and modal drawers—using a diffused, low-opacity slate shadow (`0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 4px 10px -2px rgba(15, 23, 42, 0.04)`) paired with a `1px solid #E2E8F0` border.

## Shapes

A **Soft (`roundedness: 1`)** shape language (`0.25rem` / `4px` base radius, `0.5rem` / `8px` for cards and modals) balances approachable modern SaaS ergonomics with financial seriousness. Sharp enough to feel structured and data-forward, yet soft enough to avoid brutalist rigidity. Status badges and filter pills may use full pill rounding (`9999px`) to distinguish them from rectangular action buttons.

## Components

### Buttons
- **Primary:** Solid `#0F172A` background, `#FFFFFF` text, `4px` radius, `36px` height (`space-sm` vertical, `space-md` horizontal padding). Hover shifts to `#1E293B`.
- **Secondary:** `#FFFFFF` background, `1px solid #E2E8F0` border, `#0F172A` text. Hover shifts background to `#F8FAFC`.
- **Ghost / Subtle:** Transparent background, `#475569` text, `#F1F5F9` hover fill. Used for table row actions and toolbar controls.

### Status Badges (Chips)
- Pill-shaped (`9999px` radius), `22px` height, `12px` (`label-md`) medium text, `1px` matching border.
- Strictly mapped to the four semantic states: **Draft** (Gray), **Pending Approval** (Amber), **Approved / Sent** (Green), and **Needs Attention** (Red).

### Data Tables & Lists
- `#FFFFFF` container with `1px solid #E2E8F0` border and `8px` (`rounded-lg`) radius.
- Sticky header row on `#F8FAFC` background with `label-sm` uppercase `#64748B` text.
- `44px` minimum row height, `1px solid #E2E8F0` horizontal dividers, and `tabular-nums` on all numeric cells.

### Checkboxes & Radio Buttons
- `16px × 16px` control with `4px` radius for checkboxes (`9999px` for radios), `1px solid #CBD5E1` default border, and `#0F172A` fill when checked.

### Input Fields
- `36px` height, `#FFFFFF` background, `1px solid #E2E8F0` border, `4px` radius.
- Focus state applies a `#0F172A` border and a subtle `2px` `#E2E8F0` outer ring.

### Cards & KPI Summary Blocks
- `#FFFFFF` background, `1px solid #E2E8F0` border, `8px` radius, `space-lg` (`24px`) internal padding.
- KPI cards pair a `label-md` muted title (`#64748B`), a `headline-lg` tabular metric (`#0F172A`), and a compact semantic delta badge.

### Product-Specific: Report Approval Drawer
- A `480px`–`560px` right-hand slide-over panel with ambient shadow, sticky header displaying the portfolio company name and current status badge, scrollable audit log/variance notes, and a sticky footer with **Request Changes** (Secondary) and **Approve & Send** (Primary) actions.