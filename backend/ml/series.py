"""Turn a canonical dataset into a clean regular time series."""
import numpy as np
import pandas as pd


def build_series(df: pd.DataFrame, value="revenue"):
    """Return (series, info). Series has a regular DatetimeIndex, or None."""
    if "date" not in df or value not in df:
        return None, dict(reason="Needs a date column and a revenue column.")
    d = df.dropna(subset=["date", value])
    if d.empty:
        return None, dict(reason="No rows have both a valid date and a revenue value.")
    daily = d.groupby(d["date"].dt.normalize())[value].sum().sort_index()
    full = pd.date_range(daily.index.min(), daily.index.max(), freq="D")
    s = daily.reindex(full)
    notes = []

    # Partial first/last days (e.g. an export cut in the middle of a day).
    if len(s) >= 10:
        last_ref = s.iloc[-8:-1].median()
        if last_ref > 0 and s.iloc[-1] < 0.5 * last_ref:
            notes.append(f"Dropped the last day ({s.index[-1].date()}): it looks incomplete.")
            s = s.iloc[:-1]
        first_ref = s.iloc[1:8].median()
        if first_ref > 0 and s.iloc[0] < 0.5 * first_ref:
            notes.append(f"Dropped the first day ({s.index[0].date()}): it looks incomplete.")
            s = s.iloc[1:]

    gaps = int(s.isna().sum())
    if gaps:
        notes.append(f"{gaps} calendar days had no sales and were treated as 0.")
    s = s.fillna(0.0)

    freq = "D"
    if len(s) >= 28 and (s == 0).mean() > 0.3:
        s = s.resample("W-SUN").sum()
        # drop the trailing partial week
        if len(s) > 1 and d["date"].max().normalize() < s.index[-1]:
            s = s.iloc[:-1]
        freq = "W"
        notes.append("Many days have no sales, so the data was aggregated to weekly totals.")
    s = s.asfreq("D" if freq == "D" else "W-SUN")
    return s, dict(freq=freq, points=len(s), start=str(s.index[0].date()), end=str(s.index[-1].date()), notes=notes)
