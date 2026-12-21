# AGENTS.md — Green ERP (V1 Official Mainline)

Before making ANY UI, UX, or feature changes in this repository, read **[PROJECT_HANDOVER.md](./PROJECT_HANDOVER.md)** and **[DESIGN.md](./DESIGN.md)** in full.

## Non-Negotiable Rules for Any Agent Working on This Repo

1. **Preserve V1's Warm, Friendly Visual Identity (`css/tokens.css`)**
   - Keep the sunlit warm cream canvas (`#F5F2EC`), soft rounded white cards, forest green (`#256328`), warm amber (`#EB761A`), and crimson (`#9C2019`) tokens.
   - **Never** overwrite V1's warm style with cold/industrial/dark themes or raw hardcoded `#hex` values in `css/app.css`.
   - Use Sans-first typography with `tabular-nums` (never `Consolas`-only on Chinese text; keep readable floor `>= 13px`).

2. **Respect Core Competition Focus, User Preferences & Avoid Known Dislikes (See `PROJECT_HANDOVER.md` §1–§2)**
   - **Carbon-First Positioning**: ISO 14083:2023 WTW carbon emissions and per-product delivery carbon footprint (`kgCO₂e/件`) are the **primary focus** (aligned to Member 2's AS-IS 6-step flowchart & FY2025 Tehmag 67.80B / 32.21% benchmark). Freight cost & gross margin write-back are **secondary add-on business value**—never let the UI drift into a freight-first calculator.
   - **Must-Keep Core**: Preserve V1's warm rounded visual style, default Carbon-First + Cost-Aware auto-optimization upon order confirmation, and Stage 3's solid contiguous SVG carbon pie chart paired with per-product carbon footprint (with optional secondary toggle to freight vs gross margin, keeping leg-level details inside the expandable breakdown).
   - **Never Re-introduce Dislikes**: Do NOT switch to cold V2 aesthetics, do NOT collapse all 4 views into one cluttered single-page scroll, do NOT add `01/02/03/04` step numbers or hide nav tabs on Back, do NOT put Next only at the bottom, do NOT re-add a duplicate top-right map button, do NOT use checkboxes for dispatch split, do NOT use `↑ ↓` arrows for reordering, do NOT add click-to-move/draggable map pins or landmark quick-select chips, do NOT use broken rounded-cap segmented donut arcs, and do NOT force users to hand-type CBM decimals.

3. **Recommended Skills (Optional Enhancements)**
   - If available in your environment, consult `frontend-design`, `design-taste-frontend`, and `ui-ux-pro-max` (installation links in `PROJECT_HANDOVER.md` §4). If not installed, `PROJECT_HANDOVER.md` + `DESIGN.md` contain the complete distilled rules.

4. **Mandatory Verification Before Finishing**
   - Run `node --check js/data.js js/calc-engine.js js/map-picker.js js/app.js`
   - Run `node --test tests/calc-engine.test.mjs` (must pass 9/9)
   - Verify in a live browser at 1440×900 and 390×844 (0 console/page errors, 0 horizontal overflow, clean visual check).
