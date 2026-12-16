"""Clean data pipeline for the Kaggle "Favorita Store Sales" competition.

Inputs  (backend/data/external/): train.csv, stores.csv, oil.csv, holidays_events.csv
        (transactions.csv is accepted but not needed for this table)
Output  (backend/data/processed/favorita.parquet): one row per store x family x day.

Run:  python -m ml.favorita [--data-dir DIR] [--out FILE]

Design notes
- Memory: ~3M rows. Narrow dtypes (category / int16 / float32 / int8) keep it far below 1 GB.
- Holiday flags are built on a small (date x store) calendar and then joined, instead of
  matching holidays row by row on the 3M-row table.
- Missing dates are filled with 0 sales and flagged (`was_missing`) so they can be told
  apart from real zeros.
- 25 December is kept (sales 0: stores are closed) but marked `scored = False`. Use
  `scoring_frame()` for training/evaluation so those days never affect any score.
"""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd

BACKEND = Path(__file__).resolve().parent.parent
DEFAULT_DIR = BACKEND / "data" / "external"
DEFAULT_OUT = BACKEND / "data" / "processed" / "favorita.parquet"

TRAIN_DTYPES = {"store_nbr": "int16", "family": "category", "sales": "float32", "onpromotion": "int16"}
# Holiday-like types. "Work Day" (a normal working day) and "Event" (e.g. Black Friday) are NOT holidays.
HOLIDAY_TYPES = {"Holiday", "Transfer", "Bridge", "Additional"}
KEYS = ["store_nbr", "family"]


# ------------------------------------------------------------------ loading
def load_train(path) -> pd.DataFrame:
    return pd.read_csv(path, usecols=["date", "store_nbr", "family", "sales", "onpromotion"],
                       dtype=TRAIN_DTYPES, parse_dates=["date"])


def load_stores(path) -> pd.DataFrame:
    s = pd.read_csv(path, dtype={"store_nbr": "int16", "city": "category", "state": "category", "type": "category", "cluster": "int16"})
    return s.rename(columns={"type": "store_type"})[["store_nbr", "city", "state", "store_type", "cluster"]]


def load_oil(path) -> pd.DataFrame:
    return pd.read_csv(path, parse_dates=["date"], dtype={"dcoilwtico": "float32"}).rename(columns={"dcoilwtico": "oil_price"})


def load_holidays(path) -> pd.DataFrame:
    return pd.read_csv(path, parse_dates=["date"])


# ----------------------------------------------------------------- cleaning
def fill_oil(oil: pd.DataFrame, dates: pd.DatetimeIndex) -> pd.DataFrame:
    """One oil price per calendar day: forward-fill gaps (weekends, holidays).
    Days before the first quote are back-filled with that first price."""
    s = oil.drop_duplicates("date").set_index("date")["oil_price"].reindex(dates)
    s = s.ffill().bfill()
    return s.rename_axis("date").reset_index().astype({"oil_price": "float32"})


def clean_holidays(h: pd.DataFrame) -> pd.DataFrame:
    """Keep real days off only.

    A holiday moved to another day has transferred=True on its ORIGINAL date (people worked
    that day) and a type="Transfer" row on the date it was actually celebrated. So: drop
    transferred rows, keep Transfer rows."""
    h = h.copy()
    h["date"] = pd.to_datetime(h["date"])
    transferred = h["transferred"].astype(str).str.strip().str.lower().eq("true")
    return h[~transferred & h["type"].isin(HOLIDAY_TYPES)]


def holiday_calendar(dates: pd.DatetimeIndex, stores: pd.DataFrame, holidays: pd.DataFrame) -> pd.DataFrame:
    """(date, store_nbr) -> holiday flags.
    National holidays apply to every store, regional ones to stores in that state,
    local ones to stores in that city."""
    h = clean_holidays(holidays)
    cal = pd.MultiIndex.from_product([dates, stores["store_nbr"].to_numpy()], names=["date", "store_nbr"]).to_frame(index=False)
    cal = cal.merge(stores[["store_nbr", "city", "state"]], on="store_nbr", how="left")
    cal["city"] = cal["city"].astype("string")
    cal["state"] = cal["state"].astype("string")

    nat = pd.DatetimeIndex(h.loc[h["locale"] == "National", "date"].unique())
    cal["holiday_national"] = cal["date"].isin(nat).astype("int8")

    def flag(locale, col):
        keys = h.loc[h["locale"] == locale, ["date", "locale_name"]].drop_duplicates()
        idx = pd.MultiIndex.from_frame(keys.astype({"locale_name": "string"}))
        return pd.MultiIndex.from_frame(cal[["date", col]]).isin(idx).astype("int8")

    cal["holiday_regional"] = flag("Regional", "state")
    cal["holiday_local"] = flag("Local", "city")
    cal["is_holiday"] = cal[["holiday_national", "holiday_regional", "holiday_local"]].max(axis=1).astype("int8")
    return cal[["date", "store_nbr", "holiday_national", "holiday_regional", "holiday_local", "is_holiday"]]


def fill_missing_dates(df: pd.DataFrame) -> pd.DataFrame:
    """Give every store x family series a row for every calendar day between the first and last
    date. Added rows get sales = 0 and onpromotion = 0 and `was_missing = True`."""
    dates = pd.DataFrame({"date": pd.date_range(df["date"].min(), df["date"].max(), freq="D")})
    series = df[KEYS].drop_duplicates()
    grid = series.merge(dates, how="cross")
    out = grid.merge(df, on=KEYS + ["date"], how="left")
    out["was_missing"] = out["sales"].isna()
    out["sales"] = out["sales"].fillna(0).astype("float32")
    out["onpromotion"] = out["onpromotion"].fillna(0).astype("int16")
    return out


def mark_scoring(df: pd.DataFrame) -> pd.DataFrame:
    """25 December: stores are closed, so it must never count towards a score."""
    df = df.copy()
    df["scored"] = ~((df["date"].dt.month == 12) & (df["date"].dt.day == 25))
    return df


def scoring_frame(df: pd.DataFrame) -> pd.DataFrame:
    return df[df["scored"]]


def finalize(df: pd.DataFrame) -> pd.DataFrame:
    for c in ("family", "city", "state", "store_type"):
        if c in df:
            df[c] = df[c].astype("category")
    for c, t in {"store_nbr": "int16", "cluster": "int16", "onpromotion": "int16", "sales": "float32", "oil_price": "float32"}.items():
        if c in df:
            df[c] = df[c].astype(t)
    return df.sort_values(KEYS + ["date"]).reset_index(drop=True)


# ----------------------------------------------------------------- pipeline
def assemble(train: pd.DataFrame, stores: pd.DataFrame, oil: pd.DataFrame, holidays: pd.DataFrame) -> pd.DataFrame:
    df = fill_missing_dates(train)
    dates = pd.DatetimeIndex(sorted(df["date"].unique()))
    df = df.merge(stores, on="store_nbr", how="left")
    df = df.merge(fill_oil(oil, dates), on="date", how="left")
    df = df.merge(holiday_calendar(dates, stores, holidays), on=["date", "store_nbr"], how="left")
    for c in ("holiday_national", "holiday_regional", "holiday_local", "is_holiday"):
        df[c] = df[c].fillna(0).astype("int8")
    return finalize(mark_scoring(df))


def summarize(df: pd.DataFrame) -> dict:
    s = scoring_frame(df)
    per_year = s.groupby(s["date"].dt.year)["sales"].sum()
    return dict(
        first_date=str(df["date"].min().date()), last_date=str(df["date"].max().date()),
        days=int(df["date"].nunique()), series=int(df.groupby(KEYS, observed=True).ngroups),
        rows=int(len(df)), pct_zero_sales=float((s["sales"] == 0).mean() * 100),
        pct_filled_rows=float(df["was_missing"].mean() * 100),
        dec25_rows_excluded=int((~df["scored"]).sum()),
        total_sales_per_year={int(y): float(v) for y, v in per_year.items()},
    )


def print_summary(info: dict) -> None:
    print(f"Date range     : {info['first_date']} to {info['last_date']} ({info['days']:,} days)")
    print(f"Series         : {info['series']:,} (store x family)")
    print(f"Rows           : {info['rows']:,}  ({info['pct_filled_rows']:.3f}% were missing dates filled with 0)")
    print(f"Zero sales     : {info['pct_zero_sales']:.2f}% of scored rows")
    print(f"Excluded       : {info['dec25_rows_excluded']:,} rows on 25 December (not scored)")
    print("Total sales per year (scored rows):")
    for y, v in info["total_sales_per_year"].items():
        print(f"  {y}: {v:,.0f}")


def build(data_dir=DEFAULT_DIR, out=DEFAULT_OUT) -> pd.DataFrame:
    d = Path(data_dir)
    missing = [f for f in ("train.csv", "stores.csv", "oil.csv", "holidays_events.csv") if not (d / f).exists()]
    if missing:
        raise FileNotFoundError(f"Missing in {d}: {', '.join(missing)}. Download the Kaggle 'Store Sales - Time Series Forecasting' files there.")
    df = assemble(load_train(d / "train.csv"), load_stores(d / "stores.csv"), load_oil(d / "oil.csv"), load_holidays(d / "holidays_events.csv"))
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(out, index=False)
    print_summary(summarize(df))
    print(f"Saved {out}  ({out.stat().st_size / 1e6:.1f} MB, in-memory {df.memory_usage(deep=True).sum() / 1e6:.0f} MB)")
    return df


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--data-dir", default=str(DEFAULT_DIR))
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    a = ap.parse_args()
    build(a.data_dir, a.out)
