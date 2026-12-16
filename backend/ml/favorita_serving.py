"""Pre-compute everything the API serves for the Favorita dataset.

    python -m ml.favorita_serving        (run after ml.train_favorita / ml.tune_favorita)

Writes models/favorita_serving.joblib containing:
  * 16-day forecasts + 80% band for every store x family, starting the day after the last known day
  * the last 90 days of actual sales per series (for charts)
  * promotion / holiday sales lift per family, summary numbers, daily totals, family totals

Forecasting the future needs inputs that are known in advance: promotions come from Kaggle's test.csv
(which lists them for the 16 future days), holidays from holidays_events.csv, calendar from the date.
Sales-based features only use days up to the last known day, so nothing is guessed.
"""
import argparse
import json
import time
from dataclasses import replace
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from . import favorita as fav
from . import favorita_analysis as fa_
from . import favorita_features as ff
from . import train_favorita as tf

H = ff.HORIZON
EXTERNAL = fav.DEFAULT_DIR
SERVING_FILE = tf.MODELS_DIR / "favorita_serving.joblib"
HISTORY_DAYS = 90


# ---------------------------------------------------------------- future inputs
def extend_panel(p: ff.Panel, test: pd.DataFrame, stores: pd.DataFrame, holidays: pd.DataFrame) -> ff.Panel:
    """Append the H future days. Future sales are placeholders (0): no feature reads them, because every
    sales feature for a target day looks back at least 16 days."""
    test = test.assign(date=pd.to_datetime(test["date"]))
    fdates = pd.DatetimeIndex(sorted(test["date"].unique()))
    if len(fdates) != H or fdates[0] != p.dates[-1] + pd.Timedelta(days=1) or (fdates[1:] - fdates[:-1] != pd.Timedelta(days=1)).any():
        raise ValueError(f"test.csv must hold {H} consecutive days starting the day after {p.dates[-1].date()}.")
    idx = pd.MultiIndex.from_frame(p.keys[["store_nbr", "family"]].astype({"store_nbr": "int64"}))
    promo = test.pivot_table(index=["store_nbr", "family"], columns="date", values="onpromotion", aggfunc="first").reindex(idx)
    if promo.isna().any().any():
        raise ValueError("test.csv does not cover every store x family series.")
    cal = fav.holiday_calendar(fdates, stores, holidays)
    store_ids = p.keys["store_nbr"].to_numpy()

    def hol(col):
        m = cal.pivot(index="store_nbr", columns="date", values=col).reindex(store_ids).to_numpy()
        return np.nan_to_num(m).astype(np.int8)

    n = p.shape[0]
    cat = lambda a, b: np.concatenate([a, b], axis=-1)
    return replace(
        p, dates=p.dates.append(fdates), sales=cat(p.sales, np.zeros((n, H), np.float32)), promo=cat(p.promo, promo.to_numpy().astype(np.float32)),
        oil=cat(p.oil, np.full(H, p.oil[-1], np.float32)), hol_national=cat(p.hol_national, hol("holiday_national")),
        hol_regional=cat(p.hol_regional, hol("holiday_regional")), hol_local=cat(p.hol_local, hol("holiday_local")),
        scored_day=cat(p.scored_day, np.ones(H, bool)))


def forecast_future(ext: ff.Panel, art: dict, threads: int = 4):
    """Forecast the H days after the last real day. Returns (pred_log (n,H), future_dates, chosen_name)."""
    T = ext.shape[1] - H - 1                    # index of the last real day
    F = ff.build_features(ext)
    L = np.log1p(ext.sales)
    base = tf.baseline_preds(L, ext.sales, T)
    preds = dict(base)
    chosen = art["chosen"]
    if chosen in ("lightgbm", "stack", "simple_average"):
        X, _, _ = ff.assemble(ext, F, T + 1, T + 1 + H)
        preds["lightgbm"] = np.clip(art["booster"].predict(X, num_iteration=art["best_iteration"]).reshape(ext.shape[0], H), 0, None)
    if chosen in ("ets", "stack", "simple_average"):
        preds["ets"], _ = tf.ets_preds(L, ext.sales, T, base["seasonal_naive"])
    if chosen == "stack":
        pred = tf.blend(preds, np.asarray(art["blend_weights"]))
    elif chosen == "simple_average":
        pred = tf.blend(preds, np.full(len(tf.BASE_NAMES), 1 / len(tf.BASE_NAMES)))
    else:
        pred = preds[chosen]
    return np.clip(pred, 0, None), ext.dates[T + 1:], chosen


# ------------------------------------------------------------------- drivers
def lift_by_family(df: pd.DataFrame, flag: pd.Series, label: str) -> pd.DataFrame:
    """Sales lift on flagged days vs normal days, controlling for store, family and calendar month.

    For every (store, family, month) that has both kinds of days, the expected sales on flagged days is
    (number of flagged days) x (that series' normal-day average in the same month). Lift per family =
    actual flagged-day sales / expected - 1. Descriptive, not causal."""
    d = df.assign(_f=flag.to_numpy(), _ym=df["date"].dt.year * 100 + df["date"].dt.month)
    g = d.groupby(["store_nbr", "family", "_ym", "_f"], observed=True)["sales"].agg(["sum", "count"]).unstack("_f")
    for c in (("sum", True), ("sum", False), ("count", True), ("count", False)):
        if c not in g.columns:
            g[c] = 0.0
    g = g.fillna(0)
    ok = (g[("count", True)] > 0) & (g[("count", False)] > 0) & (g[("sum", False)] > 0)
    g = g[ok]
    t = pd.DataFrame({
        "expected": g[("count", True)] * g[("sum", False)] / g[("count", False)],
        "actual": g[("sum", True)],
        "days": g[("count", True)],
    }).reset_index()
    by = t.groupby("family", observed=True).agg(actual=("actual", "sum"), expected=("expected", "sum"), days=("days", "sum"))
    out = pd.DataFrame({f"{label}_lift_pct": (by["actual"] / by["expected"] - 1) * 100, f"{label}_days": by["days"].astype(int)})
    return out


def compute_drivers(df: pd.DataFrame) -> dict:
    """df needs: date, store_nbr, family, sales, onpromotion, is_holiday, scored."""
    d = df[df["scored"]]
    promo_start = d.loc[d["onpromotion"] > 0, "date"].min()
    dp = d[d["date"] >= promo_start]                 # before this date promotions were not recorded at all
    promo = lift_by_family(dp, dp["onpromotion"] > 0, "promo")
    hol = lift_by_family(d, d["is_holiday"] > 0, "holiday")
    both = promo.join(hol, how="outer")
    fam = both.reset_index().rename(columns={"index": "family"}).astype({"family": str})
    rows = []
    for r in fam.to_dict("records"):
        rows.append({k: (None if isinstance(v, float) and np.isnan(v) else (round(v, 2) if isinstance(v, float) else v)) for k, v in r.items()})
    rows.sort(key=lambda r: -(r.get("promo_lift_pct") or -1e9))
    return dict(
        families=rows, promo_data_starts=str(promo_start.date()),
        method="Lift = actual sales on flagged days / expected sales - 1, where expected uses the same store-family's normal-day average in the same calendar month. "
               "'Promotion day' = onpromotion > 0 (only from the date promotions start being recorded). 'Holiday' = national, regional or local holiday for that store. 25 December excluded. "
               "Descriptive, not causal: promotions are chosen by the retailer, so part of the lift may be selection.")


# -------------------------------------------------------------------- build
def build_serving(model_path=None, report_path=None, parquet=None, external=EXTERNAL, out=SERVING_FILE, threads=4) -> dict:
    model_path = Path(model_path or tf.MODELS_DIR / "favorita_model.joblib")
    report_path = Path(report_path or tf.MODELS_DIR / "favorita_report.json")
    art = joblib.load(model_path)
    band = art.get("band")
    if band is None and report_path.exists():
        band = json.loads(report_path.read_text(encoding="utf-8")).get("prediction_band")
    if not band:
        raise FileNotFoundError("No prediction band found. Run python -m ml.tune_favorita first (it calibrates the 80% band).")

    t0 = time.time()
    parquet = Path(parquet or tf.DATA)
    p = ff.load_panel(parquet)
    ext = extend_panel(p, pd.read_csv(Path(external) / "test.csv"), fav.load_stores(Path(external) / "stores.csv"), fav.load_holidays(Path(external) / "holidays_events.csv"))
    pred_log, fdates, chosen = forecast_future(ext, art, threads)
    q_lo, q_hi = np.asarray(band["q_lo"]), np.asarray(band["q_hi"])
    lo_log, hi_log = fa_.apply_band(pred_log, q_lo, q_hi)
    to_sales = lambda x: np.clip(np.expm1(x), 0, None).astype(np.float32)
    pred, lower, upper = to_sales(pred_log), to_sales(lo_log), to_sales(np.maximum(hi_log, pred_log))
    lower = np.minimum(lower, pred)

    df = pd.read_parquet(parquet, columns=["date", "store_nbr", "family", "sales", "onpromotion", "is_holiday", "scored", "city", "state", "store_type", "cluster"])
    meta = df.drop_duplicates(["store_nbr", "family"])[["store_nbr", "family", "city", "state", "store_type", "cluster"]].astype(
        {"family": str, "city": str, "state": str, "store_type": str}).reset_index(drop=True)
    scored = df[df["scored"]]
    per_year = scored.groupby(scored["date"].dt.year)["sales"].sum()
    trend = df.groupby("date")["sales"].sum()
    fam_tot = df.groupby("family", observed=True)["sales"].sum().sort_values(ascending=False)
    srv = dict(
        built=time.strftime("%Y-%m-%d %H:%M:%S"), origin=str(p.dates[-1].date()), model=dict(name=chosen, trained_through=art.get("trained_through")),
        series_keys=p.keys[["store_nbr", "family"]].reset_index(drop=True), series_meta=meta,
        future_dates=[str(d.date()) for d in fdates], pred=pred, lower=lower, upper=upper,
        hist_dates=[str(d.date()) for d in p.dates[-HISTORY_DAYS:]], hist=p.sales[:, -HISTORY_DAYS:].astype(np.float32),
        band=dict(level=band.get("level", 0.8), q_lo=band["q_lo"], q_hi=band["q_hi"], out_of_sample_coverage=band.get("out_of_sample_coverage"),
                  method="Per-horizon-day empirical quantiles of backtest log errors (split-conformal), calibrated on out-of-fold backtest predictions."),
        drivers=compute_drivers(df),
        summary=dict(first_date=str(p.dates[0].date()), last_date=str(p.dates[-1].date()), days=int(len(p.dates)), stores=int(meta["store_nbr"].nunique()),
                     families=int(meta["family"].nunique()), series=int(len(meta)), total_sales=float(scored["sales"].sum()),
                     pct_zero_sales=float((scored["sales"] == 0).mean() * 100), total_sales_per_year={int(y): float(v) for y, v in per_year.items()}),
        trend=[dict(date=str(d.date()), sales=float(v)) for d, v in trend.items()],
        family_totals=[dict(family=str(f), sales=float(v)) for f, v in fam_tot.items()],
    )
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(srv, out)
    print(f"Saved {out} ({out.stat().st_size / 1e6:.1f} MB) in {time.time() - t0:.0f}s. Forecast {srv['future_dates'][0]} .. {srv['future_dates'][-1]} using {chosen}.")
    return srv


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__.split("\n")[0]).parse_args()
    build_serving()
