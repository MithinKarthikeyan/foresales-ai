from pydantic import BaseModel, Field
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pathlib import Path
import json
import logging
import os
import threading
import joblib
import numpy as np
import pandas as pd

from auth import admin_router, auth_guard, router as auth_router
from fastapi import Depends, FastAPI, HTTPException, Query, Request

import sales_data

log = logging.getLogger("foresales")


def _init_sentry() -> None:
    """Enable Sentry error monitoring when SENTRY_DSN is set."""
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        return
    try:
        import sentry_sdk
        sentry_sdk.init(dsn=dsn, traces_sample_rate=0.1)
    except ImportError:
        log.warning("SENTRY_DSN is set, but sentry-sdk is not installed.")


_init_sentry()

# Extra allowed origins (e.g. a deployed frontend), comma-separated.
CORS_ORIGINS = [
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
] + [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]

app = FastAPI(
    title="ForeSales API",
    description="AI-Powered Sales Forecasting & Analytics Platform",
    version="1.0.0",
    dependencies=[Depends(auth_guard)],     # no-op unless AUTH_REQUIRED=true (see auth.py)
)


def _error_response(exc: Exception) -> JSONResponse:
    log.exception("Unhandled error", exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})


@app.middleware("http")
async def json_errors(request: Request, call_next):
    """Turn any unhandled error into a JSON 500. This middleware sits inside CORSMiddleware (added
    below), so the error still carries the CORS headers and the browser shows the real message
    instead of "Failed to fetch"."""
    try:
        return await call_next(request)
    except Exception as exc:  # noqa: BLE001
        return _error_response(exc)


@app.exception_handler(Exception)
async def unhandled_exception(request: Request, exc: Exception):
    """Last resort, for errors raised outside the middleware above."""
    return _error_response(exc)


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Session-Id", "Accept"],
    expose_headers=["Content-Disposition"],
)

import favorita_api
from routers_datasets import router as datasets_router
from store_api import router as store_router

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(datasets_router)
app.include_router(store_router)


@app.on_event("startup")
def warm_store_cache():
    """Load the store views in the background so the first page view does not wait for the data."""
    import store_api

    threading.Thread(target=store_api.warm, name="store-warm", daemon=True).start()

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODEL_DIR = BASE_DIR / "models"

ELIGIBLE_FILE = sales_data.CSV_FILE
DAILY_FILE = DATA_DIR / "daily_sales.csv"
MODEL_FILE = MODEL_DIR / "forecast_model.joblib"
FEATURE_FILE = MODEL_DIR / "feature_cols.json"
METRICS_FILE = MODEL_DIR / "metrics.json"



DATASETS = ("amazon", "favorita")


def check_dataset(dataset: str | None) -> str:
    """Normalise ?dataset=. Default is amazon (the original behaviour)."""
    d = (dataset or "amazon").strip().lower()
    if d not in DATASETS:
        raise HTTPException(status_code=422, detail=f"Unknown dataset '{dataset}'. Choose one of: {', '.join(DATASETS)}.")
    return d


def favorita(fn, *args):
    """Run a favorita_api function and turn its errors into proper HTTP errors."""
    try:
        return fn(*args)
    except (favorita_api.Unavailable, favorita_api.NotFound) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


_daily_cache: dict = {}
_daily_lock = threading.Lock()


def load_daily():
    """Load and validate daily_sales.csv (a few KB; cached until the file changes). Read-only."""
    if not DAILY_FILE.exists():
        raise FileNotFoundError("Place daily_sales.csv inside backend/data/.")
    key = DAILY_FILE.stat().st_mtime
    with _daily_lock:
        if _daily_cache.get("key") != key:
            daily = pd.read_csv(DAILY_FILE)
            daily.columns = daily.columns.str.strip()
            if not {"Date", "Sales"}.issubset(daily.columns):
                raise ValueError("daily_sales.csv must contain Date and Sales columns.")
            daily["Sales"] = pd.to_numeric(daily["Sales"], errors="coerce")
            daily["Date"] = pd.to_datetime(daily["Date"], errors="coerce")
            daily = daily.dropna(subset=["Date", "Sales"]).sort_values("Date").reset_index(drop=True)
            if daily.empty:
                raise ValueError("No valid daily sales records found.")
            _daily_cache.update(key=key, daily=daily)
        return _daily_cache["daily"]


def load_sales_aggregates() -> dict:
    """Totals precomputed from eligible_sales.csv (see sales_data.py): no request reads the 65 MB CSV."""
    try:
        return sales_data.aggregates()
    except sales_data.DataMissing as exc:
        raise FileNotFoundError(str(exc)) from exc


@app.get("/")
def home():
    return {
        "message": "Welcome to ForeSales!",
        "status": "Backend is running",
    }


@app.get("/health")
def health_check():
    """Report whether the data and model files the API needs are present."""
    checks = {
        "daily_sales": DAILY_FILE.exists(),
        "forecast_model": MODEL_FILE.exists(),
        "feature_cols": FEATURE_FILE.exists(),
    }
    return {
        "status": "healthy" if all(checks.values()) else "degraded",
        "checks": checks,
    }


@app.get("/sales/summary")
def sales_summary(dataset: str = "amazon"):
    if check_dataset(dataset) == "favorita":
        return favorita(favorita_api.summary)
    try:
        agg = load_sales_aggregates()
        daily = load_daily()
        best_day = daily.loc[daily["Sales"].idxmax()]

        return {
            "total_sales": round(
                float(agg["total_sales"]), 2
            ),
            "eligible_rows": int(agg["eligible_rows"]),
            "average_daily_sales": round(
                float(daily["Sales"].mean()), 2
            ),
            "daily_records": int(len(daily)),
            "best_sales_day": {
                "date": best_day["Date"].strftime("%Y-%m-%d"),
                "sales": round(float(best_day["Sales"]), 2),
            },
            "status": "success",
        }
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(
            status_code=500, detail=str(exc)
        ) from exc


def load_forecast_model():
    """Load the saved model and its expected feature names."""
    if not MODEL_FILE.exists() or not FEATURE_FILE.exists():
        raise FileNotFoundError(
            "Place forecast_model.joblib and feature_cols.json "
            "inside backend/models/."
        )

    model = joblib.load(MODEL_FILE)

    with open(FEATURE_FILE, "r", encoding="utf-8") as file:
        feature_cols = json.load(file)

    return model, feature_cols


def load_forecast_band():
    """The 80% band ratios saved by evaluate_model.py, or None if not computed yet."""
    try:
        band = json.loads(METRICS_FILE.read_text(encoding="utf-8")).get("interval")
    except (OSError, ValueError):
        return None
    if not band or not {"lower_ratio", "upper_ratio", "level"} <= set(band):
        return None
    return band


def load_excluded_dates() -> dict:
    """Dates evaluate_model.py marked as incomplete (date -> reason). Empty if not evaluated yet."""
    try:
        rows = json.loads(METRICS_FILE.read_text(encoding="utf-8")).get("excluded_dates") or []
    except (OSError, ValueError):
        return {}
    return {r["date"]: r.get("reason", "excluded") for r in rows if isinstance(r, dict) and "date" in r}


def create_next_day_features(history, next_date):
    """Create features matching the original training pipeline."""
    if len(history) < 14:
        raise ValueError(
            "At least 14 days of historical sales are required."
        )

    return {
        "day_of_week": next_date.day_of_week,
        "day_of_month": next_date.day,
        "month": next_date.month,
        "lag_1": history[-1],
        "lag_7": history[-7],
        "lag_14": history[-14],
        "rolling_mean_7": float(np.mean(history[-7:])),
        "rolling_mean_14": float(np.mean(history[-14:])),
    }


@app.get("/forecast")
def forecast_sales(
    days: int = Query(default=14, ge=1, le=30),
    dataset: str = "amazon",
    store: int | None = None,
    family: str | None = None,
):
    """Forecast sales. dataset=amazon (default): recursive Random Forest on total daily sales.
    dataset=favorita: 16-day forecast with an 80% band for one store and product family."""
    if check_dataset(dataset) == "favorita":
        if store is None or not family:
            raise HTTPException(status_code=422, detail="dataset=favorita needs both store and family, e.g. ?dataset=favorita&store=1&family=GROCERY I")
        return favorita(favorita_api.forecast, store, family, days)
    if store is not None or family:
        raise HTTPException(status_code=422, detail="store and family only apply to dataset=favorita.")
    full = amazon_forecast_30()
    rows = full["forecast"][:days]
    return {
        **full,
        "forecast_days": days,
        "forecast": rows,
        "total_predicted_sales": round(sum(row["predicted_sales"] for row in rows), 2),
    }


# The Amazon forecast is recursive and deterministic: day k depends only on the history and days 1..k-1,
# so a shorter forecast is the start of the 30-day one. The 30-day result is saved in FORECAST_CACHE_FILE
# (python build_cache.py) so a server never has to import scikit-learn (~60 MB) just to answer /forecast.
# It is used only while its inputs are byte-for-byte the files below; otherwise the forecast runs live.
FORECAST_CACHE_FILE = MODEL_DIR / "forecast_cache.json"
FORECAST_MAX_DAYS = 30
_forecast_memo: dict = {}
_forecast_lock = threading.Lock()


def forecast_inputs_key() -> str:
    import hashlib

    h = hashlib.sha1(f"v1:{FORECAST_MAX_DAYS}".encode())
    for path in (DAILY_FILE, MODEL_FILE, FEATURE_FILE, METRICS_FILE):
        h.update(path.read_bytes() if path.exists() else b"<missing>")
        h.update(b"\0")
    return h.hexdigest()


def amazon_forecast_30() -> dict:
    key = forecast_inputs_key()
    with _forecast_lock:
        if _forecast_memo.get("key") != key:
            try:
                saved = json.loads(FORECAST_CACHE_FILE.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                saved = {}
            result = saved.get("result") if saved.get("inputs") == key else None
            _forecast_memo.update(key=key, result=result or compute_amazon_forecast(FORECAST_MAX_DAYS))
        return _forecast_memo["result"]


def write_forecast_cache() -> None:
    """Save the 30-day forecast for the current data, model and metrics (run by build_cache.py)."""
    key = forecast_inputs_key()
    payload = {"inputs": key, "result": compute_amazon_forecast(FORECAST_MAX_DAYS)}
    FORECAST_CACHE_FILE.write_text(json.dumps(payload, indent=1), encoding="utf-8")
    _forecast_memo.clear()


def compute_amazon_forecast(days: int) -> dict:
    """Run the saved Random Forest recursively for `days` days (loads scikit-learn)."""
    try:
        daily = load_daily()
        model, feature_cols = load_forecast_model()

        history = daily["Sales"].astype(float).tolist()
        dates = daily["Date"].tolist()
        band = load_forecast_band()

        # A partial last day (e.g. 2022-06-29, only part of its orders) would drag every lag
        # feature down. Its sales are replaced by the model's own estimate for that day, and
        # the forecast starts the day after it, as before.
        excluded = load_excluded_dates()
        partial_days = []
        while dates and dates[-1].strftime("%Y-%m-%d") in excluded:
            partial_days.insert(0, (dates.pop(), history.pop()))
        if len(history) < 14:
            raise ValueError(
                "At least 14 days of historical sales are required."
            )

        def predict_day(day):
            features = create_next_day_features(history, day)
            missing = [col for col in feature_cols if col not in features]
            if missing:
                raise ValueError(f"Model expects unsupported features: {missing}")
            input_data = pd.DataFrame([[features[col] for col in feature_cols]], columns=feature_cols)
            return max(0.0, float(model.predict(input_data)[0]))

        replaced = []
        for day, actual in partial_days:
            estimate = predict_day(day)
            replaced.append({"date": day.strftime("%Y-%m-%d"), "partial_actual": round(actual, 2),
                             "model_estimate": round(estimate, 2), "reason": excluded[day.strftime("%Y-%m-%d")]})
            history.append(estimate)
            dates.append(day)
        last_date = dates[-1]
        history_end = last_date.strftime("%Y-%m-%d")

        forecasts = []

        for _ in range(days):
            next_date = last_date + pd.Timedelta(days=1)

            prediction = predict_day(next_date)

            row = {
                "date": next_date.strftime("%Y-%m-%d"),
                "predicted_sales": round(prediction, 2),
            }
            if band:
                row["lower"] = round(prediction * band["lower_ratio"], 2)
                row["upper"] = round(prediction * band["upper_ratio"], 2)
            forecasts.append(row)

            # Use each prediction as history for the next day.
            history.append(prediction)
            last_date = next_date

        return {
            "status": "success",
            "forecast_days": days,
            "forecast": forecasts,
            "total_predicted_sales": round(
                sum(row["predicted_sales"] for row in forecasts),
                2,
            ),
            "interval": (
                {k: band[k] for k in ("level", "method", "misses_used", "backtest_coverage") if k in band}
                if band else None
            ),
            "history_end": history_end,
            "replaced_partial_days": replaced,
            "note": (
                "Predictions are estimates, not actual sales. "
                "Forecasts use recursive predictions."
                + (" The partial last day was replaced by the model's estimate before forecasting." if replaced else "")
                + (f" lower/upper give a {band['level']:.0%} band from backtest misses." if band else "")
            ),
        }

    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(
            status_code=500, detail=str(exc)
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Forecast failed: {exc}",
        ) from exc

@app.get("/sales/categories")
def sales_by_category(dataset: str = "amazon"):
    """Return total sales for each product category (for favorita: each product family)."""
    if check_dataset(dataset) == "favorita":
        return favorita(favorita_api.categories)
    try:
        totals = load_sales_aggregates()["category_totals"]   # already sorted, largest first

        return {
            "status": "success",
            "categories": [
                {
                    "category": str(row["category"]),
                    "sales": round(float(row["sales"]), 2),
                }
                for row in totals
            ],
        }

    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/sales/top-categories")
def top_categories(dataset: str = "amazon"):
    """Return the top five categories by sales."""
    result = sales_by_category(dataset)

    if result["status"] != "success":
        return result

    return {
        "status": "success",
        "top_categories": result["categories"][:5],
    }


@app.get("/sales/category-weekly")
def sales_category_weekly(dataset: str = "amazon", top: int = 6):
    """Weekly sales per category (weeks start on Monday). Powers the 3D sales terrain.
    Only the `top` categories by revenue are returned; the rest are left out, not merged."""
    if not 1 <= top <= 12:
        raise HTTPException(status_code=422, detail="top must be between 1 and 12.")
    if check_dataset(dataset) == "favorita":
        return favorita(favorita_api.category_weekly, top)
    try:
        daily = load_daily()
        df = pd.DataFrame(
            [(c, d, v) for c, by_day in load_sales_aggregates()["category_daily"].items() for d, v in by_day.items()],
            columns=["Category", "Date", "Amount"],
        )
        df["Date"] = pd.to_datetime(df["Date"])
        last_day = daily["Date"].max()
        df = df[df["Date"] <= last_day]          # same cut-off as the daily series (drops the partial last day)
        df["week"] = df["Date"].dt.to_period("W-SUN").dt.start_time
        keep = df.groupby("Category")["Amount"].sum().sort_values(ascending=False).head(top).index
        piv = df[df["Category"].isin(keep)].pivot_table(index="Category", columns="week", values="Amount", aggfunc="sum", fill_value=0.0)
        piv = piv.loc[list(keep)]
        weeks = [w.strftime("%Y-%m-%d") for w in piv.columns]
        # a week is "full" when all 7 days fall inside the data; flag the edges so charts can show them honestly
        first_day = daily["Date"].min()
        full = [bool(w >= first_day and w + pd.Timedelta(days=6) <= last_day) for w in piv.columns]
        return {
            "status": "success",
            "weeks": weeks,
            "complete_week": full,
            "categories": [{"category": str(c), "sales": [round(float(v), 2) for v in piv.loc[c].tolist()]} for c in piv.index],
        }
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/sales/trends")
def sales_trends(dataset: str = "amazon"):
    """Return historical daily sales for charts."""
    if check_dataset(dataset) == "favorita":
        return favorita(favorita_api.trends)
    try:
        daily = load_daily()

        trends = daily.sort_values("Date")

        return {
            "status": "success",
            "records": [
                {
                    "date": row["Date"].strftime("%Y-%m-%d"),
                    "sales": round(float(row["Sales"]), 2),
                }
                for _, row in trends.iterrows()
            ],
        }

    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/model/metrics")
def model_metrics(dataset: str = "amazon"):
    """Return the saved model evaluation scores."""
    if check_dataset(dataset) == "favorita":
        return favorita(favorita_api.leaderboard)
    if not METRICS_FILE.exists():
        raise HTTPException(
            status_code=404,
            detail="metrics.json not found. Run evaluate_model.py in the backend folder.",
        )

    return json.loads(METRICS_FILE.read_text(encoding="utf-8"))


AMAZON_LABELS = {
    "model": "Random forest (saved model)", "same_weekday_last_week": "Same weekday last week",
    "last_value": "Last value", "average_last_7": "Average of last 7 days",
}


def amazon_metrics() -> dict:
    if not METRICS_FILE.exists():
        raise HTTPException(status_code=404, detail="metrics.json not found. Run evaluate_model.py in the backend folder.")
    return json.loads(METRICS_FILE.read_text(encoding="utf-8"))


@app.get("/model/card")
def model_card(dataset: str = "amazon"):
    """The model card: how the model was built, validated and how well it scored."""
    if check_dataset(dataset) == "favorita":
        return {"dataset": "favorita", **favorita(favorita_api.card)}
    m = amazon_metrics()
    features = json.loads(FEATURE_FILE.read_text(encoding="utf-8")) if FEATURE_FILE.exists() else None
    return {"dataset": "amazon", "model": m.get("model"), "features": features, "horizon_days": m.get("horizon_days"), "evaluation": m}


@app.get("/model/leaderboard")
def model_leaderboard(dataset: str = "amazon"):
    """Models ranked on the backtest, best first."""
    if check_dataset(dataset) == "favorita":
        return favorita(favorita_api.leaderboard)
    m = amazon_metrics()
    rows = [dict(model=k, label=AMAZON_LABELS.get(k, k), mae=v.get("mae"), rmse=v.get("rmse"), mape=v.get("mape"), chosen=(k == "model"))
            for k, v in (m.get("summary") or {}).items()]
    rows.sort(key=lambda r: (r["mae"] is None, r["mae"]))
    return {"dataset": "amazon", "metric": "MAE / RMSE in sales currency, MAPE in % (lower is better)", "method": m.get("method"), "leaderboard": rows}


@app.get("/favorita/series")
def favorita_series():
    """Stores and product families, for dropdowns."""
    return favorita(favorita_api.series_lists)


@app.get("/favorita/drivers")
def favorita_drivers():
    """Sales lift on promotion days and on holidays versus normal days, per product family."""
    return favorita(favorita_api.drivers)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


@app.post("/chat")
def chat(request: ChatRequest):
    q = request.question.strip()
    if not q:
        raise HTTPException(status_code=422, detail="Please type a question.")
    try:
        from ai_agent import answer_sales_question

        result = answer_sales_question(q)

        return {
            "status": "success",
            "answer": result["answer"],
            "sections": result["sections"],
        }

    except Exception as exc:
        log.exception("Chat endpoint failed", exc_info=exc)
        raise HTTPException(
            status_code=500,
            detail="AI assistant is currently unavailable.",
        ) from exc