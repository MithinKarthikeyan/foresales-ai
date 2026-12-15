from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
import json
import os
import joblib
import numpy as np
import pandas as pd

from fastapi import FastAPI, HTTPException, Query

# Extra allowed origins (e.g. a deployed frontend), comma-separated.
CORS_ORIGINS = [
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
] + [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]

app = FastAPI(
    title="ForeSales API",
    description="AI-Powered Sales Forecasting & Analytics Platform",
    version="1.0.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODEL_DIR = BASE_DIR / "models"

ELIGIBLE_FILE = DATA_DIR / "eligible_sales.csv"
DAILY_FILE = DATA_DIR / "daily_sales.csv"
MODEL_FILE = MODEL_DIR / "forecast_model.joblib"
FEATURE_FILE = MODEL_DIR / "feature_cols.json"
METRICS_FILE = MODEL_DIR / "metrics.json"


def load_sales_data():
    """Load and validate the exported sales data."""
    if not ELIGIBLE_FILE.exists() or not DAILY_FILE.exists():
        raise FileNotFoundError(
            "Place eligible_sales.csv and daily_sales.csv "
            "inside backend/data/."
        )

    eligible = pd.read_csv(ELIGIBLE_FILE)
    daily = pd.read_csv(DAILY_FILE)

    eligible.columns = eligible.columns.str.strip()
    daily.columns = daily.columns.str.strip()

    if "Amount" not in eligible.columns:
        raise ValueError(
            "eligible_sales.csv must contain an Amount column."
        )

    if not {"Date", "Sales"}.issubset(daily.columns):
        raise ValueError(
            "daily_sales.csv must contain Date and Sales columns."
        )

    eligible["Amount"] = pd.to_numeric(
        eligible["Amount"], errors="coerce"
    )
    daily["Sales"] = pd.to_numeric(
        daily["Sales"], errors="coerce"
    )
    daily["Date"] = pd.to_datetime(
        daily["Date"], errors="coerce"
    )

    eligible = eligible.dropna(subset=["Amount"])
    daily = (
        daily.dropna(subset=["Date", "Sales"])
        .sort_values("Date")
        .reset_index(drop=True)
    )

    if daily.empty:
        raise ValueError("No valid daily sales records found.")

    return eligible, daily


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
def sales_summary():
    try:
        eligible, daily = load_sales_data()
        best_day = daily.loc[daily["Sales"].idxmax()]

        return {
            "total_sales": round(
                float(eligible["Amount"].sum()), 2
            ),
            "eligible_rows": int(len(eligible)),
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
    days: int = Query(default=14, ge=1, le=30)
):
    """Generate recursive forecasts using the saved Random Forest."""
    try:
        _, daily = load_sales_data()
        model, feature_cols = load_forecast_model()

        history = daily["Sales"].astype(float).tolist()
        last_date = daily["Date"].max()

        if len(history) < 14:
            raise ValueError(
                "At least 14 days of historical sales are required."
            )

        forecasts = []

        for _ in range(days):
            next_date = last_date + pd.Timedelta(days=1)

            features = create_next_day_features(
                history, next_date
            )

            missing = [
                col for col in feature_cols
                if col not in features
            ]
            if missing:
                raise ValueError(
                    f"Model expects unsupported features: {missing}"
                )

            input_data = pd.DataFrame(
                [[features[col] for col in feature_cols]],
                columns=feature_cols,
            )

            prediction = float(model.predict(input_data)[0])
            prediction = max(0.0, prediction)

            forecasts.append({
                "date": next_date.strftime("%Y-%m-%d"),
                "predicted_sales": round(prediction, 2),
            })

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
            "note": (
                "Predictions are estimates, not actual sales. "
                "Forecasts use recursive predictions."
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
def sales_by_category():
    """Return total sales for each product category."""
    try:
        eligible, _ = load_sales_data()

        if "Category" not in eligible.columns:
            raise ValueError(
                "eligible_sales.csv must contain a Category column."
            )

        category_sales = (
            eligible.dropna(subset=["Category"])
            .groupby("Category")["Amount"]
            .sum()
            .sort_values(ascending=False)
        )

        return {
            "status": "success",
            "categories": [
                {
                    "category": str(category),
                    "sales": round(float(sales), 2),
                }
                for category, sales in category_sales.items()
            ],
        }

    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/sales/top-categories")
def top_categories():
    """Return the top five categories by sales."""
    result = sales_by_category()

    if result["status"] != "success":
        return result

    return {
        "status": "success",
        "top_categories": result["categories"][:5],
    }


@app.get("/sales/trends")
def sales_trends():
    """Return historical daily sales for charts."""
    try:
        _, daily = load_sales_data()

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
def model_metrics():
    """Return the saved model evaluation scores."""
    if not METRICS_FILE.exists():
        raise HTTPException(
            status_code=404,
            detail="metrics.json not found. Run evaluate_model.py in the backend folder.",
        )

    return json.loads(METRICS_FILE.read_text(encoding="utf-8"))


class ChatRequest(BaseModel):
    question: str


@app.post("/chat")
def chat(request: ChatRequest):
    try:
        from ai_agent import answer_sales_question

        result = answer_sales_question(request.question)

        return {
            "status": "success",
            "answer": result["answer"],
            "sections": result["sections"],
        }

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"AI assistant failed: {exc}",
        ) from exc