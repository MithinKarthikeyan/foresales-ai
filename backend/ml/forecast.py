"""Auto-selecting forecaster: baselines + statistical + ML models, a stacking
ensemble, rolling-origin backtesting, optional Optuna tuning.

A model is only used if it beats the best naive baseline on backtest. If not,
the baseline is used and the result says so. Nothing is forecast when the
history is too short to validate.
"""
import time
import warnings

import numpy as np
import pandas as pd
from scipy.optimize import nnls
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings("ignore")

BASELINES = ["naive_last", "mean_recent", "seasonal_naive"]
LABELS = {
    "naive_last": "Repeat last value", "mean_recent": "Average of recent days", "seasonal_naive": "Same weekday last week",
    "ets": "Exponential smoothing (ETS)", "theta": "Theta", "ridge": "Ridge regression",
    "rf": "Random forest", "lgbm": "LightGBM", "stack": "Stacked ensemble", "avg_top3": "Average of top 3",
}
MIN_POINTS = {"D": 42, "W": 26}
MAX_FOLDS = 5


def season(freq):
    return 7 if freq == "D" else 1


def horizon_for(n, freq):
    return min(14, max(7, n // 6)) if freq == "D" else min(8, max(4, n // 6))


# ------------------------------------------------------------ features
def _lags(n, freq):
    if freq == "D":
        return [1, 7, 14] if n >= 56 else [1, 7]
    return [1, 2, 4]


def _feat(hist, date, lags, freq):
    row = [hist[-l] for l in lags]
    w = 7 if freq == "D" else 4
    row.append(float(np.mean(hist[-w:])))
    if freq == "D":
        row += [1.0 if date.day_of_week == k else 0.0 for k in range(7)]
        row.append(1.0 if date.day >= 25 or date.day <= 2 else 0.0)
    return row


def _train_xy(y, lags, freq):
    vals = y.values.astype(float)
    start = max(lags)
    X, t = [], []
    for i in range(start, len(vals)):
        X.append(_feat(list(vals[:i]), y.index[i], lags, freq))
        t.append(vals[i])
    return np.array(X), np.array(t)


def _make_estimator(name, params, n):
    p = params or {}
    if name == "ridge":
        return make_pipeline(StandardScaler(), Ridge(alpha=p.get("alpha", 3.0)))
    if name == "rf":
        return RandomForestRegressor(n_estimators=200, max_depth=p.get("max_depth", 4),
                                     min_samples_leaf=p.get("min_samples_leaf", 3), random_state=42, n_jobs=1)
    if name == "lgbm":
        import lightgbm as lgb
        return lgb.LGBMRegressor(n_estimators=250, learning_rate=0.03, num_leaves=15, min_child_samples=10,
                                 subsample=0.8, subsample_freq=1, colsample_bytree=0.8, random_state=42, verbose=-1, n_jobs=1)
    raise ValueError(name)


def _recursive(model, y, h, lags, freq):
    hist = list(y.values.astype(float))
    idx = pd.date_range(y.index[-1], periods=h + 1, freq=y.index.freq or ("D" if freq == "D" else "W-SUN"))[1:]
    out = []
    for date in idx:
        x = np.array([_feat(hist, date, lags, freq)])
        v = max(0.0, float(model.predict(x)[0]))
        out.append(v)
        hist.append(v)
    return np.array(out)


# ------------------------------------------------------------- models
def fit_forecast(name, y, h, freq, params=None):
    vals = y.values.astype(float)
    n, m = len(vals), season(freq)
    if name == "naive_last":
        return np.repeat(vals[-1], h)
    if name == "mean_recent":
        return np.repeat(vals[-(7 if freq == "D" else 4):].mean(), h)
    if name == "seasonal_naive":
        if m == 1 or n < m:
            return np.repeat(vals[-1], h)
        return np.array([vals[-m + (i % m)] for i in range(h)])
    if name == "ets":
        from statsmodels.tsa.holtwinters import ExponentialSmoothing
        seasonal = "add" if (m > 1 and n >= 2 * m) else None
        fit = ExponentialSmoothing(y, trend="add", damped_trend=True, seasonal=seasonal,
                                   seasonal_periods=m if seasonal else None, initialization_method="estimated").fit()
        return np.maximum(np.asarray(fit.forecast(h)), 0)
    if name == "theta":
        from statsmodels.tsa.forecasting.theta import ThetaModel
        period = m if (m > 1 and n >= 2 * m) else 1
        fit = ThetaModel(y, period=period, deseasonalize=period > 1).fit()
        return np.maximum(np.asarray(fit.forecast(h)), 0)
    if name in ("ridge", "rf", "lgbm"):
        lags = _lags(n, freq)
        X, t = _train_xy(y, lags, freq)
        if len(t) < 10:
            raise ValueError("too few training rows")
        est = _make_estimator(name, params, n).fit(X, t)
        return _recursive(est, y, h, lags, freq)
    raise ValueError(name)


def candidate_names(n, freq):
    names = list(BASELINES) + ["ets", "theta", "ridge", "rf"]
    if n >= 180:
        try:
            import lightgbm  # noqa: F401
            names.append("lgbm")
        except ImportError:
            pass
    return names


# ---------------------------------------------------------- evaluation
def err_stats(actual, pred, scale_mae=None):
    a, p = np.asarray(actual, float), np.asarray(pred, float)
    e = a - p
    mae = float(np.mean(np.abs(e)))
    denom = (np.abs(a) + np.abs(p))
    smape = float(np.mean(np.where(denom == 0, 0, 2 * np.abs(e) / np.where(denom == 0, 1, denom))) * 100)
    return dict(mae=mae, rmse=float(np.sqrt(np.mean(e ** 2))), smape=smape, bias=float(np.mean(-e)))


def make_folds(n, h):
    k = min(MAX_FOLDS, (n - 28) // h)
    return [(n - (k - i) * h, n - (k - i - 1) * h) for i in range(k)] if k >= 2 else []


def backtest(y, freq, h, names, params_by_model=None, folds=None):
    folds = folds or make_folds(len(y), h)
    oof = {nm: [] for nm in names}
    actual = [y.values[b:e].astype(float) for b, e in folds]
    failed = {}
    for nm in names:
        for fi, (b, e) in enumerate(folds):
            try:
                p = fit_forecast(nm, y.iloc[:b], e - b, freq, (params_by_model or {}).get(nm))
                oof[nm].append(np.asarray(p, float))
            except Exception as exc:
                failed[nm] = str(exc)[:120]
                oof[nm] = None
                break
    return folds, actual, {k: v for k, v in oof.items() if v is not None}, failed


def _pool(parts):
    return np.concatenate(parts)


def stack_weights(oof, names, train_idx):
    X = np.column_stack([_pool([oof[nm][i] for i in train_idx]) for nm in names])
    return X


def fit_weights(oof, actual, names, idx):
    X = np.column_stack([np.concatenate([oof[nm][i] for i in idx]) for nm in names])
    t = np.concatenate([actual[i] for i in idx])
    w, _ = nnls(X, t)
    s = w.sum()
    return (w / s) if s > 0 else np.repeat(1 / len(names), len(names))


def lofo_stack(oof, actual, names):
    """Out-of-fold stacked predictions: weights for fold i are learned on the OTHER folds only."""
    k = len(actual)
    parts = []
    for i in range(k):
        w = fit_weights(oof, actual, names, [j for j in range(k) if j != i])
        parts.append(np.column_stack([oof[nm][i] for nm in names]) @ w)
    return parts


def tune(name, y, freq, h, folds, trials=15, seconds=25):
    """Optuna search with the same walk-forward folds. Returns best params."""
    import optuna
    optuna.logging.set_verbosity(optuna.logging.WARNING)

    def objective(trial):
        if name == "ridge":
            params = dict(alpha=trial.suggest_float("alpha", 1e-2, 1e3, log=True))
        else:
            params = dict(max_depth=trial.suggest_int("max_depth", 2, 8), min_samples_leaf=trial.suggest_int("min_samples_leaf", 1, 8))
        errs = []
        for b, e in folds:
            p = fit_forecast(name, y.iloc[:b], e - b, freq, params)
            errs.append(np.mean(np.abs(y.values[b:e] - p)))
        return float(np.mean(errs))

    study = optuna.create_study(direction="minimize", sampler=optuna.samplers.TPESampler(seed=0))
    study.optimize(objective, n_trials=trials, timeout=seconds)
    return study.best_params, study.best_value


# ------------------------------------------------------------- driver
def run_forecast(y: pd.Series, freq: str, days: int = 14, do_tune: bool = False) -> dict:
    n = len(y)
    if n < MIN_POINTS[freq]:
        unit = "days" if freq == "D" else "weeks"
        return dict(available=False, reason=f"Only {n} {unit} of history. At least {MIN_POINTS[freq]} are needed to test a forecast reliably, so none is shown rather than a misleading one.")
    t0 = time.time()
    h = horizon_for(n, freq)
    folds = make_folds(n, h)
    if not folds:
        return dict(available=False, reason="Not enough history to run a validation backtest, so no forecast is shown.")

    params, tuned = {}, {}
    if do_tune:
        try:
            for nm in ("ridge", "rf"):
                params[nm], tuned[nm] = tune(nm, y, freq, h, folds)
        except Exception as exc:
            tuned["error"] = str(exc)[:120]

    names = candidate_names(n, freq)
    folds, actual, oof, failed = backtest(y, freq, h, names, params, folds)
    names = [nm for nm in names if nm in oof]
    A = _pool(actual)

    board, preds_pooled = {}, {}
    for nm in names:
        pp = _pool(oof[nm])
        preds_pooled[nm] = pp
        board[nm] = err_stats(A, pp)
        board[nm]["fold_mae_std"] = float(np.std([np.mean(np.abs(actual[i] - oof[nm][i])) for i in range(len(folds))]))
    sn = board["seasonal_naive"]["mae"] or 1.0
    for nm in names:
        board[nm]["mase_vs_seasonal_naive"] = board[nm]["mae"] / sn

    weights = None
    non_base = [nm for nm in names if nm not in BASELINES]
    if len(non_base) >= 2 and len(folds) >= 3:
        stack_names = non_base
        sp = _pool(lofo_stack(oof, actual, stack_names))
        board["stack"] = err_stats(A, sp)
        board["stack"]["mase_vs_seasonal_naive"] = board["stack"]["mae"] / sn
        wfull = fit_weights(oof, actual, stack_names, list(range(len(folds))))
        weights = {nm: float(w) for nm, w in zip(stack_names, wfull) if w > 0.005}
    top3 = sorted(names, key=lambda k: board[k]["mae"])[:3]
    avg = np.mean([preds_pooled[k] for k in top3], axis=0)
    board["avg_top3"] = err_stats(A, avg)
    board["avg_top3"]["mase_vs_seasonal_naive"] = board["avg_top3"]["mae"] / sn

    best_base = min(BASELINES, key=lambda k: board[k]["mae"])
    best = min(board, key=lambda k: board[k]["mae"])
    improvement = (board[best_base]["mae"] - board[best]["mae"]) / board[best_base]["mae"] * 100 if board[best_base]["mae"] else 0.0
    use_baseline = best in BASELINES or improvement < 2.0
    chosen = best_base if use_baseline else best

    # Final refit on all data
    out_h = max(1, min(30, days)) if freq == "D" else max(1, int(np.ceil(days / 7)))
    def refit(nm):
        return fit_forecast(nm, y, out_h, freq, params.get(nm))
    if chosen == "stack":
        w = weights or {}
        fc = sum(refit(nm) * wt for nm, wt in w.items()) / (sum(w.values()) or 1)
    elif chosen == "avg_top3":
        fc = np.mean([refit(k) for k in top3], axis=0)
    else:
        fc = refit(chosen)
    fc = np.maximum(np.asarray(fc, float), 0)

    # Empirical interval from the chosen method's backtest residuals
    if chosen == "stack":
        cp = _pool(lofo_stack(oof, actual, list(weights)))if weights else preds_pooled[best_base]
    elif chosen == "avg_top3":
        cp = avg
    else:
        cp = preds_pooled[chosen]
    resid = A - cp
    lo_q, hi_q = np.quantile(resid, 0.10), np.quantile(resid, 0.90)

    step = pd.Timedelta(days=1) if freq == "D" else pd.Timedelta(weeks=1)
    dates = [y.index[-1] + step * (i + 1) for i in range(out_h)]
    tail = min(n, 60 if freq == "D" else 26)
    return dict(
        available=True, granularity=freq, horizon_validated=h, folds=len(folds), points=n,
        chosen=dict(name=chosen, label=LABELS[chosen], beats_baseline=not use_baseline,
                    improvement_vs_best_baseline_pct=round(improvement, 1), best_baseline=LABELS[best_base],
                    reason=("Not clearly better than a simple baseline on backtest (needs a 2% improvement), so the baseline is used."
                            if use_baseline else f"Beat the best baseline ({LABELS[best_base]}) by {improvement:.1f}% on backtest.")),
        weights={LABELS[k]: round(v, 3) for k, v in (weights or {}).items()} if chosen == "stack" else None,
        leaderboard=sorted([dict(model=k, label=LABELS[k], is_baseline=k in BASELINES, **{a: round(b, 4) for a, b in v.items()})
                            for k, v in board.items()], key=lambda r: r["mae"]),
        history=[dict(date=str(d.date()), value=float(v)) for d, v in y.iloc[-tail:].items()],
        forecast=[dict(date=str(d.date()), predicted=float(v), lower=float(max(0, v + lo_q)), upper=float(v + hi_q)) for d, v in zip(dates, fc)],
        interval="~80% range estimated from backtest errors",
        failed_models=failed, tuned=tuned or None, seconds=round(time.time() - t0, 1),
        caveat="Predicted values are estimates, not actual results. Accuracy is measured on past data only and may not hold if conditions change.",
    )
