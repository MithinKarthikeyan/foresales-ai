# ForeSales UI upgrade: what changed

## Built
- **Design system**: dark-first with a polished light theme, grain and glow background, orange-to-amber accent for actual data, cyan only for predictions (dashed lines + "Predicted" badge). Fonts: Space Grotesk (headings), Inter (UI), JetBrains Mono (numbers). All colours are CSS variables in `src/styles.css`.
- **App shell**: command palette (Ctrl/Cmd+K) to jump to pages or send a question to the AI, API/model status pills, dataset switcher (Amazon / Favorita), theme toggle, animated 3D logo.
- **Overview**: count-up KPIs with a 7-day change, model-health badge (beats the baselines or not), best/weakest day, **Sales Terrain** (3D, real weekly sales per category).
- **Sales Analytics**: brush/zoom trend, 7-day moving average, weekday pattern.
- **Forecast Studio**: horizon slider, **Forecast Ribbon** (3D, with fly-through and the 80% band when the backend returns one), 2D chart tab, predictions table, CSV download, copy summary. Favorita mode has store and family pickers.
- **Categories**: **Category Orbit** (3D, click a sphere for its figures) plus ranking and comparison.
- **Model Performance**: **Model Constellation** (3D), leaderboard table, plain-English "why this model", tooltips for MAE / RMSE / MAPE / MASE / RMSLE / bias.
- **Reports**: 2D trend chart, CSV per section, print layout (3D hidden).
- **Settings**: 3D effects, motion and theme switches (saved in the browser).
- **Login** (when the backend has `AUTH_REQUIRED=true`): email + password sign-in and sign-up screen, sign-out in the profile menu.

## New packages
`motion`, `@react-three/drei`, `@react-three/postprocessing`, `postprocessing`, and `playwright` (dev only, for screenshots).

## Backend additions used by the UI
`GET /sales/category-weekly` (terrain data), `/model/leaderboard`, `/model/card`, `?dataset=` on existing endpoints, `/auth/*`.

## 3D effects on and off
- Settings > "3D effects" switch (saved in localStorage).
- Every 3D view also has a **2D** button on the chart itself.
- 3D is switched off automatically with no WebGL, with the OS "reduce motion" setting, or with the Motion switch off. Each 3D view then shows its 2D chart, and the figures are always shown as normal text.
- 3D code is its own lazy-loaded chunk. Quality drops automatically on slow GPUs (pixel ratio capped at 1.5).

## Checks
`npm run build` and `npm test` pass (17 UI tests + 8 auth tests + the backend suite). Screenshots of all 8 pages (dark/light, 1440 and 390 px) are in `frontend/screenshots/`.

## Deploying to Cloudflare
```
cd frontend
set VITE_API_BASE_URL=https://your-backend-url      # the hosted FastAPI address
npm run build
set CLOUDFLARE_API_TOKEN=...                         # a token that is valid today
npx wrangler deploy -c .output/server/wrangler.json
```
On the backend host set: `AUTH_REQUIRED=true`, `AUTH_SECRET=<long random>`, `CORS_ORIGINS=https://<your-site>`, then create your account and set `ALLOW_REGISTRATION=false`.
