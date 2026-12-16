import numpy as np
import pandas as pd
from .series import build_series


def detect_anomalies(df: pd.DataFrame, top=15) -> dict:
    s, info = build_series(df)
    if s is None:
        return dict(available=False, reason=info["reason"])
    freq = info["freq"]
    if len(s) < (28 if freq == "D" else 12):
        return dict(available=False, reason=f"Only {len(s)} {'days' if freq=='D' else 'weeks'} of data; at least {28 if freq=='D' else 12} are needed to judge what is unusual.")
    if freq == "D":
        from statsmodels.tsa.seasonal import STL
        res = STL(s, period=7, robust=True).fit()
        expected = res.trend + res.seasonal
        resid = s - expected
    else:
        expected = s.rolling(5, center=True, min_periods=3).median()
        resid = s - expected
    med = resid.median()
    mad = (resid - med).abs().median()
    if mad == 0:
        return dict(available=True, anomalies=[], method="robust z-score", note="Sales are extremely regular; nothing unusual found.")
    z = 0.6745 * (resid - med) / mad
    hits = z[z.abs() > 3.5].abs().sort_values(ascending=False).head(top).index
    rows = [dict(date=str(d.date()), actual=float(s[d]), expected=float(expected[d]), z=round(float(z[d]), 2),
                 direction="spike" if z[d] > 0 else "drop") for d in sorted(hits)]
    return dict(available=True, anomalies=rows, granularity=freq, method="Robust z-score on seasonal-trend residuals (|z| > 3.5)", notes=info["notes"])
