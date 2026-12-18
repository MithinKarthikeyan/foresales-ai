# ForeSales redesign (December 2026)

A visual redesign of the frontend, inspired by a set of dashboard reference images
(light grey page, one rounded app frame, warm dark hero, dot-matrix numbers, orange accent).
The references were used for style only: no logo, names, photos or text were copied.
Every number on screen still comes from the backend.

Nothing about routes, API calls, login/admin, uploads, the 3D toggle or the auth headers
(`services/session.ts`, `X-Session-Id`, backend URL logic) changed.

## New packages

None. The only new dependency is the **Doto** font (dot-matrix digits), loaded from Google Fonts
next to Inter and JetBrains Mono. Space Grotesk was dropped.

## Design tokens (`src/styles.css`)

| Role | Value |
|---|---|
| Page / app frame / card | `#E7E7EA` / `#F3F3F5` / `#FFFFFF` |
| Text / secondary text | `#111113` / `#5F5F67` (6.1:1 on white) |
| Orange: fills with white text / decoration only | `#C2410C` (5.2:1) / `#F2650A` |
| Forecast blue (predictions, AI bubbles) | `#2F5BD3` (5.9:1 on white) |
| Status pairs (soft background / text) | blue `#E8EEFF`/`#2B4FC4`, red `#FDECEC`/`#B42318`, amber `#FFF4D6`/`#8A5300`, green `#E4F4E9`/`#1F7A3F` |
| Hero | `#14100E` → `#2B1E16` with an amber glow; text `#FFFFFF`, subtitle `#EDE4DA` |
| Radius | cards 24px, frame 34px, chips 12px, pills round |
| Shadows | `--shadow-card` (rest), `--shadow-lift` (hover) |

- **Light is the default.** Saved preferences now carry `v: 2`. A dark theme saved before the redesign is ignored once (the old version saved "dark" for everyone), and a dark theme chosen after it is kept.
- **Dim theme.** `html.dark` is a dim variant. The class `dark` also works on any element, which is how the command palette, the action card and the 3D stages stay dark inside the light page.
- **Existing class names kept.** `glass`, `bg-fire`, `shadow-glow` and similar classes keep their names but use the new look, so every page restyled without logic changes.

## Components

- **`Led.tsx` / `lib/led.ts`.** `LedNumber` draws digits in Doto, with symbols such as ₹, %, L and Cr in Inter. Digits count up one by one from left to right. Screen readers only hear the final value.
- **`hero.tsx`.** One dark hero layer lives in `AppShell`. Each page header reports where it ends, and the layer springs to that height. That is how the big Overview hero collapses smoothly into the compact header on page change.
- **`ui.tsx`.**
  - `PageHeader` is now the compact dark header: title on the left, an optional LED number on the right, and page actions below the title.
  - Buttons and segmented controls switch to an on-dark style inside it.
  - New: `IconChip`, `StatusPill`.
  - `Kpi` is a white card with an icon chip and an LED number.
- **`decor.tsx`.** `TickTimeline`, `Waveform` (actual bars, then dotted orange forecast bars) and `Gauge` (tick arc with a red zone and an animated needle).
- **`AppShell.tsx`.**
  - Pill navigation: Overview, Forecast, Analytics, Assistant, plus "Your data ▾" and "More ▾" menus.
  - Header pills: AI status from `/health`, a dataset switch, search (Ctrl K), a bell, and an account menu showing the signed-in email and role.
  - On phones and tablets the navigation moves into a slide-out sheet.
- **`CommandPalette.tsx`.** Dark launcher with Ask, Actions and Go to groups, plus a key-hint footer.

## Pages

- **Overview.**
  - **Hero:**
    - Dataset name and date range, plus "AI forecast ready" (only shown when `/forecast` succeeded).
    - Average daily sales as an LED, with a 30-day tick timeline.
    - Predicted 14-day total as an LED, with a waveform.
  - **KPI cards:** total sales, orders (Favorita: series), average daily sales, model accuracy.
  - **Needs attention:** each category's last full week vs the week before. Falling below −10%, Watch from −10% to −3%, Stable from −3% to +10%, Rising above +10%. Amazon only.
  - **Forecast error gauge:** the red zone starts at the best other model's score.
  - **Next days:** forecast days with the 80% band, coloured against the same series' last 7 days.
  - The existing terrain, trend, categories and table sections are restyled below.
- **Every other page.** Compact header with one real LED where an honest single figure exists:
  - Forecast: predicted total.
  - Analytics: sales in range.
  - Categories: category count.
  - Model: backtest error.
  - Admin: number of accounts.
  - Upload: datasets this session.
  - Assistant and Analyst: answers this session.
- **3D scenes.** They now sit on dark stage cards and read the dark palette (`CanvasBase.cssColor` reads from a hidden `.dark` element).
- **Assistant.** Blue AI bubbles labelled "AI · time" and grey user bubbles. The side panel shows the dataset and model in use, a dark forecast action card (Copy answer / Open forecast) and a note on which parts of an answer are calculated and which are AI-written.
- **Analyst.** Same bubble style.
- **Login.** Warm gradient, ForeSales title, white sign-in card.
- **Report page names.**
  - `/report` is now **Dataset report**: a PDF or Excel file of your upload, under "Your data".
  - `/reports` is now **Demo sales report**: printable and CSV, under "More".
  - Each is listed once in the navigation, with these names in the command palette too.

## Motion

All of it is off with the OS reduced-motion setting or the Motion switch in Settings.

- Hero collapse: a spring on the dark layer's height (measured 528px → 332px).
- LED digit count-up.
- Staggered rise of sections and grid cards on page change.
- Hover lift on KPI and small cards.
- Waveform bars grow, ticks grow, the gauge needle swings in.
- The hero gradient drifts slowly (24 seconds per loop).

## Accessibility

- **Hero contrast.** Measured from screenshots of the bare hero background, with text and shadow removed, across the gradient's drift positions. The brightest point gives 5.0:1 or better with the subtitle colour and 6.3:1 or better with white. That passes AA for normal-size text.
- **Focus ring.** The global focus ring moved into the base CSS layer, so `outline-none` works where a control draws its own focus style. The navigation menus and the dataset switch got explicit focus rings.

## Fixes made along the way

- **Favorita "Next days".** It compared one store/family forecast with the all-store average, so every day showed "Below". It now compares with that series' own history.
- **Favorita units.** The Overview and Forecast Studio showed Favorita unit sales with ₹. They now show plain numbers.
- **Large totals.** These now keep two decimals, e.g. ₹1.02Cr instead of ₹1Cr.
- **Chat scrolling.** The chat no longer scrolls the whole page when it opens.
- **Amazon forecast band.** Forecast Studio now draws the Amazon 80% band. This needs backend commit `02ceabe`, which adds `lower`/`upper` to `/forecast`.

## Second pass (18 December 2026): the store pages from the video

Built to match the reference video end to end. Every number still comes from the backend.

### New backend endpoints (`backend/store_api.py`, Amazon report, read-only)
- `GET /store/orders`: one row per Order ID, filters (status group, search, fulfilment, state), sort, paging, counts per status.
- `GET /store/orders/{id}`: one order with its line items.
- `GET /store/products`: styles with revenue, units, sizes, weekly units and "quiet" sizes (sold in the 14 days before, none in the last 14 full days; the report has no stock data).
- `GET /store/regions` and `/store/regions/{state}`: ship-to states with spellings merged (RJ, Rajshthan → Rajasthan), top cities, category mix.
- `GET /store/pulse`: the last full day (28 Jun) and daily orders for 30 days.
- Tests: `backend/test_store_api.py`.

### New pages
- **Orders**: status chips with counts, search, fulfilment and sort, infinite scroll, multi-select with a floating bar (copy IDs, export CSV), and an order drawer.
- **Products**: category chips, catalogue grid with one vivid gradient per category, size chips (red when quiet), a dark "sizes went quiet" banner, and a style drawer.
- **Regions**: ranked states with share bars and a dark detail card, top cities and category mix.
- **Assistant**: three columns like the inbox in the video. Conversations are saved in this browser (pin, delete, search, export as Markdown).

### Shell and motion
- The orange active pill slides between tabs (shared-layout spring). Segmented controls do the same.
- The hero glow is three drifting "aurora" layers moved with transform only. The hero edge moves with translateY instead of animating height. Hover lift fades a shadow layer instead of animating box-shadow. Nothing repaints per frame, so it stays smooth on 120 Hz screens.
- Command palette searches orders and products live, plus actions and pages.
- Alerts bell lists real alerts (falling categories, quiet sizes, model vs baselines, backend down) with an unread count.
- Shortcuts: `/` search, `?` list, `G` then `O`/`A`/`R`/`P`/`G`/`F`/`Y`/`M`/`S` to jump.

### Fixed from the old known-issues list
- **₹ on Favorita units**: Analytics, Product categories and the Demo report now use `fmtSales` (units for Favorita).
- **Needs attention for Favorita**: `/sales/category-weekly?dataset=favorita` now exists (units per family, from the stored ~90-day history).
- **Partial last day in the Amazon forecast**: `/forecast` swaps the partial 29 Jun for the model's own estimate before forecasting and reports it in `replaced_partial_days`. Forecast numbers changed because of this (14-day total about ₹1.02Cr).

## Checking it

```
npm test        # 45 tests: LED frames, theme default, overview rules, auth headers, routing
npm run build   # set VITE_API_BASE_URL first for a deployable build
node scripts-shots.mjs <folder> [pages...] --sizes=desktop,tablet,phone --themes=light,dark
```

Screenshots go to `screenshots/` and the reference images to `design-ref/`; both are git-ignored.
