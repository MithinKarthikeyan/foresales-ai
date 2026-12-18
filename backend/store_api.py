"""Read-only store views of the Amazon sales report: orders, products (styles) and regions.

Everything is computed from backend/data/eligible_sales.csv. Nothing is invented: the file has
no customer names, stock levels or payment methods, so the API does not return any.
Results are cached in memory and rebuilt when the CSV changes.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException, Query

DATA_FILE = Path(__file__).resolve().parent / "data" / "eligible_sales.csv"
DAILY_FILE = Path(__file__).resolve().parent / "data" / "daily_sales.csv"
# Days the data only partly covers. Kept in step with evaluate_model.EXCLUDED_DATES.
PARTIAL_DAYS = {"2022-06-29"}
RECENT_DAYS = 14

router = APIRouter(prefix="/store", tags=["store"])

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
GROUP_LABELS = {"shipped": "Shipped", "delivered": "Delivered", "returned": "Returned", "issue": "Lost or damaged"}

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


def title(s: str) -> str:
    small = {"and", "of"}
    return " ".join(w.lower() if w.lower() in small else w.capitalize() for w in str(s).split())


_cache: dict = {}


def _frames() -> dict:
    """Load the CSV once per file version and build the order-level table."""
    if not DATA_FILE.exists():
        raise HTTPException(status_code=500, detail="Place eligible_sales.csv inside backend/data/.")
    key = DATA_FILE.stat().st_mtime
    if _cache.get("key") == key:
        return _cache["data"]

    cols = ["Order ID", "Date", "Status", "Fulfilment", "ship-service-level", "Style", "SKU", "Category", "Size",
            "Qty", "Amount", "ship-city", "ship-state", "ship-postal-code", "promotion-ids", "B2B"]
    lines = pd.read_csv(DATA_FILE, usecols=lambda c: c in cols, low_memory=False)
    lines["Amount"] = pd.to_numeric(lines["Amount"], errors="coerce")
    lines["Qty"] = pd.to_numeric(lines["Qty"], errors="coerce").fillna(0).astype(int)
    lines["Date"] = pd.to_datetime(lines["Date"], errors="coerce")
    lines = lines.dropna(subset=["Amount", "Date", "Order ID"]).reset_index(drop=True)
    lines["state"] = lines["ship-state"].map(clean_state)
    lines["city"] = lines["ship-city"].fillna("").astype(str).str.strip().str.upper()
    lines["group"] = lines["Status"].map(STATUS_GROUPS).fillna("shipped")
    lines["promo"] = lines["promotion-ids"].notna()
    lines["b2b"] = lines["B2B"].astype(str).str.lower().eq("true")
    lines["Category"] = lines["Category"].fillna("Other").astype(str)
    lines["Size"] = lines["Size"].fillna("—").astype(str)
    lines["Style"] = lines["Style"].fillna("—").astype(str)

    g = lines.groupby("Order ID", sort=False)
    orders = pd.DataFrame({
        "date": g["Date"].min(),
        "status": g["Status"].first(),
        "group": g["group"].first(),
        "fulfilment": g["Fulfilment"].first(),
        "service": g["ship-service-level"].first(),
        "city": g["city"].first(),
        "state": g["state"].first(),
        "postal": g["ship-postal-code"].first(),
        "total": g["Amount"].sum(),
        "qty": g["Qty"].sum(),
        "lines": g.size(),
        "promo": g["promo"].any(),
        "b2b": g["b2b"].any(),
        "first_category": g["Category"].first(),
        "first_style": g["Style"].first(),
        "first_size": g["Size"].first(),
    }).reset_index().rename(columns={"Order ID": "order_id"})
    orders = orders.sort_values(["date", "order_id"], ascending=[False, True]).reset_index(drop=True)
    orders["search"] = (orders["order_id"] + " " + orders["city"] + " " + orders["state"] + " "
                        + orders["first_style"] + " " + orders["first_category"]).str.lower()

    days = sorted(lines["Date"].dt.normalize().unique())
    full_days = [d for d in days if pd.Timestamp(d).strftime("%Y-%m-%d") not in PARTIAL_DAYS]
    last_full = pd.Timestamp(full_days[-1])
    data = {"lines": lines, "orders": orders, "last_full": last_full, "first": pd.Timestamp(days[0]), "last": pd.Timestamp(days[-1])}
    _cache.clear()
    _cache.update(key=key, data=data)
    return data


def _num(v) -> float | int | None:
    if v is None:
        return None
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating, float)):
        return None if math.isnan(v) else round(float(v), 2)
    return v


def _order_row(r) -> dict:
    return {
        "order_id": r.order_id, "date": r.date.strftime("%Y-%m-%d"), "status": r.status, "group": r.group,
        "group_label": GROUP_LABELS.get(r.group, r.group), "fulfilment": r.fulfilment, "service": r.service,
        "city": title(r.city) if r.city else None, "state": title(r.state), "total": _num(r.total), "qty": int(r.qty),
        "lines": int(r.lines), "promo": bool(r.promo), "b2b": bool(r.b2b),
        "summary": f"{r.first_category} · {r.first_style} · {r.first_size}" + (f" +{int(r.lines) - 1} more" if r.lines > 1 else ""),
    }


def _line_items(lines: pd.DataFrame, ids) -> dict[str, list[dict]]:
    sub = lines[lines["Order ID"].isin(ids)]
    out: dict[str, list[dict]] = {}
    for oid, style, sku, cat, size, qty, amount in zip(sub["Order ID"], sub["Style"], sub["SKU"], sub["Category"], sub["Size"], sub["Qty"], sub["Amount"]):
        out.setdefault(oid, []).append({
            "style": style, "sku": sku, "category": cat, "size": size, "qty": int(qty), "amount": _num(amount),
        })
    return out


@router.get("/orders")
def list_orders(
    status: str = "all",
    q: str = "",
    fulfilment: str = "all",
    category: str = "",
    state: str = "",
    sort: str = "newest",
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    """Orders (one row per Order ID), newest first. `counts` are per status group for the other filters."""
    d = _frames()
    o = d["orders"]
    if fulfilment.lower() in ("amazon", "merchant"):
        o = o[o["fulfilment"].str.lower() == fulfilment.lower()]
    elif fulfilment.lower() != "all":
        raise HTTPException(status_code=422, detail="fulfilment must be all, amazon or merchant.")
    if category:
        o = o[o["first_category"].str.lower() == category.lower()]
    if state:
        o = o[o["state"] == clean_state(state)]
    if q.strip():
        for w in q.lower().split():
            o = o[o["search"].str.contains(w, regex=False)]
    counts = {"all": int(len(o)), **{k: int((o["group"] == k).sum()) for k in GROUP_LABELS}}
    if status != "all":
        if status not in GROUP_LABELS:
            raise HTTPException(status_code=422, detail=f"status must be all or one of: {', '.join(GROUP_LABELS)}.")
        o = o[o["group"] == status]
    if sort == "amount":
        o = o.sort_values("total", ascending=False)
    elif sort == "oldest":
        o = o.sort_values(["date", "order_id"])
    elif sort != "newest":
        raise HTTPException(status_code=422, detail="sort must be newest, oldest or amount.")
    page = o.iloc[offset: offset + limit]
    items = _line_items(d["lines"], page["order_id"])
    rows = []
    for r in page.itertuples(index=False):
        row = _order_row(r)
        row["items"] = items.get(r.order_id, [])
        rows.append(row)
    return {
        "status": "success", "total": int(len(o)), "offset": offset, "limit": limit, "counts": counts,
        "groups": GROUP_LABELS, "revenue": _num(o["total"].sum()), "rows": rows,
        "range": {"first": d["first"].strftime("%Y-%m-%d"), "last": d["last"].strftime("%Y-%m-%d")},
        "note": "Historical Amazon orders. The report has no customer names or payment methods.",
    }


@router.get("/orders/{order_id}")
def order_detail(order_id: str):
    d = _frames()
    hit = d["orders"][d["orders"]["order_id"] == order_id]
    if hit.empty:
        raise HTTPException(status_code=404, detail=f"Order {order_id} not found.")
    r = next(hit.itertuples(index=False))
    row = _order_row(r)
    row["items"] = _line_items(d["lines"], [order_id]).get(order_id, [])
    row["postal"] = None if pd.isna(r.postal) else str(int(r.postal)) if isinstance(r.postal, float) else str(r.postal)
    return {"status": "success", "order": row}


def _recent_windows(d: dict) -> tuple[pd.Timestamp, pd.Timestamp, pd.Timestamp]:
    end = d["last_full"]
    recent_start = end - pd.Timedelta(days=RECENT_DAYS - 1)
    prev_start = recent_start - pd.Timedelta(days=RECENT_DAYS)
    return prev_start, recent_start, end


def _styles(d: dict) -> dict:
    """Per-style totals, recent-vs-previous units and quiet sizes. Cached with the CSV."""
    if "styles" in d:
        return d["styles"]
    lines = d["lines"]
    lines = lines[lines["Date"] <= d["last_full"]]
    prev_start, recent_start, end = _recent_windows(d)

    by_style = lines.groupby("Style").agg(
        category=("Category", lambda s: s.mode().iat[0]), revenue=("Amount", "sum"), units=("Qty", "sum"),
        orders=("Order ID", "nunique"), skus=("SKU", "nunique"))
    recent = lines[lines["Date"] >= recent_start].groupby("Style")["Qty"].sum()
    prev = lines[(lines["Date"] >= prev_start) & (lines["Date"] < recent_start)].groupby("Style")["Qty"].sum()
    by_style["recent_units"] = recent.reindex(by_style.index).fillna(0).astype(int)
    by_style["prev_units"] = prev.reindex(by_style.index).fillna(0).astype(int)

    size_recent = lines[lines["Date"] >= recent_start].groupby(["Style", "Size"])["Qty"].sum()
    size_prev = lines[(lines["Date"] >= prev_start) & (lines["Date"] < recent_start)].groupby(["Style", "Size"])["Qty"].sum()
    quiet = size_prev[(size_prev > 0) & (size_recent.reindex(size_prev.index).fillna(0) == 0)]
    quiet_map: dict[str, list[str]] = {}
    for (style, size), _ in quiet.items():
        quiet_map.setdefault(style, []).append(size)
    by_style["quiet"] = [quiet_map.get(s, []) for s in by_style.index]

    weeks = sorted(lines["Date"].dt.to_period("W-SUN").dt.start_time.unique())
    d["styles"] = dict(table=by_style, quiet_map=quiet_map, size_prev=size_prev, lines=lines, weeks=weeks,
                       window=(prev_start, recent_start, end))
    return d["styles"]


@router.get("/products")
def list_products(
    category: str = "",
    q: str = "",
    sort: str = "revenue",
    quiet_only: bool = False,
    limit: int = Query(default=24, ge=1, le=120),
    offset: int = Query(default=0, ge=0),
):
    """Products by style code. `quiet_sizes` are sizes that sold in the 14 days before the last 14 full days
    but not in the last 14 full days. The report has no stock data, so this is a sales signal, not stock."""
    d = _frames()
    st = _styles(d)
    by_style, quiet_map, size_prev, lines = st["table"].copy(), st["quiet_map"], st["size_prev"], st["lines"]
    prev_start, recent_start, end = st["window"]
    cat_counts = by_style.groupby("category").size().sort_values(ascending=False)
    all_count = int(len(by_style))
    if category:
        by_style = by_style[by_style["category"].str.lower() == category.lower()]
    if q.strip():
        by_style = by_style[by_style.index.str.lower().str.contains(q.strip().lower(), regex=False)
                            | by_style["category"].str.lower().str.contains(q.strip().lower(), regex=False)]
    if quiet_only:
        by_style = by_style[by_style["quiet"].map(len) > 0]
    keys = {"revenue": "revenue", "units": "units", "rising": "trend", "falling": "trend", "quiet": "quiet_n"}
    if sort not in keys:
        raise HTTPException(status_code=422, detail=f"sort must be one of: {', '.join(keys)}.")
    by_style["trend"] = by_style["recent_units"] - by_style["prev_units"]
    by_style["quiet_n"] = by_style["quiet"].map(len)
    by_style = by_style.sort_values(keys[sort], ascending=(sort == "falling"))

    total = int(len(by_style))
    page = by_style.iloc[offset: offset + limit]
    styles = list(page.index)
    sizes = lines[lines["Style"].isin(styles)].groupby(["Style", "Size"])["Qty"].sum()
    wk = lines[lines["Style"].isin(styles)].copy()
    wk["week"] = wk["Date"].dt.to_period("W-SUN").dt.start_time
    weekly = wk.pivot_table(index="Style", columns="week", values="Qty", aggfunc="sum", fill_value=0)
    all_weeks = st["weeks"]
    weekly = weekly.reindex(columns=all_weeks, fill_value=0)

    order = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL", "6XL", "Free"]
    rows = []
    for style, r in page.iterrows():
        sz = sizes.get(style)
        size_list = [] if sz is None else sorted(
            [{"size": k, "units": int(v), "quiet": k in r["quiet"]} for k, v in sz.items()],
            key=lambda x: order.index(x["size"]) if x["size"] in order else 99)
        rows.append({
            "style": style, "category": r["category"], "revenue": _num(r["revenue"]), "units": int(r["units"]),
            "orders": int(r["orders"]), "skus": int(r["skus"]), "avg_price": _num(r["revenue"] / r["units"]) if r["units"] else None,
            "recent_units": int(r["recent_units"]), "prev_units": int(r["prev_units"]), "sizes": size_list,
            "quiet_sizes": r["quiet"], "weekly_units": [int(v) for v in (weekly.loc[style].tolist() if style in weekly.index else [])],
        })
    quiet_total = sum(len(v) for v in quiet_map.values())
    examples = sorted(((s, z) for s, zs in quiet_map.items() for z in zs), key=lambda x: -int(size_prev.get((x[0], x[1]), 0)))[:4]
    return {
        "status": "success", "total": total, "all": all_count, "offset": offset, "limit": limit,
        "categories": [{"category": c, "styles": int(n)} for c, n in cat_counts.items()],
        "quiet": {"sizes": quiet_total, "styles": len(quiet_map), "examples": [f"{s} ({z})" for s, z in examples]},
        "window": {"recent_start": recent_start.strftime("%Y-%m-%d"), "end": end.strftime("%Y-%m-%d"), "days": RECENT_DAYS},
        "weeks": [w.strftime("%Y-%m-%d") for w in all_weeks],
        "rows": rows,
        "note": "Grouped by style code. Units are quantities ordered. There is no stock data in the report.",
    }


@router.get("/regions")
def list_regions():
    """Sales by shipping state (spellings merged), with the top city and category of each."""
    d = _frames()
    if "regions" in d:
        return d["regions"]
    lines = d["lines"]
    lines = lines[lines["Date"] <= d["last_full"]]
    prev_start, recent_start, end = _recent_windows(d)
    g = lines.groupby("state")
    df = pd.DataFrame({
        "revenue": g["Amount"].sum(), "orders": g["Order ID"].nunique(), "units": g["Qty"].sum(),
        "cities": g["city"].nunique(), "b2b": g["b2b"].mean(),
        "top_city": g["city"].agg(lambda s: s.value_counts().index[0]),
        "top_category": lines.groupby(["state", "Category"])["Amount"].sum().reset_index()
            .sort_values("Amount", ascending=False).drop_duplicates("state").set_index("state")["Category"],
    })
    recent = lines[lines["Date"] >= recent_start].groupby("state")["Amount"].sum()
    prev = lines[(lines["Date"] >= prev_start) & (lines["Date"] < recent_start)].groupby("state")["Amount"].sum()
    df["recent"] = recent.reindex(df.index).fillna(0)
    df["prev"] = prev.reindex(df.index).fillna(0)
    df = df.sort_values("revenue", ascending=False)
    total = float(df["revenue"].sum())
    rows = [{
        "state": title(s), "key": s, "revenue": _num(r["revenue"]), "share": _num(r["revenue"] / total * 100) if total else None,
        "orders": int(r["orders"]), "units": int(r["units"]), "cities": int(r["cities"]), "b2b_pct": _num(r["b2b"] * 100),
        "top_city": title(r["top_city"]), "top_category": r["top_category"],
        "recent": _num(r["recent"]), "prev": _num(r["prev"]),
        "change_pct": _num((r["recent"] / r["prev"] - 1) * 100) if r["prev"] > 0 else None,
    } for s, r in df.iterrows()]
    d["regions"] = {"status": "success", "total_revenue": _num(total), "states": len(rows), "rows": rows,
                    "window": {"recent_start": recent_start.strftime("%Y-%m-%d"), "end": end.strftime("%Y-%m-%d"), "days": RECENT_DAYS}}
    return d["regions"]


@router.get("/regions/{state}")
def region_detail(state: str):
    d = _frames()
    key = clean_state(state)
    lines = d["lines"]
    lines = lines[(lines["state"] == key) & (lines["Date"] <= d["last_full"])]
    if lines.empty:
        raise HTTPException(status_code=404, detail=f"No orders shipped to {state}.")
    cities = lines.groupby("city").agg(revenue=("Amount", "sum"), orders=("Order ID", "nunique")).sort_values("revenue", ascending=False).head(12)
    cats = lines.groupby("Category")["Amount"].sum().sort_values(ascending=False)
    wk = lines.assign(week=lines["Date"].dt.to_period("W-SUN").dt.start_time).groupby("week")["Amount"].sum()
    return {
        "status": "success", "state": title(key),
        "cities": [{"city": title(c), "revenue": _num(r["revenue"]), "orders": int(r["orders"])} for c, r in cities.iterrows()],
        "categories": [{"category": c, "revenue": _num(v)} for c, v in cats.items()],
        "weekly": [{"week": w.strftime("%Y-%m-%d"), "revenue": _num(v)} for w, v in wk.items()],
        "fulfilment": {k: int(v) for k, v in lines.drop_duplicates("Order ID")["Fulfilment"].value_counts().items()},
    }


@router.get("/pulse")
def pulse():
    """The last full day at a glance, plus daily order counts for the last 30 full days."""
    d = _frames()
    o = d["orders"]
    last = d["last_full"]
    day = o[o["date"] == last]
    o30 = o[(o["date"] > last - pd.Timedelta(days=30)) & (o["date"] <= last)]
    daily = o30.groupby("date").agg(orders=("order_id", "size"), revenue=("total", "sum")).sort_index()
    return {
        "status": "success", "date": last.strftime("%Y-%m-%d"),
        "partial_days": sorted(PARTIAL_DAYS),
        "orders": int(len(day)), "revenue": _num(day["total"].sum()), "units": int(day["qty"].sum()),
        "groups": {k: int((day["group"] == k).sum()) for k in GROUP_LABELS},
        "fulfilment": {k: int(v) for k, v in day["fulfilment"].value_counts().items()},
        "daily": [{"date": i.strftime("%Y-%m-%d"), "orders": int(r["orders"]), "revenue": _num(r["revenue"])} for i, r in daily.iterrows()],
        "states": int(o["state"].nunique()),
        "all_orders": int(len(o)),
        "returned": int((o["group"] == "returned").sum()),
    }
