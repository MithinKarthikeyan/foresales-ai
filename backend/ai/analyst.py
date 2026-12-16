"""Natural-language data analyst.

A question becomes a structured query spec (rules first, Gemini only when the
rules are unsure), the spec is validated against the columns that exist, and
the answer is computed with pandas. Gemini never writes the numbers.
"""
import json
import re

import numpy as np
import pandas as pd

from analytics import kpis as K
from ml.anomaly import detect_anomalies
from ml.forecast import run_forecast
from ml.series import build_series
from . import gemini

METRICS = {"revenue": "revenue", "profit": "profit", "quantity": "units sold", "orders": "orders", "aov": "average order value", "customers": "unique customers"}
GROUPS = ["product", "category", "region", "country", "customer", "payment_method", "month", "year", "day", "weekday", "none"]
MONTHS = {m: i + 1 for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"])}

M_WORDS = [("profit", "profit"), ("margin", "profit"), ("quantity", "quantity"), ("units", "quantity"), ("how many orders", "orders"),
           ("number of orders", "orders"), ("orders", "orders"), ("average order", "aov"), ("aov", "aov"), ("unique customers", "customers"),
           ("how many customers", "customers")]
G_WORDS = [("product", "product"), ("item", "product"), ("categor", "category"), ("region", "region"), ("state", "region"),
           ("country", "country"), ("customer", "customer"), ("payment", "payment_method"), ("month", "month"), ("year", "year"),
           ("weekday", "weekday"), ("day of the week", "weekday"), ("daily", "day"), ("by day", "day")]


def parse_rules(q: str) -> dict:
    ql = q.lower()
    spec = dict(intent="aggregate", metric="revenue", group_by="none", top_n=None, order="desc", filters={}, confident=False)
    if re.search(r"unusual|anomal|outlier|strange|spike|abnormal", ql):
        return dict(spec, intent="anomaly", confident=True)
    if re.search(r"forecast|predict|next \d+|next (week|month)|future", ql):
        m = re.search(r"next (\d+)", ql)
        return dict(spec, intent="forecast", days=int(m.group(1)) if m else (30 if "month" in ql else 14), confident=True)
    for w, m in M_WORDS:
        if w in ql:
            spec["metric"] = m
            spec["confident"] = True
            break
    for w, g in G_WORDS:
        if w in ql:
            spec["group_by"] = g
            spec["confident"] = True
            break
    if re.search(r"trend|over time|growth|monthly|per month|each month", ql):
        spec.update(intent="trend", group_by="month", confident=True)
    if re.search(r"best[- ]performing month|best month|worst month|highest month|which month", ql):
        spec["group_by"] = "month"; spec["confident"] = True
    if re.search(r"compare|comparison", ql) and spec["group_by"] == "none":
        spec["group_by"] = "category"; spec["confident"] = True
    if re.search(r"summary|overview|performance overall|how (are|is) (we|my|the)", ql) and spec["group_by"] == "none":
        spec.update(intent="summary", confident=True)
    if re.search(r"lowest|worst|least|poor|bottom|weakest|underperform", ql):
        spec["order"] = "asc"
    n = re.search(r"(?:top|bottom|best|worst|lowest|highest)\s+(\d+)", ql)
    if n:
        spec["top_n"] = int(n.group(1))
    if re.search(r"total|overall|in total", ql) and spec["group_by"] == "none":
        spec["confident"] = True
    return spec


def extract_filters(q: str, df: pd.DataFrame) -> dict:
    f, ql = {}, q.lower()
    ql = re.sub(r"\b(top|bottom|best|worst|lowest|highest)\s+(\d+\s+)?", " ", ql)  # 'top 5' is a ranking, not a value
    for field in ("category", "region", "country", "payment_method"):
        if field in df:
            vals = [v for v in df[field].dropna().unique() if 2 < len(str(v)) <= 40]
            if len(vals) > 1000:
                continue
            hit = [str(v) for v in sorted(vals, key=lambda v: -len(str(v))) if re.search(rf"\b{re.escape(str(v).lower())}\b", ql)]
            if hit:
                f[field] = hit[:5]
    y = re.search(r"\b(20\d\d|19\d\d)\b", ql)
    if y:
        f["year"] = int(y.group(1))
    for name, num in MONTHS.items():
        if re.search(rf"\b(in|during|for|of) {name}\b", ql):
            f["month"] = num
    return f


def llm_spec(q: str, available: list[str]) -> dict | None:
    if not gemini.available():
        return None
    sys = ("Convert the user's question about a sales dataset into JSON only. Keys: intent (aggregate|trend|anomaly|forecast|summary), "
           f"metric (one of {list(METRICS)}), group_by (one of {GROUPS}), top_n (int or null), order (asc|desc). "
           f"Available data fields: {available}. Use only these fields.")
    try:
        d = json.loads(gemini.call(sys, q, max_tokens=200, temperature=0, json_mode=True, timeout=20))
    except Exception:
        return None
    if d.get("metric") not in METRICS or d.get("group_by") not in GROUPS:
        return None
    return dict(intent=d.get("intent", "aggregate"), metric=d["metric"], group_by=d["group_by"], top_n=d.get("top_n"), order=d.get("order", "desc"), filters={}, confident=True)


# --------------------------------------------------------------- execute
def _metric_series(df, metric, group):
    """Return (value series indexed by group, error)."""
    if metric in ("revenue", "profit", "quantity"):
        col = {"revenue": "revenue", "profit": "profit", "quantity": "quantity"}[metric]
        if col not in df:
            return None, f"Your dataset has no {METRICS[metric] if metric != 'revenue' else 'revenue'} column mapped, so I can't calculate that."
        return (df.groupby(group)[col].sum() if group is not None else pd.Series({"Total": df[col].sum()})), None
    if metric == "orders":
        if "order_id" in df:
            return (df.groupby(group)["order_id"].nunique() if group is not None else pd.Series({"Total": df["order_id"].nunique()})), None
        return (df.groupby(group).size() if group is not None else pd.Series({"Total": len(df)})), None
    if metric == "aov":
        if "revenue" not in df:
            return None, "Average order value needs a revenue column."
        if group is None:
            o, _ = K.order_table(df)
            return pd.Series({"Total": o.mean()}), None
        if "order_id" in df:
            per = df.groupby(group + ["order_id"])["revenue"].sum().groupby(level=list(range(len(group)))).mean()
            return per, None
        return df.groupby(group)["revenue"].mean(), None
    if metric == "customers":
        ck = "customer_id" if "customer_id" in df else ("customer_name" if "customer_name" in df else None)
        if not ck:
            return None, "Your dataset has no customer column mapped."
        return (df.groupby(group)[ck].nunique() if group is not None else pd.Series({"Total": df[ck].nunique()})), None
    return None, "Unsupported metric."


def run(df: pd.DataFrame, q: str, spec: dict | None = None) -> dict:
    spec = spec or parse_rules(q)
    pre = extract_filters(q, df)
    if not spec.get("confident") and pre and spec["group_by"] == "none":
        spec["confident"] = True   # e.g. "revenue of kurta in May" is a filtered total
    if not spec.get("confident"):
        alt = llm_spec(q, [c for c in df.columns])
        if alt:
            spec = alt
    spec["filters"] = {**spec.get("filters", {}), **extract_filters(q, df)}
    work = df
    for field in ("category", "region", "country", "payment_method"):
        if field in spec["filters"] and field in work:
            work = work[work[field].isin(spec["filters"][field])]
    if "date" in work:
        if "year" in spec["filters"]:
            work = work[work["date"].dt.year == spec["filters"]["year"]]
        if "month" in spec["filters"]:
            work = work[work["date"].dt.month == spec["filters"]["month"]]
    applied = {k: v for k, v in spec["filters"].items()}
    if work.empty:
        return dict(source="analytics", answer="No rows match those filters.", tables=[], chart=None, spec=spec)

    intent = spec["intent"]
    if intent == "anomaly":
        a = detect_anomalies(work)
        if not a.get("available"):
            return dict(source="analytics", answer=a["reason"], tables=[], chart=None, spec=spec)
        rows = a["anomalies"]
        txt = (f"I found {len(rows)} unusual days. The biggest: {rows[0]['date']} ({rows[0]['direction']}, {rows[0]['actual']:,.0f} vs expected {rows[0]['expected']:,.0f})."
               if rows else "No unusual sales days were detected.")
        return dict(source="analytics", answer=txt, spec=spec, chart=None,
                    tables=[dict(title="Unusual days", columns=["date", "direction", "actual", "expected", "z"], rows=rows)] if rows else [])
    if intent == "forecast":
        s, info = build_series(work)
        if s is None:
            return dict(source="analytics", answer=info["reason"], tables=[], chart=None, spec=spec)
        f = run_forecast(s, info["freq"], spec.get("days", 14))
        if not f["available"]:
            return dict(source="analytics", answer=f["reason"], tables=[], chart=None, spec=spec)
        tot = sum(r["predicted"] for r in f["forecast"])
        return dict(source="analytics", spec=spec, tables=[],
                    answer=f"Estimated revenue for the next {len(f['forecast'])} {'days' if f['granularity']=='D' else 'weeks'} is about {tot:,.0f} using {f['chosen']['label']}. {f['chosen']['reason']} These are predictions, not actual results.",
                    chart=dict(type="line", data=[dict(label=r["date"], value=r["predicted"]) for r in f["forecast"]]))
    if intent == "summary":
        ks = [k for k in K.compute_kpis(work) if k["available"]]
        return dict(source="analytics", spec=spec, chart=None,
                    answer="Here is the overall picture: " + "; ".join(f"{k['label']} {k['value']:,.2f}" if isinstance(k["value"], float) else f"{k['label']} {k['value']:,}" for k in ks[:6]) + ".",
                    tables=[dict(title="Key figures", columns=["label", "value"], rows=[dict(label=k["label"], value=k["value"]) for k in ks])])

    metric, gb = spec["metric"], spec["group_by"]
    need = {"revenue": "revenue", "profit": "profit", "quantity": "quantity"}.get(metric)
    if need and need not in df:
        return dict(source="analytics", answer=f"Your dataset has no {METRICS[metric] if metric != 'revenue' else 'revenue'} column mapped, so I can't calculate that.", tables=[], chart=None, spec=spec)
    gcols = None
    work = work.copy()
    if gb in ("month", "year", "day", "weekday"):
        if "date" not in work:
            return dict(source="analytics", answer="That needs a date column, which isn't mapped in this dataset.", tables=[], chart=None, spec=spec)
        d = work["date"].dropna()
        work = work.loc[d.index]
        work["_g"] = {"month": d.dt.strftime("%Y-%m"), "year": d.dt.year.astype(str), "day": d.dt.strftime("%Y-%m-%d"), "weekday": d.dt.day_name()}[gb]
        gcols = ["_g"]
    elif gb == "customer":
        ck = "customer_id" if "customer_id" in work else ("customer_name" if "customer_name" in work else None)
        if not ck:
            return dict(source="analytics", answer="Your dataset has no customer column mapped.", tables=[], chart=None, spec=spec)
        work["_g"] = work[ck]; gcols = ["_g"]
    elif gb != "none":
        if gb not in work:
            return dict(source="analytics", answer=f"Your dataset has no {gb.replace('_', ' ')} column mapped, so I can't break the data down that way.", tables=[], chart=None, spec=spec)
        work["_g"] = work[gb]; gcols = ["_g"]

    ser, err = _metric_series(work, metric, gcols)
    if err:
        return dict(source="analytics", answer=err, tables=[], chart=None, spec=spec)
    label = METRICS[metric]
    note = (" (filtered: " + ", ".join(f"{k}={v}" for k, v in applied.items()) + ")") if applied else ""
    if gcols is None:
        v = float(ser.iloc[0])
        return dict(source="analytics", spec=spec, chart=None, tables=[],
                    answer=f"Total {label}: {v:,.2f}{note}." if metric != "orders" else f"Total orders: {int(v):,}{note}.")

    ser = ser.dropna()
    ser = ser[ser.index.notna()]
    time_group = gb in ("month", "year", "day")
    if time_group:
        ser = ser.sort_index()
    else:
        ser = ser.sort_values(ascending=spec["order"] == "asc")
    n = spec.get("top_n") or (None if time_group else 10)
    shown = ser.head(n) if n and not time_group else ser
    total = ser.sum() if metric in ("revenue", "profit", "quantity", "orders") else None
    rows = [dict(rank=i + 1, name=str(k), value=float(v), share=(float(v / total * 100) if total else None)) for i, (k, v) in enumerate(shown.items())]
    if time_group:
        cmp = ser
        extra = ""
        if gb == "month" and "date" in df:
            cov = K.month_coverage(df)
            partial = [i.strftime("%Y-%m") for i, c in cov.items() if c < 0.9]
            ok = ser[[i not in partial for i in ser.index]]
            if len(ok) >= 2 and len(ok) < len(ser):
                cmp, extra = ok, f" (partial months {', '.join(p for p in partial if p in ser.index)} left out of the comparison)"
        best, worst = cmp.idxmax(), cmp.idxmin()
        text = f"{label.capitalize()} by {gb}{note}: highest in {best} ({cmp.max():,.2f}), lowest in {worst} ({cmp.min():,.2f}){extra}."
        if len(ser) >= 3:
            first, last = ser.iloc[0], ser.iloc[-1]
            text += f" It went from {first:,.2f} to {last:,.2f} over the period."
    else:
        top = shown.index[0]
        word = "Lowest" if spec["order"] == "asc" else "Highest"
        text = f"{word} {label} by {gb.replace('_', ' ')}{note}: '{top}' with {shown.iloc[0]:,.2f}" + (f" ({shown.iloc[0]/total*100:.1f}% of the total)." if total else ".")
    chart = dict(type="line" if time_group and len(shown) > 2 else "bar", data=[dict(label=r["name"], value=r["value"]) for r in rows])
    return dict(source="analytics", answer=text, spec=spec, chart=chart,
                tables=[dict(title=f"{label.capitalize()} by {gb.replace('_', ' ')}", columns=["rank", "name", "value", "share"], rows=rows)])
