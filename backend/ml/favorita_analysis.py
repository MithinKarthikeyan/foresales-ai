"""Diagnostics on out-of-fold backtest predictions (never the final test window)."""
import numpy as np
import pandas as pd
from scipy import stats

from . import favorita_features as ff

H = ff.HORIZON


def residual_table(p, folds, pred_by_fold: dict[int, np.ndarray]) -> pd.DataFrame:
    """One row per scored (series, day) in the given folds. pred_by_fold maps fold index -> log1p predictions (n, H)."""
    parts = []
    n = p.shape[0]
    for k, pred in pred_by_fold.items():
        a, b = folds[k]
        scored = np.broadcast_to(p.scored_day[a:b], (n, b - a))
        S = p.sales[:, a:b]
        idx = np.nonzero(scored)
        pl = np.clip(pred, 0, None)
        parts.append(pd.DataFrame({
            "fold": k + 1, "series": idx[0], "h": idx[1] + 1,
            "date": p.dates[a:b][idx[1]], "actual": S[idx], "actual_log": np.log1p(S[idx]), "pred_log": pl[idx],
        }))
    df = pd.concat(parts, ignore_index=True)
    df["resid"] = df["actual_log"] - df["pred_log"]            # positive = under-forecast
    df["weekday"] = df["date"].dt.day_name()
    keys = p.keys
    df["store_type"] = keys["store_type"].to_numpy()[df["series"]]
    df["family"] = keys["family"].to_numpy()[df["series"]]
    df["store_nbr"] = keys["store_nbr"].to_numpy()[df["series"]]
    df["pred"] = np.expm1(df["pred_log"])
    return df


def breakdown(df: pd.DataFrame, by: str) -> list[dict]:
    g = df.assign(sq=df["resid"] ** 2, ae=(df["pred"] - df["actual"]).abs(), err=df["pred"] - df["actual"]).groupby(by)
    out = pd.DataFrame({
        "rmsle": np.sqrt(g["sq"].mean()), "mae": g["ae"].mean(), "bias": g["err"].mean(),
        "mean_sales": g["actual"].mean(), "pct_zero": g["actual"].apply(lambda s: float((s == 0).mean() * 100)), "rows": g.size(),
    }).sort_values("rmsle", ascending=False).reset_index()
    return out.round(4).to_dict("records")


def weekday_check(df: pd.DataFrame) -> dict:
    """Is there a weekday pattern left in the log errors? Mean residual by weekday, plus an effect size and F-test.
    With ~100k rows almost anything is 'significant', so eta-squared (share of error variance explained by weekday)
    is the number to read."""
    order = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    g = df.groupby("weekday")["resid"]
    by_day = [dict(weekday=d, mean_resid=float(g.mean()[d]), se=float(g.std()[d] / np.sqrt(g.size()[d])), rows=int(g.size()[d])) for d in order if d in g.groups]
    groups = [df.loc[df["weekday"] == d, "resid"].to_numpy() for d in order if d in g.groups]
    f, pval = stats.f_oneway(*groups)
    grand = df["resid"].mean()
    ss_between = sum(len(x) * (x.mean() - grand) ** 2 for x in groups)
    ss_total = float(((df["resid"] - grand) ** 2).sum())
    eta2 = float(ss_between / ss_total) if ss_total else 0.0
    by_h = df.groupby("h")["resid"].mean()
    rmsle = float(np.sqrt((df["resid"] ** 2).mean()))
    worst = max(by_day, key=lambda r: abs(r["mean_resid"]))
    verdict = ("No meaningful weekday pattern left." if eta2 < 0.005 else
               "A small weekday pattern remains." if eta2 < 0.02 else "A clear weekday pattern remains: worth adding features or a correction.")
    return dict(by_weekday=by_day, f_stat=float(f), p_value=float(pval), eta_squared=eta2, overall_bias_log=float(grand),
                largest_weekday_bias_log=worst["mean_resid"], largest_weekday=worst["weekday"], rmsle=rmsle, verdict=verdict,
                mean_resid_by_horizon_day={int(h): float(v) for h, v in by_h.items()})


def band_quantiles(df: pd.DataFrame, level: float = 0.8):
    """Split-conformal style: per horizon day, empirical quantiles of the signed log error."""
    lo_q, hi_q = (1 - level) / 2, 1 - (1 - level) / 2
    q = df.groupby("h")["resid"].quantile([lo_q, hi_q]).unstack()
    return q.iloc[:, 0].to_numpy(), q.iloc[:, 1].to_numpy()


def apply_band(pred_log, q_lo, q_hi):
    """pred_log (..., H) -> (lower, upper) in log space. The lower end never goes below log1p(0) = 0."""
    return np.clip(pred_log + q_lo, 0, None), np.clip(pred_log + q_hi, 0, None)


def coverage(df: pd.DataFrame, level: float = 0.8) -> dict:
    """Honest coverage: calibrate on EARLIER folds only, then count how many later actual values land inside.
    Also reports the (optimistic) in-sample figure."""
    folds = sorted(df["fold"].unique())
    held, rows = [], []
    for k in folds[1:]:
        cal, ev = df[df["fold"] < k], df[df["fold"] == k]
        if cal.empty:
            continue
        q_lo, q_hi = band_quantiles(cal, level)
        lo, hi = apply_band(ev["pred_log"].to_numpy(), q_lo[ev["h"].to_numpy() - 1], q_hi[ev["h"].to_numpy() - 1])
        inside = (ev["actual_log"].to_numpy() >= lo - 1e-9) & (ev["actual_log"].to_numpy() <= hi + 1e-9)
        held.append(ev.assign(inside=inside, lo=lo, hi=hi))
        rows.append(dict(fold=int(k), calibrated_on_folds=[int(f) for f in folds if f < k], coverage=float(inside.mean())))
    out = dict(level=level, per_fold_out_of_sample=rows)
    if held:
        h = pd.concat(held)
        out["out_of_sample_coverage"] = float(h["inside"].mean())
        out["by_horizon_day"] = {int(k): float(v) for k, v in h.groupby("h")["inside"].mean().items()}
        out["by_family_worst5"] = {k: float(v) for k, v in h.groupby("family")["inside"].mean().sort_values().head(5).items()}
        out["by_family_best5"] = {k: float(v) for k, v in h.groupby("family")["inside"].mean().sort_values().tail(5).items()}
        out["mean_relative_width"] = float(np.mean((np.expm1(h["hi"]) - np.expm1(h["lo"])) / (np.expm1(h["pred_log"]) + 1)))
    q_lo, q_hi = band_quantiles(df, level)
    lo, hi = apply_band(df["pred_log"].to_numpy(), q_lo[df["h"].to_numpy() - 1], q_hi[df["h"].to_numpy() - 1])
    out["in_sample_coverage"] = float(((df["actual_log"].to_numpy() >= lo - 1e-9) & (df["actual_log"].to_numpy() <= hi + 1e-9)).mean())
    out["q_lo"], out["q_hi"] = q_lo.tolist(), q_hi.tolist()
    return out
