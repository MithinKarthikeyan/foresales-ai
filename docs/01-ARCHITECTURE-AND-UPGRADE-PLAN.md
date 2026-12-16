# ForeSales: Architecture & Upgrade Plan (Phase 1)

Status: **PLAN ONLY. No application code has been changed.** Approve (or edit) this plan and implementation starts phase by phase.

---

## 1. How the system works today

```
 Browser (React, TanStack Start, Tailwind v4, shadcn/ui, Recharts)   http://localhost:8080
      |   fetch()  JSON      (frontend/src/services/api.ts, base URL = VITE_API_BASE_URL or 127.0.0.1:8000)
      v
 FastAPI backend  (backend/main.py)                                  http://127.0.0.1:8000
      |-- GET  /health /  /sales/summary /sales/categories /sales/top-categories /sales/trends
      |-- GET  /forecast?days=N   -> RandomForest (models/forecast_model.joblib), recursive 1-day-ahead
      |-- GET  /model/metrics     -> models/metrics.json (rolling backtest vs 3 naive baselines)
      '-- POST /chat {question}
              |
              v
          ai_agent.py : keyword intent detection (agent_tools.py) -> computed answer blocks (sales_tools.py)
                        no intent matched -> Google Gemini (key from .env), grounded with computed facts;
                        Gemini fails -> friendly fallback message
      |
      v
 Files on disk:  backend/data/eligible_sales.csv (109k Amazon rows, git-ignored)
                 backend/data/daily_sales.csv     (91 daily totals, 2022-03-31..2022-06-29)
                 backend/models/{forecast_model.joblib, feature_cols.json, metrics.json}
```

- **No database.** All data is CSV read on request. **No auth, no sessions, no uploads.**
- **ML:** `RandomForestRegressor(n_estimators=200, max_depth=4, min_samples_leaf=3)` on 8 features
  (`day_of_week, day_of_month, month, lag_1, lag_7, lag_14, rolling_mean_7, rolling_mean_14`),
  trained on ~90 daily points.
- **Tests:** 33 backend tests (pytest/unittest). Frontend has vitest set up.

## 2. Reusable (keep as is)

| Component | Why keep |
|---|---|
| Frontend shell, routes, shadcn/ui, `ChatAnswer`, `charts.tsx`, `ui.tsx` | Good base; redesign in place, do not migrate frameworks |
| `ai_agent.py` section/block format (`metrics`, `table`, `text`) | Already a clean structured-answer contract the UI renders |
| Gemini integration + fallback model + friendly failure | Already working and tested |
| `evaluate_model.py` (rolling backtest vs baselines) | Exactly the right evaluation idea; generalise it |
| `.env` handling, CORS config, `/health` checks | Keep |

## 3. Current limitations (honest list)

1. **Amazon-specific everywhere.** `main.py` requires `Amount`; `sales_tools.py` assumes `Category`, `Qty`, `Order ID`; chat intents assume those too.
2. **Fixed dataset, no upload, no isolation between users.**
3. **Tiny training set (91 days)**, includes a partial last day (already excluded in evaluation).
4. **The saved model does not beat naive baselines.** Overall backtest: model MAPE 15.6% vs "repeat last value" 14.2%. Treat current forecasts as a demo, not a business-grade forecast. Part of this plan fixes that by gating models against baselines.
5. **Chat intent detection is keyword-based**, so it cannot answer arbitrary questions about an unknown schema.
6. **Stray duplicate file:** `agent_tools.py` exists at the repo root and differs from `backend/agent_tools.py`. Needs review before deleting (I will not delete it without asking).
7. **Pins:** `pandas==3.1.0`, `scikit-learn==1.6.1` (must match the saved model). New dependencies must respect this.

## 4. Target architecture

```
Frontend (same stack)                         Backend (same FastAPI app, new packages)
  Landing / Upload (drag & drop)                backend/
  Dataset preview + column mapping                main.py                (existing routes stay)
  Dashboard (dynamic KPIs, charts, filters)       datasets/   upload.py  store.py (session-isolated)
  AI Insights   |  AI Analyst chat                            profile.py  schema_detect.py  quality.py
  Forecast / Anomalies / Segments                 analytics/  kpis.py  aggregates.py  filters.py
  Reports (PDF / Excel)                           ml/         features.py  models.py  stack.py
  3D hero + animated KPI scenes                               backtest.py  registry.py  anomaly.py  segment.py
                                                  ai/         insights.py  analyst.py  (Gemini, summaries only)
                                                  reports/    pdf.py  excel.py
```

Key design decisions:

- **Canonical schema.** Every upload is mapped to optional canonical fields
  (`order_id, date, product, category, customer_id, customer_name, quantity, unit_price, revenue, profit, discount, region, country, payment_method`).
  Code only reads canonical fields that are **mapped**; a metric whose inputs are missing is hidden with a reason ("Profit not available: no profit column mapped").
- **Column detection** = name synonyms + fuzzy match + dtype/value profiling (date parse rate, numeric ratio, cardinality) -> confidence score. Below threshold the UI shows a manual mapping step.
- **Never mutate the original.** Raw upload stored untouched; cleaning produces a derived frame plus a **cleaning log** (what, how many rows).
- **Session isolation.** Random `dataset_id` + session token (httpOnly cookie or header). Data stored per session in a temp dir (Parquet), with TTL cleanup. Routes: `/datasets/{id}/...`. A dataset id from another session returns 404.
- **Limits.** Max file size (e.g. 50 MB, configurable), allowed extensions `.csv .xlsx .xls`, row cap for preview, chunked/typed CSV read.
- **AI safety.** Gemini only receives **computed aggregates** (KPIs, top-N tables, trend summaries), never raw rows. Prompts forbid invented numbers. Any AI failure falls back to rule-based insights so the dashboard keeps working.
- **Natural-language analyst.** Gemini translates a question into a **whitelisted, structured query spec** (metric, group-by, filter, top-N, period) -> executed with pandas -> result shown as table/chart + explained. No free-form code execution.
- **Existing Amazon data** becomes the built-in "Demo dataset" going through the same pipeline, so old endpoints keep working (backward compatible).

## 5. Files that will change

| File | Change |
|---|---|
| `backend/main.py` | Keep existing routes; add `/datasets/*` routers; add `python-multipart` upload |
| `backend/ai_agent.py`, `agent_tools.py`, `sales_tools.py` | Keep for demo dataset; new `ai/` package handles dynamic datasets; reuse block format |
| `backend/evaluate_model.py` | Generalise into `ml/backtest.py` (keep script working) |
| `backend/requirements.txt` | Add: `python-multipart, openpyxl, xlrd, pyarrow, reportlab, statsmodels`; optional: `lightgbm, optuna` |
| `frontend/src/services/api.ts` | Add dataset-scoped calls; keep current ones |
| `frontend/src/routes/*` | Add `upload`, `preview`, `insights`, `reports`, `segments`, `anomalies`; refit existing pages to dataset-scoped data |
| `frontend/src/components/foresales/*` | New: `Dropzone`, `ColumnMapper`, `KpiGrid`, `FilterBar`, `Scene3D`; extend charts |
| `frontend/package.json` | Add `three`, `@react-three/fiber`, `@react-three/drei` (lazy-loaded) |
| `README.md` (new, root) | Setup, architecture, features |

New files only; existing working files are extended, not rewritten.

## 6. Potential breaking changes (and how they are avoided)

| Risk | Mitigation |
|---|---|
| `/sales/*`, `/forecast`, `/chat` used by current UI | Keep them; route them to the demo dataset |
| `scikit-learn` must stay 1.6.1 for the saved model | Pin stays; new models saved with their own metadata |
| New heavy dependencies (3D, statsmodels) | Lazy-load 3D; make `lightgbm/optuna` optional with graceful skip |
| Larger uploads slow the server | Size cap, typed chunked reading, cache profile results |
| CORS for new origins | Already env-driven (`CORS_ORIGINS`) |
| Windows file locking of temp dirs | Use per-session folders + explicit cleanup |

## 7. Step-by-step migration plan (each phase ends with tests + checklist tick)

| # | Phase | Output | Exit test |
|---|---|---|---|
| 0 | Approve plan, decide open questions (section 9) | - | - |
| 1 | **Dataset core**: upload, session store, preview, limits | `/datasets` POST/GET | upload CSV/xlsx/xls, bad file -> clear error, cross-session 404 |
| 2 | **Schema detection + manual mapping** | detection w/ confidence | 6 test datasets map correctly or ask user |
| 3 | **Quality report + cleaning log** | `/datasets/{id}/quality` | duplicates/missing/bad dates detected, original untouched |
| 4 | **Dynamic KPIs, charts API, filters** | `/datasets/{id}/kpis,charts` | missing columns -> metric hidden with reason |
| 5 | **Frontend**: upload, mapping, preview, dashboard, 3D hero | redesigned UI | UI checklist (doc 03) |
| 6 | **AI insights** (aggregates -> Gemini, fallback rules) | `/datasets/{id}/insights` | AI off -> still works; no invented numbers |
| 7 | **AI analyst** (query-spec -> pandas -> table/chart) | `/datasets/{id}/ask` | 8 sample questions answered from real calcs |
| 8 | **ML system**: auto model selection + stacking + anomalies + clustering (doc 02) | `/datasets/{id}/forecast,anomalies,segments` | model must beat baseline or fall back; insufficient history -> refuse |
| 9 | **Reports** PDF + Excel | `/datasets/{id}/report.{pdf,xlsx}` | numbers match dashboard |
| 10 | **Multi-dataset testing** (Amazon, retail, supermarket, e-commerce, custom names, dirty) | test suite | all pass, no Amazon column names in code |
| 11 | **README + docs finalise** | README.md | fresh-clone setup works |

## 8. Master checklist (tick as each is verified, not just built)

- [ ] Existing 33 tests still pass after every phase
- [ ] Existing endpoints return same shape as before
- [ ] No hardcoded Amazon column names in new code (`grep -ri "Amount\|Category\|Qty" backend/datasets backend/analytics`)
- [ ] Upload: csv, xlsx, xls, oversize, wrong type, empty file, corrupt file, 1M-row file
- [ ] Column detection tested on 6 datasets; low confidence triggers manual mapping
- [ ] Original upload never modified (hash before/after cleaning)
- [ ] KPI hidden + reason when inputs missing
- [ ] Session A cannot read session B's dataset
- [ ] Gemini receives only aggregates (log payload size/contents in test)
- [ ] AI down -> dashboard, KPIs, rule-based insights still work
- [ ] Forecast refused with a clear message when history is too short
- [ ] Actual vs predicted visually distinct everywhere
- [ ] PDF/Excel numbers equal dashboard numbers
- [ ] Secrets only in `.env`; `.env` ignored by git
- [ ] README up to date

## 9. Decisions I need from you before coding

1. **Stay on current frontend (TanStack Start/React)?** Recommended: yes. It is already React; a migration gives no benefit.
2. **Storage:** temp-folder Parquet per session (simple, recommended) vs SQLite/Postgres (needed only if you want accounts and saved projects).
3. **Max upload size** (default 50 MB OK?).
4. **3D scope:** hero scene + animated KPI/loader only (recommended), or deeper 3D charts (heavier, more work)?
5. **Optional ML deps** (`lightgbm`, `optuna`, `statsmodels`): OK to add?
6. **The stray root `agent_tools.py`:** may I compare it with the backend copy and propose removal?
