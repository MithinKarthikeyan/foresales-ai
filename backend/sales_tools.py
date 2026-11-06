
from pathlib import Path
import pandas as pd

# Locate the dataset relative to this file
DATA_FILE = Path(__file__).resolve().parent / "data" / "eligible_sales.csv"


_cache = {"mtime": None, "df": None}


def load_sales():
    """Load the eligible Amazon sales records (cached until the file changes)."""
    mtime = DATA_FILE.stat().st_mtime

    if _cache["mtime"] != mtime:
        _cache["df"] = pd.read_csv(DATA_FILE, low_memory=False)
        _cache["mtime"] = mtime

    # Return a copy so callers can add columns safely.
    return _cache["df"].copy()


def total_sales():
    """Calculate total revenue, unique orders and line items (rows)."""
    df = load_sales()

    return {
        "total_sales": round(float(df["Amount"].sum()), 2),
        "total_orders": int(df["Order ID"].nunique()),
        "total_line_items": int(len(df)),
    }


def category_sales():
    """Calculate revenue for each product category."""
    df = load_sales()

    result = (
        df.groupby("Category")["Amount"]
        .sum()
        .sort_values(ascending=False)
    )

    return {
        str(category): round(float(amount), 2)
        for category, amount in result.items()
    }


def category_breakdown():
    """Revenue, orders, units, share and rank for each category."""
    df = load_sales()
    total = float(df["Amount"].sum())

    grouped = (
        df.groupby("Category")
        .agg(sales=("Amount", "sum"), orders=("Order ID", "nunique"), units=("Qty", "sum"))
        .sort_values("sales", ascending=False)
    )

    return [
        {
            "rank": rank,
            "category": str(category),
            "sales": round(float(row["sales"]), 2),
            "orders": int(row["orders"]),
            "units": int(row["units"]),
            "share": round(float(row["sales"]) / total * 100, 2) if total else 0.0,
        }
        for rank, (category, row) in enumerate(grouped.iterrows(), start=1)
    ]


def date_range():
    """Return the first and last dates in the dataset."""
    df = load_sales()
    dates = pd.to_datetime(df["Date"], errors="coerce").dropna()

    return {
        "start": dates.min().strftime("%Y-%m-%d"),
        "end": dates.max().strftime("%Y-%m-%d"),
        "days": int(dates.dt.normalize().nunique()),
    }


def best_sales_day():
    """Find the historical day with the highest recorded sales."""
    df = load_sales()
    df["Date"] = pd.to_datetime(df["Date"], errors="coerce")

    daily = df.groupby("Date")["Amount"].sum()
    best_date = daily.idxmax()

    return {
        "date": best_date.strftime("%Y-%m-%d"),
        "sales": round(float(daily.max()), 2)
    }


def average_daily_sales():
    """Calculate average sales per historical day."""
    df = load_sales()
    df["Date"] = pd.to_datetime(df["Date"], errors="coerce")
    daily = df.dropna(subset=["Date"]).groupby("Date")["Amount"].sum()

    if daily.empty:
        return {"average_daily_sales": 0.0}

    return {
        "average_daily_sales": round(float(daily.mean()), 2)
    }


def worst_sales_day():
    """Find the historical day with the lowest recorded sales."""
    df = load_sales()
    df["Date"] = pd.to_datetime(df["Date"], errors="coerce")
    daily = df.dropna(subset=["Date"]).groupby("Date")["Amount"].sum()

    if daily.empty:
        return {"date": None, "sales": 0.0}

    worst_date = daily.idxmin()

    return {
        "date": worst_date.strftime("%Y-%m-%d"),
        "sales": round(float(daily.min()), 2)
    }


def sales_summary():
    """Return a combined historical sales summary."""
    totals = total_sales()
    average = average_daily_sales()

    return {
        **totals,
        **average,
        "date_range": date_range(),
        "best_sales_day": best_sales_day(),
        "worst_sales_day": worst_sales_day()
    }


def forecast_sales(days=14):
    """Get sales forecasts from the existing ForeSales API."""
    import urllib.error
    import json
    from urllib.request import urlopen

    if not 1 <= days <= 30:
        raise ValueError("Forecast days must be between 1 and 30.")

    url = f"http://127.0.0.1:8000/forecast?days={days}"

    try:
        with urlopen(url, timeout=60) as response:
            result = json.loads(response.read().decode("utf-8"))
            return result
    except urllib.error.URLError as exc:
        raise RuntimeError(
            "Could not connect to ForeSales API. "
            "Start the backend using Uvicorn first."
        ) from exc

if __name__ == "__main__":
    print("Total sales:", total_sales())
    print("Category sales:", category_sales())
    print("Best historical sales day:", best_sales_day())

