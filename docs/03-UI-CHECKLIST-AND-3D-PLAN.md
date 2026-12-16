# ForeSales UI: design checklist & 3D animation plan

Plan only. The UI work follows plan phase 5, built **on top of** the existing frontend (TanStack Start + React 19 + Tailwind v4 + shadcn/ui + Recharts). Nothing is overwritten: new components are added, existing pages are refitted one at a time.

## How Claude's design tooling is used
- The **frontend-design** skill sets a deliberate visual direction (type, colour, spacing) so it doesn't look like a template.
- The **ui-design-review** skills (`ui-review`, `ui-polish`) audit each finished screen and fix issues in the project's own style.
- The **dataviz** skill governs chart colours/legends/tooltips so charts read as one system in light and dark.
- Every screen is run in the browser and checked against the lists below before it counts as done.

## Design system (decide once, reuse everywhere)
- [ ] One type scale (display / heading / body / numeric tabular for KPIs)
- [ ] Colour tokens: background, surface, border, text, primary, success, warning, danger + one categorical chart palette (colour-blind safe) and a sequential palette
- [ ] Spacing scale 4/8/12/16/24/32; radius and shadow tokens
- [ ] Light and dark themes, both contrast-checked (WCAG AA 4.5:1 text)
- [ ] Motion tokens: durations 120/200/400 ms, one easing curve; all motion respects `prefers-reduced-motion`

## Screens (each needs: loading, empty, error, success states)
| Screen | Must have | Done |
|---|---|---|
| Landing / Upload | drag-and-drop, file picker, accepted types, size limit, progress, clear errors | [ ] |
| Dataset preview | file name/size/rows/cols, scrollable table, switch dataset | [ ] |
| Column mapping | auto-detected mapping with confidence, manual override, "not present" option | [ ] |
| Data quality | missing, duplicates, invalid dates, outliers, cleaning log | [ ] |
| Dashboard | dynamic KPI grid (hidden + reason when impossible), filters (date/product/category/region), 10 charts | [ ] |
| AI insights | summary, trends, risks, suggestions; "rule-based" badge when AI is down | [ ] |
| AI analyst chat | suggested questions, table/chart beside answers, "thinking" state | [ ] |
| Forecast / anomalies / segments | actual vs predicted visually distinct, model + accuracy note, refusal message when data too short | [ ] |
| Reports | preview, PDF and Excel download, progress | [ ] |
| Settings | API URL, status indicators | [ ] |

## Per-screen verification checklist
- [ ] Works at 360 px, 768 px, 1280 px, 1920 px (no horizontal scroll, readable charts)
- [ ] Keyboard: every control reachable, visible focus ring, dialogs trap focus
- [ ] Screen reader: labels on inputs/buttons, charts have text summary
- [ ] Touch targets >= 44 px on mobile
- [ ] Numbers: currency/locale formatting, tabular figures, abbreviations (1.2M) with full value on hover
- [ ] No layout shift while loading (skeletons)
- [ ] Error messages say what happened and what to do
- [ ] No console errors; Lighthouse performance and accessibility checked

## 3D / animation plan (kept tasteful and fast)
Library: **three.js with @react-three/fiber + @react-three/drei**, lazy-loaded so it never blocks the app.

| Where | Effect | Notes |
|---|---|---|
| Landing hero | slowly rotating 3D "data cloud"/bar-city of glowing bars that reacts to mouse | pure decoration, ~60 fps target, low-poly |
| Upload dropzone | file "drops" into a 3D funnel/box, bars grow when parsing finishes | tied to real upload progress |
| KPI cards | count-up numbers, subtle tilt/parallax on hover | CSS/Framer-style, no WebGL needed |
| Charts | staggered draw-in animation, animated transitions between filters | Recharts built-ins |
| Loading | 3D spinner or skeleton shimmer | |
| Page transitions | short fade/slide | |

Guardrails:
- [ ] Lazy `import()` for the 3D scene, with a static gradient/image fallback while loading
- [ ] Detect WebGL support; fall back gracefully
- [ ] `prefers-reduced-motion` -> static scene
- [ ] Pause rendering when tab hidden or scene off-screen
- [ ] Cap device pixel ratio (<= 2), keep triangle count low
- [ ] Bundle-size check before/after (3D chunk loaded only on landing)
- [ ] Never let 3D hide important data; charts stay 2D for readability

## Build order
1. Design tokens + Dropzone + preview (so upload can be tested end to end)
2. Column mapper + quality page
3. Dashboard shell, KPI grid, filter bar, charts (using dataviz rules)
4. Insights + chat refit
5. Forecast/anomaly/segment pages
6. Reports page
7. 3D hero + motion pass
8. `ui-review` + `ui-polish` pass on every screen, then accessibility audit
