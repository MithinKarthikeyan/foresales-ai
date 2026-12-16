"""Leak-free features for the Favorita 16-day forecast.

The processed table is a dense grid (every store x family has a row for every day), so
everything is built as (series x day) matrices.

THE RULE: a feature for target day t may only use sales from days <= t - 16 (the horizon).
So whatever day the forecast is made on, all 16 target days can be predicted at once from
information that already exists, with no recursion. Features that are KNOWN IN ADVANCE
(calendar, holidays, onpromotion) may use day t itself.

Lags and rolling statistics are computed on log1p(sales) because the target is log1p(sales).
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd

HORIZON = 16
LAGS = [16, 21, 28, 35, 364]
WINDOWS = [7, 14, 28, 56]
CATEGORICAL = ["family", "store_type", "cluster"]
MIN_TRAIN_DAY = max(LAGS)   # first day for which every lag exists


@dataclass
class Panel:
    dates: pd.DatetimeIndex
    sales: np.ndarray        # (n_series, n_days) float32
    promo: np.ndarray        # (n_series, n_days) float32
    oil: np.ndarray          # (n_days,) float32
    hol_national: np.ndarray  # (n_series, n_days) int8
    hol_regional: np.ndarray
    hol_local: np.ndarray
    family: np.ndarray       # (n_series,) integer codes
    store_type: np.ndarray
    cluster: np.ndarray
    keys: pd.DataFrame       # store_nbr, family (labels) per series
    scored_day: np.ndarray   # (n_days,) bool; False on 25 December

    @property
    def shape(self):
        return self.sales.shape


def load_panel(path, max_stores: int | None = None) -> Panel:
    cols = ["date", "store_nbr", "family", "sales", "onpromotion", "store_type", "cluster", "oil_price",
            "holiday_national", "holiday_regional", "holiday_local", "scored"]
    df = pd.read_parquet(path, columns=cols)
    if max_stores:
        keep = sorted(df["store_nbr"].unique())[:max_stores]
        df = df[df["store_nbr"].isin(keep)]
    df = df.sort_values(["store_nbr", "family", "date"]).reset_index(drop=True)
    dates = pd.DatetimeIndex(np.sort(df["date"].unique()))
    n_days = len(dates)
    if len(df) % n_days:
        raise ValueError("The table is not a dense store x family x day grid. Run ml.favorita first.")
    n = len(df) // n_days
    d2 = df["date"].to_numpy().reshape(n, n_days)
    if not (d2 == d2[0]).all():
        raise ValueError("Series do not share the same dates.")
    mat = lambda c, t: df[c].to_numpy().astype(t).reshape(n, n_days)
    first = df.iloc[::n_days]
    return Panel(
        dates=dates, sales=mat("sales", np.float32), promo=mat("onpromotion", np.float32),
        oil=df["oil_price"].to_numpy().astype(np.float32).reshape(n, n_days)[0],
        hol_national=mat("holiday_national", np.int8), hol_regional=mat("holiday_regional", np.int8), hol_local=mat("holiday_local", np.int8),
        family=first["family"].cat.codes.to_numpy(), store_type=first["store_type"].cat.codes.to_numpy(), cluster=first["cluster"].to_numpy().astype(np.int16),
        keys=first[["store_nbr", "family", "store_type", "cluster"]].assign(family=first["family"].astype(str), store_type=first["store_type"].astype(str)).reset_index(drop=True),
        scored_day=df["scored"].to_numpy().reshape(n, n_days)[0],
    )


def shift(x: np.ndarray, k: int) -> np.ndarray:
    """value k days earlier; NaN where it doesn't exist. Works on (n, T) and (T,)."""
    out = np.full(x.shape, np.nan, dtype=np.float32)
    out[..., k:] = x[..., :-k]
    return out


def rolling(x: np.ndarray, w: int):
    """Trailing mean and std over the w days ending at t (inclusive). NaN until a full window exists."""
    x64 = x.astype(np.float64)
    c, c2 = np.cumsum(x64, axis=1), np.cumsum(x64 ** 2, axis=1)
    s, s2 = c.copy(), c2.copy()
    s[:, w:] -= c[:, :-w]
    s2[:, w:] -= c2[:, :-w]
    mean = s / w
    std = np.sqrt(np.clip(s2 / w - mean ** 2, 0, None))
    mean[:, : w - 1] = np.nan
    std[:, : w - 1] = np.nan
    return mean.astype(np.float32), std.astype(np.float32)


def build_features(p: Panel) -> dict[str, np.ndarray]:
    """Return {name: array}. (n, T) arrays vary by series; (T,) arrays are the same for all series."""
    L = np.log1p(p.sales)
    F: dict[str, np.ndarray] = {}
    d = p.dates
    F["dow"] = d.dayofweek.to_numpy().astype(np.float32)
    F["dom"] = d.day.to_numpy().astype(np.float32)
    F["month"] = d.month.to_numpy().astype(np.float32)
    F["weekofyear"] = d.isocalendar().week.to_numpy().astype(np.float32)
    F["payday"] = ((d.day == 15) | (d.day == d.days_in_month)).astype(np.float32)
    F["holiday_national"] = p.hol_national.astype(np.float32)
    F["holiday_regional"] = p.hol_regional.astype(np.float32)
    F["holiday_local"] = p.hol_local.astype(np.float32)
    F["is_holiday"] = np.maximum(np.maximum(p.hol_national, p.hol_regional), p.hol_local).astype(np.float32)
    for k in LAGS:
        F[f"lag_{k}"] = shift(L, k)
    for w in WINDOWS:
        m, s = rolling(L, w)
        F[f"roll_mean_{w}"] = shift(m, HORIZON)
        F[f"roll_std_{w}"] = shift(s, HORIZON)
    F["onpromotion"] = p.promo                      # known in advance
    F["promo_mean_7"] = rolling(p.promo, 7)[0]      # trailing, includes promotions already announced
    F["promo_mean_28"] = rolling(p.promo, 28)[0]
    F["oil_lag16"] = shift(p.oil, HORIZON)
    return F


NUMERIC_COLS = ["dow", "dom", "month", "weekofyear", "payday", "holiday_national", "holiday_regional", "holiday_local", "is_holiday",
                *[f"lag_{k}" for k in LAGS], *[f"roll_{s}_{w}" for w in WINDOWS for s in ("mean", "std")],
                "onpromotion", "promo_mean_7", "promo_mean_28", "oil_lag16"]
FEATURE_COLS = NUMERIC_COLS + CATEGORICAL


def assemble(p: Panel, F: dict, a: int, b: int):
    """Rows for target days [a, b): returns X (rows x features, float32), y (log1p sales), scored (bool).
    Row order is series-major, so predictions reshape back to (n_series, b - a)."""
    n = p.shape[0]
    width = b - a
    cols = []
    for c in NUMERIC_COLS:
        v = F[c][..., a:b]
        cols.append(np.tile(v, n) if v.ndim == 1 else v.reshape(-1))
    for arr in (p.family, p.store_type, p.cluster):
        cols.append(np.repeat(arr, width).astype(np.float32))
    X = np.stack(cols, axis=1).astype(np.float32, copy=False)
    y = np.log1p(p.sales[:, a:b]).reshape(-1)
    scored = np.tile(p.scored_day[a:b], n)
    return X, y, scored
