"""Read-only service layer for the Favorita endpoints. Everything is precomputed by ml.favorita_serving,
so requests are lookups (no model is loaded or run per request)."""
import json
from pathlib import Path

import joblib
import numpy as np

MODELS_DIR = Path(__file__).resolve().parent / "models"
SERVING_FILE = MODELS_DIR / "favorita_serving.joblib"
CARD_FILE = MODELS_DIR / "favorita_card.json"
MAX_DAYS = 16
_cache: dict = {}


class Unavailable(Exception):
    """The Favorita artifacts have not been built."""


class NotFound(Exception):
    pass


def reset_cache():
    _cache.clear()


def serving() -> dict:
    key = (str(SERVING_FILE), SERVING_FILE.stat().st_mtime if SERVING_FILE.exists() else None)
    if key not in _cache:
        if not SERVING_FILE.exists():
            raise Unavailable("Favorita forecasts are not built yet. Run: python -m ml.train_favorita, then python -m ml.tune_favorita (or python -m ml.favorita_serving).")
        _cache.clear()
        s = joblib.load(SERVING_FILE)
        s["_index"] = {(int(r.store_nbr), str(r.family).lower()): i for i, r in enumerate(s["series_keys"].itertuples())}
        _cache[key] = s
    return _cache[key]


def card() -> dict:
    if not CARD_FILE.exists():
        raise Unavailable("favorita_card.json not found. Run: python -m ml.train_favorita")
    return json.loads(CARD_FILE.read_text(encoding="utf-8"))


def series_lists() -> dict:
    s = serving()
    m = s["series_meta"]
    stores = m.drop_duplicates("store_nbr").sort_values("store_nbr")
    return dict(
        stores=[dict(store_nbr=int(r.store_nbr), city=r.city, state=r.state, type=r.store_type, cluster=int(r.cluster)) for r in stores.itertuples()],
        families=sorted(m["family"].unique().tolist()), series=int(len(m)),
        first_date=s["summary"]["first_date"], last_date=s["summary"]["last_date"], max_forecast_days=MAX_DAYS)


def forecast(store: int, family: str, days: int) -> dict:
    s = serving()
    if not 1 <= days <= MAX_DAYS:
        raise ValueError(f"days must be between 1 and {MAX_DAYS} for Favorita (the model forecasts a 16-day window).")
    i = s["_index"].get((int(store), family.strip().lower()))
    if i is None:
        raise NotFound(f"No series for store {store} and family '{family}'. See GET /favorita/series for valid values.")
    meta = s["series_meta"].iloc[i]
    r = lambda v: round(float(v), 2)
    return dict(
        dataset="favorita", store=int(store), family=str(meta["family"]),
        store_info=dict(city=meta["city"], state=meta["state"], type=meta["store_type"], cluster=int(meta["cluster"])),
        is_prediction=True, origin_date=s["origin"], forecast_days=days,
        forecast=[dict(date=s["future_dates"][d], predicted_sales=r(s["pred"][i, d]), lower=r(s["lower"][i, d]), upper=r(s["upper"][i, d])) for d in range(days)],
        band=dict(level=s["band"]["level"], method=s["band"]["method"], backtest_coverage=s["band"].get("out_of_sample_coverage")),
        model=s["model"], history=[dict(date=d, sales=r(v)) for d, v in zip(s["hist_dates"], s["hist"][i])],
        note="Predicted values, not actual results. The band is the range expected to contain about 80% of outcomes, estimated from past forecast errors.")


def drivers() -> dict:
    return serving()["drivers"]


def summary() -> dict:
    s = serving()["summary"]
    return dict(dataset="favorita", status="success", **s)


def categories() -> dict:
    s = serving()
    return dict(dataset="favorita", status="success", categories=[dict(category=f["family"], sales=round(f["sales"], 2)) for f in s["family_totals"]])


def trends() -> dict:
    return dict(dataset="favorita", status="success", records=[dict(date=t["date"], sales=round(t["sales"], 2)) for t in serving()["trend"]])


def leaderboard() -> dict:
    c = card()
    rows = [dict(model=r["model"], label=r["label"], rmsle=r["rmsle"], mae=r["mae"], mase=r["mase"], bias=r["bias"], test=r.get("test"), chosen=r["model"] == c["chosen_model"]) for r in c["leaderboard"]]
    return dict(dataset="favorita", metric="RMSLE (lower is better)", note=c.get("leaderboard_note"), chosen_model=c["chosen_model"], reason=c["reason"], leaderboard=rows)


def category_weekly(top: int = 6) -> dict:
    """Weekly unit sales per product family over the stored history window (about 90 days),
    summed over every store. Weeks start on Monday; edge weeks the window only partly covers are flagged."""
    import pandas as pd

    s = serving()
    dates = pd.to_datetime(pd.Series(s["hist_dates"]))
    fam = s["series_keys"]["family"].astype(str).to_numpy()
    hist = np.asarray(s["hist"], dtype=np.float64)
    by_family = pd.DataFrame(hist, columns=dates).groupby(fam).sum()
    keep = by_family.sum(axis=1).sort_values(ascending=False).head(top).index
    weeks = dates.dt.to_period("W-SUN").dt.start_time
    weekly = by_family.loc[keep].T.groupby(weeks.to_numpy()).sum().T
    first, last = dates.min(), dates.max()
    return dict(
        dataset="favorita", status="success", unit="units", window_days=int(len(dates)),
        weeks=[w.strftime("%Y-%m-%d") for w in weekly.columns],
        complete_week=[bool(w >= first and w + pd.Timedelta(days=6) <= last) for w in weekly.columns],
        categories=[dict(category=str(c), sales=[round(float(v), 2) for v in weekly.loc[c].tolist()]) for c in weekly.index],
    )
