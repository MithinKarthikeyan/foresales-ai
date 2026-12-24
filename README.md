# ForeSales

An AI-powered sales analytics and forecasting web application. Upload any CSV or Excel sales file to get instant KPIs, interactive charts, anomaly checks, ML demand forecasts, and an AI assistant — or explore the built-in **Amazon** and **Favorita** demo datasets.

- **Live App:** https://mithinkarthikeyan-foresales-ai-frontend.foresales-mithin.workers.dev

## Features

- **Upload Any Sales File:** Drag and drop `.csv`, `.xlsx`, or `.xls` files with automatic column detection, data quality checks, and session isolation.
- **Interactive Dashboards:** Overview, Orders, Products, Regions, and Forecast views with filtering, CSV export, and dark/light themes.
- **ML Forecasting:**
  - **Uploaded Data:** Trains a custom forecast model on your uploaded file with prediction bands.
  - **Favorita Demo:** Multi-series stacked model (`LightGBM + ETS + Seasonal Naive`) across 1,688 days and 1,782 store-family series.
  - **Amazon Demo:** 90-day retail dataset powering Orders, Products, Regions, and rolling backtest metrics.
- **AI Sales Assistant:** Routes metric questions to verified Python analytics tools and uses Google Gemini for open-ended questions.
- **Authentication & Admin:** Salted `scrypt` password hashing, HMAC-SHA256 bearer tokens, rate limiting, and admin user approval/audit logs.

## Architecture

```mermaid
flowchart LR
    U["User Browser"] --> FE["Frontend (React + TanStack Router on Cloudflare Workers)"]
    FE -->|"REST API (JSON / File Upload)"| BE["Backend (FastAPI on Railway / Render)"]
    BE -->|"Auth & Audit"| DB[("SQLite (auth.db)")]
    BE -->|"Uploads & Models"| FS["Datasets & Joblib Models"]
    BE -->|"Analytics & ML"| ML["Pandas + Scikit-Learn + LightGBM + Statsmodels"]
    BE -->|"Open Questions"| AI["Google Gemini API"]
```

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.8, TanStack Router & Query, Tailwind CSS 4, Recharts, Three.js (`@react-three/fiber`) |
| **Backend** | Python 3.12, FastAPI 0.162, Uvicorn, Pydantic 2 |
| **Data & ML** | Pandas 3.1, NumPy, Scikit-Learn 1.6.1, LightGBM 4.7, Statsmodels 0.15, Optuna |
| **AI** | Google Gemini API |
| **Auth & Storage** | SQLite (`sqlite3`), HMAC-SHA256 tokens, `scrypt` passwords |
| **Hosting & CI** | Cloudflare Workers (frontend), Railway (backend), GitHub Actions |

## Folder Structure

```text
Foresales/
├── .github/workflows/ci.yml   # Automated backend & frontend checks
├── backend/
│   ├── main.py                # FastAPI app entrypoint & CORS/error middleware
│   ├── auth.py                # User accounts, tokens, rate limiting, admin API
│   ├── routers_datasets.py    # Upload, mapping, KPIs, charts, ML & report routes
│   ├── ai_agent.py            # Intent routing + Gemini assistant
│   ├── sales_data.py          # Amazon demo analytics loader
│   ├── favorita_api.py        # Favorita demo forecast routes
│   ├── store_api.py           # Orders, Products & Regions routes
│   ├── datasets/              # Schema detection, cleaning & session storage
│   ├── ml/                    # Forecasting, anomaly detection & segmentation
│   └── models/                # Trained .joblib models & metrics JSON cards
└── frontend/
    ├── src/routes/            # TanStack Router pages (Upload, Dashboard, Demo, etc.)
    ├── src/components/        # UI components, charts, Liquid Glass shell, 3D scenes
    ├── src/hooks/             # React Query hooks & workspace state
    └── src/services/          # Typed API client
```

## Local Setup

### 1. Backend

```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

### Environment Variables

Create a `.env` file (never commit real secrets):

| Variable | Purpose |
| :--- | :--- |
| `GOOGLE_API_KEY` | Google Gemini API key for the AI Assistant |
| `GOOGLE_MODEL` | Primary Gemini model name (optional) |
| `AUTH_REQUIRED` | Set `true` in production to require login on data routes |
| `AUTH_SECRET` | Secret key used to sign HMAC auth tokens |
| `ALLOW_REGISTRATION` | `true` to allow sign-ups, `false` to lock registration |
| `REQUIRE_APPROVAL` | `true` if new accounts need admin approval |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Initial admin account created at startup |
| `CORS_ORIGINS` | Allowed frontend origin(s) |
| `VITE_API_URL` | Backend URL used by the frontend |

## Running Tests

```bash
# Backend
cd backend && pytest

# Frontend
cd frontend && npx tsc --noEmit && npm test && npm run build
```
