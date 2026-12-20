# AGENTS.md — Green ERP (V1 Official Mainline)

Before making ANY UI, UX, or feature changes in this repository, read **[PROJECT_HANDOVER.md](./PROJECT_HANDOVER.md)** and **[DESIGN.md](./DESIGN.md)** in full.

## Non-Negotiable Rules for Any Agent Working on This Repo

1. **Preserve V1's Warm, Friendly Visual Identity (`css/tokens.css`)**
   - Keep the sunlit warm cream canvas (`#F5F2EC`), soft rounded white cards, forest green (`#256328`), warm amber (`#EB761A`), and crimson (`#9C2019`) tokens.
   - **Never** overwrite V1's warm style with cold/industrial/dark themes or raw hardcoded `#hex` values in `css/app.css`.
   - Use Sans-first typography with `tabular-nums` (never `Consolas`-only on Chinese text; keep readable floor `>= 13px`).

2. **Respect User & Team UX Decisions (See `PROJECT_HANDOVER.md` §2–§3)**
   - **Banned domain fields (12/15 meeting)**: NO vehicle type, NO priority time window, NO temperature layer, NO MOENV coefficients, NO 4-method allocation switcher.
   - **Navigation**: Keep the centered 4-page pill menu (`訂單池 | 運費比價 | 拆帳與碳排 | 毛利與憑證`) permanently visible (never hide tabs on Back, no `01/02/03/04` step numbers, no checkmarks), paired with top-right `← 上一步` / `下一步 →` controls (no bottom-only Next footer).
   - **Order Pool**: Auto-optimize route & delivery mode by default; support press-and-hold drag reordering (switches to manual route with 1-click restore to auto); built-in SKU catalog with `unitWeight × qty` & `L×W×H × qty` auto-linkage; centered warm modals for `+ 新增訂單` and `+ 新增新品項`; do NOT re-add a duplicate top-right map button (use pins beside `巡迴里程` / order rows + `✕ 收合地圖` inside the map panel).
   - **Freight Comparison**: Use mutually exclusive `[ 併車自送 | 改派零擔 ]` segmented toggles (never checkboxes) with immediate before→after impact delta feedback and clear separation of self-fleet route vs standalone LTL orders.
   - **Allocation & Carbon**: Solid contiguous SVG pie chart (no broken rounded-cap gaps) + right card strictly showing per-order `原始毛利 vs. 分攤運費` (matching pie & ledger 100%); keep leg-level shared cost breakdown inside the expandable formula/leg accordion with clear explanatory notes.
   - **Map**: Free zero-API-key Taiwan NLSC EMAP tiles + address search + Google Maps link; NO click-to-move, NO draggable pins, NO preset landmark chips.

3. **Recommended Skills (Optional Enhancements)**
   - If available in your environment, consult `frontend-design`, `design-taste-frontend`, and `ui-ux-pro-max` (installation links in `PROJECT_HANDOVER.md` §5). If not installed, `PROJECT_HANDOVER.md` + `DESIGN.md` contain the complete distilled rules.

4. **Mandatory Verification Before Finishing**
   - Run `node --check js/data.js js/calc-engine.js js/map-picker.js js/app.js`
   - Run `node --test tests/calc-engine.test.mjs` (must pass 9/9)
   - Verify in a live browser at 1440×900 and 390×844 (0 console/page errors, 0 horizontal overflow, clean visual check).
