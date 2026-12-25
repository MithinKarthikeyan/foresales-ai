"""Business insights from COMPUTED statistics only.

Pipeline: dataset -> facts (aggregates) -> rule-based insights (always works)
-> optional Gemini rewrite of the same facts. Gemini output is rejected if it
contains any number that is not in the facts, so it cannot invent figures.
The AI never sees raw rows.
"""
import re

import numpy as np
import pandas as pd

from analytics import kpis as K
from ml.anomaly import detect_anomalies
from . import gemini


def fmt(v, kind="money"):
    if v is None:
        return "n/a"
    if kind == "percent":
        return f"{v:.1f}%"
    if abs(v) >= 1e6:
        return f"{v:,.0f} ({v/1e6:.2f}M)"
    if abs(v) >= 1e4:
        return f"{v:,.0f} ({v/1e3:.1f}K)"
    return f"{v:,.2f}" if isinstance(v, float) and v != int(v) else f"{v:,.0f}"


def build_facts(df: pd.DataFrame) -> dict:
    facts = {"kpis": {}, "unavailable": []}
    for k in K.compute_kpis(df):
        if k["available"]:
            facts["kpis"][k["key"]] = dict(label=k["label"], value=k["value"], format=k["format"], hint=k.get("hint"))
        else:
            facts["unavailable"].append(f"{k['label']}: {k['reason']}")
    total = df["revenue"].sum() if "revenue" in df else None
    for field in ("product", "category", "region", "country"):
        if field in df and total:
            g = df.dropna(subset=[field]).groupby(field)["revenue"].sum().sort_values(ascending=False)
            if len(g):
                facts[field] = dict(count=int(len(g)),
                                    top=[dict(name=str(i), revenue=float(v), share=float(v / total * 100)) for i, v in g.head(5).items()],
                                    bottom=[dict(name=str(i), revenue=float(v), share=float(v / total * 100)) for i, v in g.tail(3).items()] if len(g) > 5 else [])
    if "date" in df and "revenue" in df and df["date"].notna().any():
        d = df.dropna(subset=["date", "revenue"])
        m = d.set_index("date")["revenue"].resample("MS").sum()
        facts["period"] = dict(start=str(d["date"].min().date()), end=str(d["date"].max().date()), months=int(len(m)))
        cov = K.month_coverage(d)
        full = m[cov.reindex(m.index).fillna(0) >= 0.9]
        partial = [i.strftime("%Y-%m") for i in m.index if i not in full.index]
        if len(full) >= 2:
            best, worst = full.idxmax(), full.idxmin()
            facts["months"] = dict(best=dict(month=best.strftime("%Y-%m"), revenue=float(full.max())),
                                   worst=dict(month=worst.strftime("%Y-%m"), revenue=float(full.min())),
                                   partial_months_excluded=partial)
        wd = d.groupby(d["date"].dt.day_name())["revenue"].mean()
        if len(wd) >= 5:
            facts["weekday"] = dict(best=wd.idxmax(), worst=wd.idxmin())
    g = K.growth(df)
    if g:
        facts["growth"] = g
    ck = "customer_id" if "customer_id" in df else ("customer_name" if "customer_name" in df else None)
    if ck and "revenue" in df:
        counts = df.dropna(subset=[ck]).groupby(ck).size()
        facts["customers"] = dict(unique=int(len(counts)), one_time_share=float((counts == 1).mean() * 100),
                                  top10_share=float(df.groupby(ck)["revenue"].sum().nlargest(max(1, int(len(counts) * 0.1))).sum() / total * 100) if total else None)
    an = detect_anomalies(df)
    if an.get("available"):
        facts["anomalies"] = dict(count=len(an["anomalies"]),
                                  examples=[dict(date=a["date"], direction=a["direction"], actual=a["actual"], expected=a["expected"]) for a in an["anomalies"][:3]])
    return facts


def rule_insights(facts: dict) -> list[dict]:
    out = []
    k = facts["kpis"]
    def add(cat, title, text, sev="info"):
        out.append(dict(category=cat, title=title, text=text, severity=sev))

    if "total_revenue" in k:
        p = facts.get("period")
        span = f" between {p['start']} and {p['end']}" if p else ""
        extra = f" across {fmt(k['total_orders']['value'], 'n')} orders" if "total_orders" in k else ""
        aov = f", with an average order value of {fmt(k['aov']['value'])}" if "aov" in k else ""
        add("Overview", "Business performance", f"The dataset records total revenue of {fmt(k['total_revenue']['value'])}{extra}{span}{aov}.")
    if "growth" in facts:
        g = facts["growth"]
        up = g["value"] >= 0
        add("Trends", "Month-over-month change", f"Revenue in {g['period']} was {abs(g['value']):.1f}% {'higher' if up else 'lower'} than in {g['previous']}.",
            "positive" if up else "warning")
    if "months" in facts:
        m = facts["months"]
        add("Trends", "Best and weakest months", f"Among complete months, the strongest was {m['best']['month']} ({fmt(m['best']['revenue'])}) and the weakest was {m['worst']['month']} ({fmt(m['worst']['revenue'])})."
            + (f" Partial months ({', '.join(m['partial_months_excluded'])}) were excluded from this comparison." if m.get("partial_months_excluded") else ""))
    if "weekday" in facts:
        add("Trends", "Weekly pattern", f"On average, {facts['weekday']['best']} is the strongest sales day and {facts['weekday']['worst']} the weakest.")
    for field, label, plural in (("product", "product", "products"), ("category", "category", "categories"), ("region", "region", "regions"), ("country", "country", "countries")):
        if field in facts:
            f = facts[field]
            t = f["top"][0]
            add("Products" if field in ("product", "category") else "Regions", f"Top {label}",
                f"'{t['name']}' leads with {fmt(t['revenue'])} ({t['share']:.1f}% of revenue) among {f['count']} {label if f['count'] == 1 else plural}.")
            if t["share"] >= 50 and f["count"] > 1:
                add("Risks", f"Revenue concentrated in one {label}", f"A single {label} ('{t['name']}') generates {t['share']:.1f}% of revenue. A drop there would hit the business hard.", "warning")
            if f["bottom"]:
                b = f["bottom"][-1]
                add("Products" if field in ("product", "category") else "Regions", f"Weakest {label}", f"'{b['name']}' contributes only {fmt(b['revenue'])} ({b['share']:.2f}% of revenue).")
    if "margin" in k:
        v = k["margin"]["value"]
        add("Profit", "Profit margin", f"The overall profit margin is {v:.1f}%." + (" The business is selling at a loss overall." if v < 0 else ""), "warning" if v < 5 else "info")
    if "customers" in facts:
        c = facts["customers"]
        add("Customers", "Customer behaviour", f"{c['one_time_share']:.1f}% of {fmt(c['unique'], 'n')} customers bought only once." + (f" The top 10% of customers account for {c['top10_share']:.1f}% of revenue." if c.get("top10_share") else ""),
            "warning" if c["one_time_share"] > 70 else "info")
    if "anomalies" in facts:
        a = facts["anomalies"]
        if a["count"]:
            e = a["examples"][0]
            add("Anomalies", "Unusual sales days", f"{a['count']} days look unusual (for example {e['date']}: a {e['direction']} with {fmt(e['actual'])} against an expected {fmt(e['expected'])}).", "warning")
        else:
            add("Anomalies", "Unusual sales days", "No unusual sales days were detected.")
    for u in facts["unavailable"][:4]:
        add("Data", "Not available", u)

    sug = []
    if "category" in facts and facts["category"]["top"][0]["share"] >= 50:
        sug.append("Diversify: grow the smaller categories so revenue depends less on one category.")
    if "customers" in facts and facts["customers"]["one_time_share"] > 60:
        sug.append("Improve repeat purchases with follow-up offers, loyalty rewards or re-engagement emails.")
    if "growth" in facts and facts["growth"]["value"] < 0:
        sug.append("Investigate the recent revenue decline: check stock-outs, pricing changes, marketing spend and seasonality.")
    if "anomalies" in facts and facts["anomalies"]["count"]:
        sug.append("Review the unusual days to see whether they were promotions, outages or data errors.")
    if "margin" in k and k["margin"]["value"] < 10:
        sug.append("Review pricing, discounts and costs: the profit margin is thin.")
    for s in sug:
        add("Suggestions", "Suggested action", s)
    return out


def facts_to_text(facts: dict) -> str:
    L = []
    for key, v in facts["kpis"].items():
        L.append(f"{v['label']}: {fmt(v['value'], 'percent' if v['format']=='percent' else 'money')}")
    for f in ("period", "growth", "months", "weekday", "customers", "anomalies"):
        if f in facts:
            L.append(f"{f}: {facts[f]}")
    for f in ("product", "category", "region", "country"):
        if f in facts:
            L.append(f"{f} (count {facts[f]['count']}): top {facts[f]['top']}; bottom {facts[f]['bottom']}")
    return "\n".join(L)


_NUM = re.compile(r"(\d[\d,]*\.?\d*)\s*([KMB])?(?![a-zA-Z])")
_UNIT = {"K": 1e3, "M": 1e6, "B": 1e9}


def _numbers(text: str) -> list[tuple[str, float]]:
    out = []
    for raw, unit in _NUM.findall(text):
        clean = raw.replace(",", "").rstrip(".")
        try:
            val = float(clean) * _UNIT.get(unit, 1.0)
            out.append((clean, val))
        except ValueError:
            pass
    return out


def grounded(answer: str, facts_text: str) -> tuple[bool, list[str]]:
    allowed_pairs = _numbers(facts_text)
    allowed_raw = {raw for raw, _ in allowed_pairs}
    allowed_f = [abs(val) for _, val in allowed_pairs]
    bad = []
    for raw, x in _numbers(answer):
        ax = abs(x)
        if raw in allowed_raw or (ax == int(ax) and ax <= 12):
            continue
        if any(abs(ax - a) <= max(0.06, a * 0.015) for a in allowed_f):
            continue
        bad.append(raw)
    return (not bad), bad


SYSTEM = ("You are a careful business analyst. Using ONLY the statistics provided, write short business insights. "
          "Rules: never invent or estimate numbers; copy numbers exactly as given; do not claim causes - say what the data shows and, "
          "where useful, what to investigate; no figures that are not in the data. Output markdown with these headings and 1-3 bullets each: "
          "## Summary, ## Trends, ## Products and categories, ## Customers and regions, ## Risks, ## Suggestions. "
          "Skip a heading if the data does not support it.")


def generate(df: pd.DataFrame, use_ai: bool = True) -> dict:
    facts = build_facts(df)
    rules = rule_insights(facts)
    res = dict(source="rules", insights=rules, ai_text=None, notice=None)
    if not use_ai:
        return res
    if not gemini.available():
        res["notice"] = "AI is not configured, showing rule-based insights computed from your data."
        return res
    try:
        text = gemini.call(SYSTEM, "STATISTICS\n" + facts_to_text(facts), max_tokens=900)
        ok, bad = grounded(text, facts_to_text(facts))
        if ok:
            res.update(source="ai", ai_text=text)
        else:
            res["notice"] = "AI wording was rejected because it contained figures not found in your data; showing rule-based insights."
    except Exception as exc:
        res["notice"] = f"The AI service is unavailable ({exc}). Showing rule-based insights."
    return res
