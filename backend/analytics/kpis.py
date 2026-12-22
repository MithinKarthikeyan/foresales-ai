"""Dynamic KPIs and chart data computed only from the columns that exist."""
import numpy as np
import pandas as pd

MONEY, NUMBER, PERCENT = "money", "number", "percent"


def apply_filters(df: pd.DataFrame, f: dict | None) -> pd.DataFrame:
    if not f:
        return df
    out = df
    if f.get("date_from") is not None and "date" in out:
        out = out[out["date"] >= pd.to_datetime(f["date_from"])]
    if f.get("date_to") is not None and "date" in out:
        out = out[out["date"] <= pd.to_datetime(f["date_to"]) + pd.Timedelta(days=1) - pd.Timedelta(seconds=1)]
    for field in ("product", "category", "region", "country"):
        vals = f.get(field)
        if vals and field in out:
            out = out[out[field].isin(vals)]
    return out


def filter_options(df: pd.DataFrame, limit: int = 200) -> dict:
    opts = {}
    for field in ("product", "category", "region", "country"):
        if field in df:
            counts = df[field].dropna().value_counts()
            opts[field] = dict(values=[str(v) for v in counts.index[:limit]], total=int(len(counts)))
    if "date" in df and df["date"].notna().any():
        opts["date"] = dict(min=str(df["date"].min().date()), max=str(df["date"].max().date()))
    return opts


def _kpi(key, label, value, fmt, available=True, reason=None, hint=None):
    if isinstance(value, (np.floating, np.integer)):
        value = value.item()
    if isinstance(value, float) and (np.isnan(value) or np.isinf(value)):
        value, available, reason = None, False, reason or "Not enough data to calculate."
    return dict(key=key, label=label, value=value, format=fmt, available=available, reason=reason, hint=hint)


def order_table(df: pd.DataFrame):
    """One row per order when an order id exists, otherwise one row per line."""
    if "order_id" in df and "revenue" in df:
        return df.groupby("order_id", dropna=True)["revenue"].sum(), True
    if "revenue" in df:
        return df["revenue"].dropna(), False
    return None, False


def growth(df: pd.DataFrame):
    """Latest complete month vs the month before it, or None."""
    if "date" not in df or "revenue" not in df:
        return None
    m = df.dropna(subset=["date", "revenue"]).set_index("date")["revenue"].resample("MS").sum()
    if len(m) < 3:
        return None
    # the final month may be partial: compare the last two COMPLETE months
    last_day = df["date"].max()
    full = m.iloc[:-1] if last_day != (m.index[-1] + pd.offsets.MonthEnd(0)) else m
    if len(full) < 2 or full.iloc[-2] == 0:
        return None
    return dict(period=str(full.index[-1].strftime("%Y-%m")), previous=str(full.index[-2].strftime("%Y-%m")),
                value=float((full.iloc[-1] - full.iloc[-2]) / abs(full.iloc[-2]) * 100))


def month_coverage(df: pd.DataFrame) -> pd.Series:
    """Fraction of each calendar month covered by the data (1.0 = every day present in range)."""
    d = df["date"].dropna()
    if d.empty:
        return pd.Series(dtype=float)
    first, last = d.min().normalize(), d.max().normalize()
    days = pd.date_range(first, last, freq="D")
    in_range = pd.Series(1, index=days).resample("MS").sum()
    full = pd.Series(1, index=in_range.index).index.map(lambda t: t.days_in_month)
    return pd.Series(in_range.values / np.array(full), index=in_range.index)


def compute_kpis(df: pd.DataFrame) -> list[dict]:
    has = set(df.columns)
    k = []
    rev = df["revenue"].sum() if "revenue" in has else None
    orders, by_order = order_table(df)

    def missing(label, key, fmt, need):
        return _kpi(key, label, None, fmt, False, f"Needs a {need} column, which isn't in this dataset.")

    k.append(_kpi("total_revenue", "Total revenue", rev, MONEY) if "revenue" in has else missing("Total revenue", "total_revenue", MONEY, "revenue/sales"))
    k.append(_kpi("total_profit", "Total profit", df["profit"].sum(), MONEY) if "profit" in has else missing("Total profit", "total_profit", MONEY, "profit"))
    if orders is not None:
        k.append(_kpi("total_orders", "Total orders", int(len(orders)), NUMBER,
                      hint=None if by_order else "Counted as rows: no order ID column is mapped."))
    else:
        k.append(missing("Total orders", "total_orders", NUMBER, "revenue or order ID"))
    k.append(_kpi("total_quantity", "Units sold", df["quantity"].sum(), NUMBER) if "quantity" in has else missing("Units sold", "total_quantity", NUMBER, "quantity"))
    k.append(_kpi("aov", "Average order value", float(orders.mean()), MONEY) if orders is not None and len(orders) else missing("Average order value", "aov", MONEY, "revenue"))
    if "unit_price" in has and df["unit_price"].notna().any():
        k.append(_kpi("asp", "Average selling price", df["unit_price"].mean(), MONEY))
    elif "revenue" in has and "quantity" in has and df["quantity"].sum():
        k.append(_kpi("asp", "Average selling price", rev / df["quantity"].sum(), MONEY, hint="Revenue divided by units sold."))
    else:
        k.append(missing("Average selling price", "asp", MONEY, "unit price (or revenue and quantity)"))
    if "profit" in has and "revenue" in has and rev:
        k.append(_kpi("margin", "Profit margin", df["profit"].sum() / rev * 100, PERCENT))
    else:
        k.append(missing("Profit margin", "margin", PERCENT, "profit and revenue"))
    ck = "customer_id" if "customer_id" in has else ("customer_name" if "customer_name" in has else None)
    k.append(_kpi("customers", "Unique customers", int(df[ck].nunique()), NUMBER) if ck else missing("Unique customers", "customers", NUMBER, "customer"))
    g = growth(df)
    if g:
        k.append(_kpi("growth", "Sales growth (month over month)", g["value"], PERCENT, hint=f"{g['period']} vs {g['previous']}"))
    else:
        k.append(_kpi("growth", "Sales growth (month over month)", None, PERCENT, False, "Needs revenue and at least 3 months of dated data."))
    return k


# ----------------------------------------------------------------- charts
def _chart(key, title, ctype, data=None, reason=None, **extra):
    return dict(key=key, title=title, type=ctype, available=data is not None and len(data) > 0,
                data=data or [], reason=None if data else (reason or "Not enough data."), **extra)


def _records(df: pd.DataFrame):
    out = []
    for r in df.to_dict("records"):
        out.append({k: (v.item() if isinstance(v, (np.floating, np.integer)) else (str(v) if isinstance(v, pd.Timestamp) else v)) for k, v in r.items()})
    return out


def _grain(df):
    span = (df["date"].max() - df["date"].min()).days
    return ("D", "%Y-%m-%d") if span <= 120 else (("W", "%Y-%m-%d") if span <= 540 else ("MS", "%Y-%m"))


def _need(df, *fields):
    miss = [f for f in fields if f not in df]
    return None if not miss else "Needs: " + ", ".join(m.replace("_", " ") for m in miss) + " column."


def _top(df, field, metric="revenue", n=10, asc=False):
    g = df.dropna(subset=[field]).groupby(field)[metric].sum().sort_values(ascending=asc).head(n)
    return [dict(label=str(i), value=float(v)) for i, v in g.items()]


def compute_charts(df: pd.DataFrame) -> list[dict]:
    charts = []
    d = df.dropna(subset=["date"]) if "date" in df else df
    has_t = "date" in df and "revenue" in df and len(d.dropna(subset=["revenue"])) > 0

    # 1 revenue trend
    if has_t:
        freq, fmt = _grain(d)
        s = d.set_index("date")["revenue"].resample(freq).sum()
        charts.append(_chart("revenue_trend", "Revenue over time", "line",
                             [dict(label=i.strftime(fmt), value=float(v)) for i, v in s.items()], granularity=freq))
    else:
        charts.append(_chart("revenue_trend", "Revenue over time", "line", None, _need(df, "date", "revenue")))

    # 2 monthly + yearly
    if has_t:
        m = d.set_index("date")["revenue"].resample("MS").sum()
        charts.append(_chart("monthly", "Monthly revenue", "bar", [dict(label=i.strftime("%Y-%m"), value=float(v)) for i, v in m.items()]))
        y = d.set_index("date")["revenue"].resample("YS").sum()
        charts.append(_chart("yearly", "Yearly revenue", "bar", [dict(label=str(i.year), value=float(v)) for i, v in y.items()] if len(y) > 1 else None,
                             "Needs data from more than one calendar year."))
    else:
        for key, title in (("monthly", "Monthly revenue"), ("yearly", "Yearly revenue")):
            charts.append(_chart(key, title, "bar", None, _need(df, "date", "revenue")))

    # 3-5 top groups
    for key, title, field in (("top_products", "Top-selling products", "product"),
                              ("categories", "Category performance", "category"),
                              ("regions", "Regional sales", "region")):
        if field in df and "revenue" in df:
            charts.append(_chart(key, title, "bar", _top(df, field)))
        else:
            charts.append(_chart(key, title, "bar", None, _need(df, field, "revenue")))

    # 6 customer behaviour
    ck = "customer_id" if "customer_id" in df else ("customer_name" if "customer_name" in df else None)
    if ck and "revenue" in df:
        per = df.groupby(ck)["revenue"].agg(["sum", "count"])
        buckets = pd.cut(per["count"], [0, 1, 2, 5, 10, np.inf], labels=["1 order", "2", "3-5", "6-10", "11+"])
        dist = buckets.value_counts().reindex(["1 order", "2", "3-5", "6-10", "11+"]).fillna(0)
        charts.append(_chart("customers", "Customers by number of purchases", "bar",
                             [dict(label=str(i), value=int(v)) for i, v in dist.items()],
                             top=_top(df, ck, n=5)))
    else:
        charts.append(_chart("customers", "Customers by number of purchases", "bar", None, _need(df, "customer_id", "revenue")))

    # 7 profit vs revenue
    if has_t and "profit" in df:
        m = d.dropna(subset=["profit"]).set_index("date")[["revenue", "profit"]].resample("MS").sum()
        charts.append(_chart("profit_vs_revenue", "Revenue vs profit", "multi",
                             [dict(label=i.strftime("%Y-%m"), revenue=float(r.revenue), profit=float(r.profit)) for i, r in m.iterrows()]))
    else:
        charts.append(_chart("profit_vs_revenue", "Revenue vs profit", "multi", None, _need(df, "date", "revenue", "profit")))

    # 8 discount
    if "discount" in df and "revenue" in df and df["discount"].notna().any():
        dd = df.dropna(subset=["discount", "revenue"])
        mx = dd["discount"].max()
        pct = dd["discount"] * 100 if mx <= 1 else (dd["discount"] if mx <= 100 else None)
        if pct is None:
            bins = pd.qcut(dd["discount"], 4, duplicates="drop")
        else:
            bins = pd.cut(pct, [-0.001, 0, 10, 20, 30, 100], labels=["0%", "1-10%", "11-20%", "21-30%", "30%+"])
        g = dd.groupby(bins, observed=True)["revenue"].agg(["sum", "count"])
        charts.append(_chart("discount", "Revenue by discount level", "bar",
                             [dict(label=str(i), value=float(r["sum"]), orders=int(r["count"])) for i, r in g.iterrows()]))
    else:
        charts.append(_chart("discount", "Revenue by discount level", "bar", None, _need(df, "discount", "revenue")))

    # 9 distribution
    orders, _ = order_table(df)
    if orders is not None and len(orders) >= 10:
        x = orders[orders > 0]
        hi = x.quantile(0.99)
        counts, edges = np.histogram(x.clip(upper=hi), bins=12)
        charts.append(_chart("distribution", "Order value distribution", "bar",
                             [dict(label=f"{edges[i]:,.0f}-{edges[i+1]:,.0f}", value=int(c)) for i, c in enumerate(counts)]))
    else:
        charts.append(_chart("distribution", "Order value distribution", "bar", None, "Needs revenue with at least 10 orders."))

    # 10 growth
    if has_t:
        m = d.set_index("date")["revenue"].resample("MS").sum()
        gr = m.pct_change().replace([np.inf, -np.inf], np.nan).dropna() * 100
        charts.append(_chart("growth", "Month-over-month growth (%)", "bar",
                             [dict(label=i.strftime("%Y-%m"), value=float(v)) for i, v in gr.items()] if len(gr) else None,
                             "Needs at least 2 months of data."))
    else:
        charts.append(_chart("growth", "Month-over-month growth (%)", "bar", None, _need(df, "date", "revenue")))
    return charts


def product_performance(df: pd.DataFrame, n=25):
    if "product" not in df or "revenue" not in df:
        return None
    g = df.dropna(subset=["product"]).groupby("product").agg(revenue=("revenue", "sum"),
        **({"quantity": ("quantity", "sum")} if "quantity" in df else {}),
        **({"profit": ("profit", "sum")} if "profit" in df else {}))
    g = g.sort_values("revenue", ascending=False)
    total = g["revenue"].sum()
    g["share"] = g["revenue"] / total * 100 if total else 0
    cum = g["revenue"].cumsum() / total if total else 0
    g["abc"] = np.where(cum <= 0.8, "A", np.where(cum <= 0.95, "B", "C"))
    if "date" in df and df["date"].notna().any():
        mid = df["date"].min() + (df["date"].max() - df["date"].min()) / 2
        h1 = df[df["date"] <= mid].groupby("product")["revenue"].sum()
        h2 = df[df["date"] > mid].groupby("product")["revenue"].sum()
        gr = ((h2 - h1) / h1.abs().replace(0, np.nan) * 100).reindex(g.index)
        g["growth_pct"] = gr
    g = g.head(n).reset_index()
    return _records(g.replace({np.nan: None}))


def dataset_orders(df: pd.DataFrame, q: str = "", sort: str = "newest", limit: int = 50, offset: int = 0) -> dict:
    """Paginated orders (or rows when no order_id is mapped) from an uploaded dataset."""
    work = df.copy()
    has_order_id = "order_id" in work and work["order_id"].notna().any()
    has_date = "date" in work and work["date"].notna().any()
    has_rev = "revenue" in work

    if q.strip():
        needle = q.strip().lower()
        str_cols = [c for c in ("order_id", "product", "category", "region", "country", "customer_name", "customer_id", "payment_method") if c in work]
        if str_cols:
            mask = pd.Series(False, index=work.index)
            for c in str_cols:
                mask |= work[c].astype(str).str.lower().str.contains(needle, regex=False, na=False)
            work = work[mask]
        else:
            work = work.iloc[0:0]

    if has_order_id:
        work = work.dropna(subset=["order_id"])
        agg_spec: dict = {"lines": ("order_id", "size")}
        if has_date:
            agg_spec["date"] = ("date", "min")
        if has_rev:
            agg_spec["total"] = ("revenue", "sum")
        if "quantity" in work:
            agg_spec["qty"] = ("quantity", "sum")
        for c in ("product", "category", "region", "country", "customer_name", "customer_id", "payment_method"):
            if c in work:
                agg_spec[c] = (c, "first")
        orders = work.groupby("order_id", sort=False).agg(**agg_spec).reset_index()
    else:
        orders = work.reset_index().rename(columns={"index": "_row"})
        orders["order_id"] = (orders["_row"] + 1).astype(str)
        orders["lines"] = 1
        if has_rev:
            orders["total"] = orders["revenue"]
        if "quantity" in orders:
            orders["qty"] = orders["quantity"]

    if sort == "amount" and "total" in orders:
        orders = orders.sort_values("total", ascending=False, na_position="last")
    elif sort == "oldest" and has_date:
        orders = orders.sort_values("date", ascending=True, na_position="last")
    elif has_date:
        orders = orders.sort_values("date", ascending=False, na_position="last")

    total = int(len(orders))
    total_rev = float(orders["total"].sum()) if "total" in orders and total else None
    date_range = None
    if has_date and orders["date"].notna().any():
        date_range = dict(first=str(orders["date"].min().date()), last=str(orders["date"].max().date()))

    page = orders.iloc[offset:offset + limit].copy()
    if "date" in page:
        page["date"] = page["date"].apply(lambda v: str(v.date()) if pd.notna(v) else None)
    page = page.replace({np.nan: None})

    items_by_id: dict[str, list[dict]] = {}
    if has_order_id and len(page):
        sub = work[work["order_id"].isin(page["order_id"])]
        for _, r in sub.iterrows():
            oid = str(r["order_id"])
            items_by_id.setdefault(oid, []).append({
                "product": None if pd.isna(r.get("product")) else str(r.get("product")) if "product" in sub else None,
                "category": None if pd.isna(r.get("category")) else str(r.get("category")) if "category" in sub else None,
                "qty": int(r["quantity"]) if "quantity" in sub and pd.notna(r["quantity"]) else None,
                "revenue": round(float(r["revenue"]), 2) if "revenue" in sub and pd.notna(r["revenue"]) else None,
            })

    rows = []
    for rec in _records(page):
        oid = str(rec.get("order_id", ""))
        rec["items"] = items_by_id.get(oid, [])
        rows.append(rec)

    return dict(total=total, offset=offset, limit=limit, revenue=total_rev, range=date_range, has_order_id=has_order_id, rows=rows)


def dataset_regions(df: pd.DataFrame) -> dict:
    """Regional sales breakdown from an uploaded dataset (uses region, or falls back to country)."""
    field = "region" if "region" in df and df["region"].notna().any() else ("country" if "country" in df and df["country"].notna().any() else None)
    if field is None:
        return dict(available=False, reason="Needs a region or country column mapped.", rows=[])
    if "revenue" not in df:
        return dict(available=False, reason="Needs a revenue/sales column mapped.", rows=[])

    sub = df.dropna(subset=[field])
    agg_spec: dict = {"revenue": ("revenue", "sum"), "orders": ("order_id", "nunique") if "order_id" in sub else ("revenue", "size")}
    if "quantity" in sub:
        agg_spec["units"] = ("quantity", "sum")
    if "category" in sub:
        agg_spec["top_category"] = ("category", lambda s: str(s.mode().iat[0]) if len(s.dropna()) else None)
    if "product" in sub:
        agg_spec["top_product"] = ("product", lambda s: str(s.mode().iat[0]) if len(s.dropna()) else None)

    g = sub.groupby(field).agg(**agg_spec).sort_values("revenue", ascending=False).reset_index()
    total_rev = float(g["revenue"].sum()) if len(g) else 0.0
    g["share"] = (g["revenue"] / total_rev * 100) if total_rev else 0.0
    g = g.rename(columns={field: "region"})
    rows = _records(g.replace({np.nan: None}))
    return dict(available=True, field=field, total_revenue=total_rev, regions=len(rows), rows=rows)
