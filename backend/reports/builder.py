"""Collect everything a report needs from the SAME functions the dashboard uses."""
import pandas as pd

from analytics import kpis as K
from ai import insights as I
from ml.anomaly import detect_anomalies
from ml.forecast import run_forecast
from ml.segment import segment_customers
from ml.series import build_series
from datasets.canonical import quality_report


def collect(df: pd.DataFrame, raw: pd.DataFrame, meta: dict, mapping: dict, use_ai: bool = True) -> dict:
    charts = {c["key"]: c for c in K.compute_charts(df)}
    ins = I.generate(df, use_ai=use_ai)
    s, info = build_series(df)
    fc = run_forecast(s, info["freq"], 14) if s is not None else dict(available=False, reason=info["reason"])
    return dict(
        meta=meta,
        mapping={f: (m["column"] if isinstance(m, dict) else m) for f, m in mapping.items() if m},
        quality=quality_report(raw, mapping),
        kpis=K.compute_kpis(df),
        charts=charts,
        insights=ins,
        anomalies=detect_anomalies(df),
        segments=segment_customers(df),
        products=K.product_performance(df, 15),
        forecast=fc,
    )


def money(v):
    return "-" if v is None else (f"{v:,.2f}" if abs(v) < 1000 or v != int(v) else f"{v:,.0f}")


def kpi_text(k):
    if not k["available"]:
        return "Not available"
    v = k["value"]
    return f"{v:.2f}%" if k["format"] == "percent" else (f"{v:,.0f}" if k["format"] == "number" else money(v))
