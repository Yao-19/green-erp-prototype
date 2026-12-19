---
name: "Green ERP Sunlit Warm Workbench"
description: "Compact 4-module workbench combining FAJR warm sunlit visual system, AIMRAN Library micro-interaction components, and Transitions.dev motion rules."
colors:
  primary: "#1F1B18"
  secondary: "#4D453E"
  muted: "#6A6058"
  tertiary: "#256328"
  on-tertiary: "#FFFFFF"
  neutral: "#F5F2EC"
  surface: "#FFFFFF"
  raised: "#EDE8DF"
  border: "#E3DDD2"
  amber: "#EB761A"
  amber-ink: "#8C4106"
  amber-soft: "#FDF2E7"
  crimson: "#9C2019"
  crimson-ink: "#821812"
  crimson-soft: "#FCEEEC"
typography:
  h1:
    fontFamily: '"Inter", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif'
    fontSize: "1.4375rem"
    fontWeight: 700
    lineHeight: 1.2
  h2:
    fontFamily: '"Inter", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif'
    fontSize: "1.1875rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: '"Inter", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
    fontFeature: '"tnum" 1'
  code:
    fontFamily: '"JetBrains Mono", "Consolas", "Noto Sans TC", monospace'
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.45
    fontFeature: '"tnum" 1'
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "28px"
rounded:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "18px"
  full: "9999px"
---

# Green ERP Sunlit Warm Workbench

## Reference Component Provenance
- **FAJR (`fangdesigner.com/fajr`)**: `#F5F2EC` warm cream canvas, `#256328` forest green (7.26:1 AAA), `#9C2019` crimson, `#EB761A` amber reserved strictly for chart fills/indicator lines/progress capsules; thick rounded-cap segmented donut chart & capsule progress meters; Inter/Sans-first tabular numbers.
- **AIMRAN Library (`library.aimran.es`)**:
  1. `uv-nav-hover-pill-bar` — Cursor-following hover pill + active bottom indicator line navbar (no checkmarks).
  2. `uv-card-stat-clean` — Clean hairline KPI cards with inline sliding segmented controls.
  3. `uv-tg-setting-row` — Animated written-status switch (`精簡 ⇄ 完整`).
  4. `uv-tip-toolbar-glide` — Single shared gliding toolbar tooltip.
  5. `uv-toast-stack` — Depth-scaled stacked notifications.
- **Transitions.dev (`transitions.dev`)**:
  - Unified curve `cubic-bezier(0.22, 1, 0.36, 1)` + asymmetric clocks (`150ms` close / `250ms` open / `350ms` toast in / `455ms` per-digit subtle number change).
  - Grid Accordion (`grid-template-rows: 0fr -> 1fr` + blur reveal + `scaleY(-1)` chevron), Sliding Pill Tabs, Origin-Aware Menu Dropdown, and Per-Digit Subtle Number Change.
