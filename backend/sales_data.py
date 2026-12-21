"""Shared, low-memory access to the Amazon sales report.

backend/data/eligible_sales.csv (65 MB) is the source of truth, but the API never reads it per request.
It is converted once into two small files next to it:

  eligible_sales.parquet   the order lines: only the columns the API uses, with compact dtypes
  sales_aggregates.json    the totals the /sales/* endpoints need (a few KB)

Both are committed, so a server normally starts without touching the CSV. They remember a fingerprint
of the CSV they were built from; if the CSV changes they are rebuilt automatically, reading it in chunks
so memory stays low. Rebuild by hand with:  python sales_data.py

Each process loads the lines table at most once (lines()), and main.py, sales_tools.py and store_api.py
share that one copy. Callers must treat it as read-only.
"""
from __future__ import annotations

import hashlib
import json
import threading
from pathlib import Path

import pandas as pd

DATA_DIR = Path(__file__).resolve().parent / "data"
CSV_FILE = DATA_DIR / "eligible_sales.csv"
PARQUET_FILE = DATA_DIR / "eligible_sales.parquet"
AGG_FILE = DATA_DIR / "sales_aggregates.json"
FORMAT = 1  # bump when the derived files change shape, to force a rebuild

CSV_COLUMNS = ["Order ID", "Date", "Status", "Fulfilment", "ship-service-level", "Style", "SKU", "Category", "Size",
               "Qty", "Amount", "ship-city", "ship-state", "ship-postal-code", "promotion-ids", "B2B"]
CATEGORY_COLUMNS = ["Status", "Fulfilment", "ship-service-level", "Style", "SKU", "Category", "Size",
                    "state", "city", "group"]

# ---- status groups (the raw Amazon statuses are kept on every row too) ----
STATUS_GROUPS = {
    "Shipped": "shipped",
    "Shipped - Picked Up": "shipped",
    "Shipped - Out for Delivery": "shipped",
    "Shipped - Delivered to Buyer": "delivered",
    "Shipped - Returned to Seller": "returned",
    "Shipped - Returning to Seller": "returned",
    "Shipped - Rejected by Buyer": "returned",
    "Shipped - Lost in Transit": "issue",
    "Shipped - Damaged": "issue",
}

# ---- state names: the report spells many states several ways ----
STATE_ALIASES = {
    "AR": "ARUNACHAL PRADESH", "NL": "NAGALAND", "PB": "PUNJAB", "RJ": "RAJASTHAN",
    "NEW DELHI": "DELHI", "ORISSA": "ODISHA", "PONDICHERRY": "PUDUCHERRY",
    "PUNJAB/MOHALI/ZIRAKPUR": "PUNJAB", "RAJSHTHAN": "RAJASTHAN", "RAJSTHAN": "RAJASTHAN",
    "ANDAMAN & NICOBAR": "ANDAMAN & NICOBAR", "DADRA AND NAGAR": "DADRA AND NAGAR HAVELI",
}


def clean_state(s: object) -> str:
    if not isinstance(s, str) or not s.strip():
        return "UNKNOWN"
    k = " ".join(s.strip().upper().split())
    return STATE_ALIASES.get(k, k)


class DataMissing(FileNotFoundError):
    pass


_lock = threading.RLock()
_state: dict = {}


def fingerprint(path: Path | None = None) -> str:
    """Size plus a hash of the first and last MB: cheap, and changes whenever the export is replaced.
    (File times are useless here: a git checkout gives every file the same time.)"""
    path = path or CSV_FILE
    size = path.stat().st_size
    h = hashlib.sha1(str(size).encode())
    with open(path, "rb") as f:
        h.update(f.read(1 << 20))
        if size > 2 << 20:
            f.seek(-(1 << 20), 2)
            h.update(f.read())
    return f"{FORMAT}:{size}:{h.hexdigest()}"


def _stale() -> bool:
    """True when the derived files are missing or were built from a different CSV."""
    if not PARQUET_FILE.exists() or not AGG_FILE.exists():
        if not CSV_FILE.exists():
            raise DataMissing("Place eligible_sales.csv inside backend/data/.")
        return True
    if not CSV_FILE.exists():  # derived files only: use them as they are
        return False
    try:
        built_from = json.loads(AGG_FILE.read_text(encoding="utf-8")).get("source")
    except (OSError, ValueError):
        return True
    return built_from != fingerprint()


def _ensure_built() -> None:
    with _lock:
        if _state.get("checked"):
            return
        if _stale():
            build()
        _state["checked"] = True


def build(chunksize: int = 20_000) -> None:
    """Convert the CSV into the Parquet lines table and the aggregates JSON, reading it in chunks."""
    parts = []
    total, rows, cat_sum = 0.0, 0, {}
    cat_day: dict[tuple[str, str], float] = {}
    for raw in pd.read_csv(CSV_FILE, usecols=lambda c: c in CSV_COLUMNS, chunksize=chunksize, low_memory=False):
        amount = pd.to_numeric(raw["Amount"], errors="coerce")
        date = pd.to_datetime(raw["Date"], errors="coerce")

        # /sales/* aggregates: the same rules main.py always used (drop rows without an Amount).
        has_amount = amount.notna()
        total += float(amount[has_amount].sum())
        rows += int(has_amount.sum())
        has_cat = has_amount & raw["Category"].notna()
        for c, v in amount[has_cat].groupby(raw["Category"][has_cat].astype(str)).sum().items():
            cat_sum[c] = cat_sum.get(c, 0.0) + float(v)
        has_day = has_cat & date.notna()
        by_day = amount[has_day].groupby([raw["Category"][has_day].astype(str), date[has_day].dt.strftime("%Y-%m-%d")]).sum()
        for (c, d), v in by_day.items():
            cat_day[(c, d)] = cat_day.get((c, d), 0.0) + float(v)

        # The lines table used by the store views and the assistant's tools.
        keep = has_amount & date.notna() & raw["Order ID"].notna()
        raw, amount, date = raw[keep], amount[keep], date[keep]
        parts.append(pd.DataFrame({
            "Order ID": raw["Order ID"].astype(str),
            "Date": date,
            "Status": raw["Status"],
            "Fulfilment": raw["Fulfilment"],
            "ship-service-level": raw["ship-service-level"],
            "Style": raw["Style"].fillna("—").astype(str),
            "SKU": raw["SKU"],
            "Category": raw["Category"].fillna("Other").astype(str),
            "Size": raw["Size"].fillna("—").astype(str),
            "Qty": pd.to_numeric(raw["Qty"], errors="coerce").fillna(0).astype("int32"),
            "Amount": amount.astype("float64"),  # float64 keeps the money totals exact to the paisa
            "ship-postal-code": pd.to_numeric(raw["ship-postal-code"], errors="coerce"),
            "state": raw["ship-state"].map(clean_state),
            "city": raw["ship-city"].fillna("").astype(str).str.strip().str.upper(),
            "group": raw["Status"].map(STATUS_GROUPS).fillna("shipped"),
            "promo": raw["promotion-ids"].notna(),
            "b2b": raw["B2B"].astype(str).str.lower().eq("true"),
        }))
        del raw, amount, date

    lines = pd.concat(parts, ignore_index=True)
    del parts
    for c in CATEGORY_COLUMNS:
        lines[c] = lines[c].astype("category")

    categories = sorted(cat_sum, key=lambda c: -cat_sum[c])
    aggregates = {
        "source": fingerprint(),
        "total_sales": total,
        "eligible_rows": rows,
        "category_totals": [{"category": c, "sales": cat_sum[c]} for c in categories],
        "category_daily": {c: {d: v for (cc, d), v in sorted(cat_day.items()) if cc == c} for c in categories},
    }
    tmp_parquet, tmp_agg = PARQUET_FILE.with_suffix(".parquet.tmp"), AGG_FILE.with_suffix(".json.tmp")
    lines.to_parquet(tmp_parquet, index=False, compression="zstd")
    tmp_agg.write_text(json.dumps(aggregates, indent=1), encoding="utf-8")
    tmp_parquet.replace(PARQUET_FILE)
    tmp_agg.replace(AGG_FILE)
    with _lock:
        _state.clear()
        _state["checked"] = True


def aggregates() -> dict:
    """The small totals behind /sales/summary, /sales/categories and /sales/category-weekly."""
    _ensure_built()
    if "aggregates" not in _state:
        with _lock:
            if "aggregates" not in _state:
                _state["aggregates"] = json.loads(AGG_FILE.read_text(encoding="utf-8"))
    return _state["aggregates"]


def lines() -> pd.DataFrame:
    """Every order line, loaded once per process and shared. Read-only: copy before changing it."""
    _ensure_built()
    if "lines" not in _state:
        with _lock:
            if "lines" not in _state:
                df = pd.read_parquet(PARQUET_FILE)
                for c in CATEGORY_COLUMNS:  # keep the compact dtypes whatever the Parquet reader returns
                    if df[c].dtype != "category":
                        df[c] = df[c].astype("category")
                _release_arrow_memory()
                _state["lines"] = df
    return _state["lines"]


def _release_arrow_memory() -> None:
    """Hand the Parquet reader's scratch buffers back to the OS (about 10 MB) instead of keeping them pooled."""
    try:
        import pyarrow as pa

        pa.default_memory_pool().release_unused()
    except Exception:  # noqa: BLE001 - only an optimisation
        pass


def reset() -> None:
    with _lock:
        _state.clear()


if __name__ == "__main__":
    build()
    df = lines()
    print(f"{PARQUET_FILE.name}: {len(df):,} lines, {PARQUET_FILE.stat().st_size / 2**20:.1f} MB on disk, "
          f"{df.memory_usage(deep=True).sum() / 2**20:.1f} MB in memory")
    print(f"{AGG_FILE.name}: {AGG_FILE.stat().st_size / 1024:.0f} KB")
