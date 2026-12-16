"""Train and compare 16-day forecasting models on data/processed/favorita.parquet.

    python -m ml.train_favorita [--stores N] [--threads N] [--out-dir DIR] [--no-save]

Target: log1p(sales).  Main metric: RMSLE (the competition metric); also MAE, MASE, bias.
Validation: rolling-origin backtest, 4 folds x 16 days; each fold trains only on days before it.
The last 16 days are a test set that is scored ONCE, after the model choice is locked.
"""
import argparse
import json
import os
import platform
import time
import warnings
from pathlib import Path

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
import sklearn
import statsmodels
from sklearn.linear_model import LinearRegression
from statsmodels.tsa.holtwinters import ExponentialSmoothing

from . import favorita_features as ff

warnings.filterwarnings("ignore")
H = ff.HORIZON
N_FOLDS = 4
VAL_DAYS = 28            # the most recent known days of each training window are used for early stopping
TOP_ETS = 30
ETS_HISTORY = 364
TOL = 0.01               # "within 1%" tie-break
BACKEND = Path(__file__).resolve().parent.parent
DATA = BACKEND / "data" / "processed" / "favorita.parquet"
MODELS_DIR = BACKEND / "models"

BASELINES = ["last_value", "seasonal_naive", "mean_28"]
SINGLES = BASELINES + ["ets", "lightgbm"]
COMPLEXITY = {"last_value": 0, "seasonal_naive": 1, "mean_28": 1, "ets": 2, "lightgbm": 3, "simple_average": 3.5, "stack": 4}
LABEL = {"last_value": "Last value", "seasonal_naive": "Seasonal naive (same weekday)", "mean_28": "Mean of last 28 days",
         "ets": "ETS (top 30) + seasonal naive", "lightgbm": "Global LightGBM", "simple_average": "Simple average (LGBM+ETS+SN)",
         "stack": "Stack (LGBM+ETS+SN)"}
LGB_PARAMS = dict(objective="regression", metric="rmse", learning_rate=0.1, num_leaves=63, min_data_in_leaf=200, feature_fraction=0.8,
                  bagging_fraction=0.8, bagging_freq=1, lambda_l2=1.0, max_bin=255, verbose=-1, seed=42)


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# ------------------------------------------------------------------ baselines
def baseline_preds(L: np.ndarray, S: np.ndarray, T: int) -> dict[str, np.ndarray]:
    """Forecasts in log1p space for days T+1..T+16, using data up to day T only. Shapes (n_series, 16)."""
    n = L.shape[0]
    last = np.repeat(L[:, T:T + 1], H, axis=1)
    # same weekday last week: for step h the most recent day with the same weekday that is already known
    idx = np.array([T + h - 7 * int(np.ceil(h / 7)) for h in range(1, H + 1)])
    sn = L[:, idx]
    mean28 = np.repeat(np.log1p(S[:, T - 27:T + 1].mean(axis=1, keepdims=True)), H, axis=1)
    return {"last_value": last, "seasonal_naive": sn, "mean_28": mean28}


def ets_preds(L: np.ndarray, S: np.ndarray, T: int, sn: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """ETS (weekly seasonality, damped trend) on the top 30 series by recent sales; seasonal naive for the rest."""
    recent = S[:, max(0, T - 364):T + 1].sum(axis=1)
    top = np.argsort(-recent)[:min(TOP_ETS, len(recent))]
    out = sn.copy()
    for i in top:
        try:
            y = L[i, T - ETS_HISTORY + 1:T + 1].astype(float)
            fit = ExponentialSmoothing(y, trend="add", damped_trend=True, seasonal="add", seasonal_periods=7,
                                       initialization_method="estimated").fit()
            out[i] = np.clip(fit.forecast(H), 0, None)
        except Exception:
            pass   # keep seasonal naive for this series
    return out, top


# ------------------------------------------------------------------ LightGBM
def fit_lgbm(p, F, T: int, threads: int):
    """Train on target days up to T. The last VAL_DAYS known days are held out for early stopping."""
    a, v = ff.MIN_TRAIN_DAY, T + 1 - VAL_DAYS
    Xtr, ytr, mtr = ff.assemble(p, F, a, v)
    Xva, yva, mva = ff.assemble(p, F, v, T + 1)
    Xtr, ytr, Xva, yva = Xtr[mtr], ytr[mtr], Xva[mva], yva[mva]     # drop 25 December rows
    kw = dict(feature_name=ff.FEATURE_COLS, categorical_feature=ff.CATEGORICAL, free_raw_data=True)
    dtr = lgb.Dataset(Xtr, ytr, **kw)
    dva = lgb.Dataset(Xva, yva, reference=dtr, **kw)
    booster = lgb.train({**LGB_PARAMS, "num_threads": threads}, dtr, num_boost_round=1500, valid_sets=[dva],
                        callbacks=[lgb.early_stopping(50, verbose=False)])
    return booster, dict(train_rows=int(len(ytr)), val_rows=int(len(yva)), best_iteration=int(booster.best_iteration))


def lgbm_preds(booster, p, F, T: int) -> np.ndarray:
    X, _, _ = ff.assemble(p, F, T + 1, T + 1 + H)
    return np.clip(booster.predict(X, num_iteration=booster.best_iteration).reshape(p.shape[0], H), 0, None)


# -------------------------------------------------------------------- scoring
def mase_scale(S: np.ndarray, T: int) -> np.ndarray:
    """Per-series MAE of the in-sample seasonal-naive forecast (lag 7) over the year before the origin."""
    w = S[:, max(0, T - 363):T + 1]
    return np.abs(w[:, 7:] - w[:, :-7]).mean(axis=1)


def score(pred_log, S_act, scored, scale) -> dict:
    """pred_log, S_act: (n_series, H); scored: (n_series, H) bool; scale: per-series MASE denominator."""
    pl = np.clip(pred_log, 0, None)
    err_log = (pl - np.log1p(S_act))[scored]
    e = (np.expm1(pl) - S_act)[scored]
    sc = np.broadcast_to(scale[:, None], S_act.shape)[scored]
    ok = sc > 0
    return dict(rmsle=float(np.sqrt(np.mean(err_log ** 2))), mae=float(np.mean(np.abs(e))),
                mase=float(np.mean(np.abs(e[ok]) / sc[ok])), bias=float(np.mean(e)), bias_log=float(np.mean(err_log)))


def fold_scored(p, a, b):
    return np.broadcast_to(p.scored_day[a:b], (p.shape[0], b - a))


# ----------------------------------------------------------------- stacking
BASE_NAMES = ["lightgbm", "ets", "seasonal_naive"]


def fit_blend_weights(oof: list[dict], p, folds: list[tuple[int, int]], use: list[int]) -> np.ndarray:
    """Positive weights (no intercept) learned ONLY from the listed earlier folds, normalised to sum 1."""
    X, y = [], []
    for i in use:
        a, b = folds[i]
        m = fold_scored(p, a, b)
        X.append(np.column_stack([oof[i][n][m] for n in BASE_NAMES]))
        y.append(np.log1p(p.sales[:, a:b])[m])
    reg = LinearRegression(positive=True, fit_intercept=False).fit(np.vstack(X), np.concatenate(y))
    w = reg.coef_
    return w / w.sum() if w.sum() > 0 else np.full(len(BASE_NAMES), 1 / len(BASE_NAMES))


def blend(preds: dict, w: np.ndarray) -> np.ndarray:
    return sum(wi * preds[n] for wi, n in zip(w, BASE_NAMES))


# ---------------------------------------------------------------- selection
def choose_model(scores: dict, stack_score: float | None, tol: float = TOL):
    """scores: mean backtest RMSLE of each single model (baselines included).
    The stack is used only if it beats the best single model AND every baseline (by more than tol).
    If two options are within tol of each other, the simpler one wins."""
    best = min(scores, key=scores.get)
    near = [k for k, v in scores.items() if v <= scores[best] * (1 + tol)]
    simplest = min(near, key=lambda k: (COMPLEXITY[k], scores[k]))
    best_base = min(scores[b] for b in BASELINES)
    if stack_score is not None and stack_score < scores[best] * (1 - tol) and stack_score < best_base * (1 - tol):
        return "stack", (f"Stack RMSLE {stack_score:.4f} beats the best single model ({LABEL[best]}, {scores[best]:.4f}) "
                         f"and all baselines (best {best_base:.4f}) by more than {tol:.0%}.")
    why = ""
    if stack_score is None:
        why = "No stack could be scored. "
    elif stack_score < scores[best]:
        why = f"Stack ({stack_score:.4f}) is better than the best single model ({scores[best]:.4f}) but by less than {tol:.0%}, so the simpler option is kept. "
    else:
        why = f"Stack ({stack_score:.4f}) does not beat the best single model ({scores[best]:.4f}). "
    if simplest != best:
        why += f"{LABEL[simplest]} ({scores[simplest]:.4f}) is within {tol:.0%} of the best ({LABEL[best]}, {scores[best]:.4f}) and simpler."
    else:
        why += f"{LABEL[best]} has the lowest backtest RMSLE ({scores[best]:.4f})."
    return simplest, why


def build_board(p, folds, oof, fold_scores):
    """Leaderboard from out-of-fold predictions. All models are compared on the SAME folds (2..N),
    because the stack needs at least one earlier fold to learn its weights.
    Returns (board, stack_scores, weights_by_fold, avg_weights)."""
    stack_folds = list(range(1, len(folds)))
    avg_w = np.full(len(BASE_NAMES), 1 / len(BASE_NAMES))
    stack_scores, avg_scores, weights_by_fold = {}, {}, {}
    for k in stack_folds:
        fa, fb = folds[k]
        w = fit_blend_weights(oof, p, folds, list(range(k)))     # earlier folds only
        weights_by_fold[k + 1] = w.tolist()
        scale, m, S_act = mase_scale(p.sales, fa - 1), fold_scored(p, fa, fb), p.sales[:, fa:fb]
        stack_scores[k] = score(blend(oof[k], w), S_act, m, scale)
        avg_scores[k] = score(blend(oof[k], avg_w), S_act, m, scale)
    metrics = ["rmsle", "mae", "mase", "bias"]
    board = {}
    for name in SINGLES:
        row = {mt: mean_scores([f[name] for f in fold_scores], mt, stack_folds) for mt in metrics}
        row["rmsle_all_folds"] = mean_scores([f[name] for f in fold_scores], "rmsle")
        row["rmsle_by_fold"] = [f[name]["rmsle"] for f in fold_scores]
        board[name] = row
    for name, sc in (("simple_average", avg_scores), ("stack", stack_scores)):
        row = {mt: float(np.mean([sc[k][mt] for k in stack_folds])) for mt in metrics}
        row["rmsle_all_folds"] = None
        row["rmsle_by_fold"] = [None] + [sc[k]["rmsle"] for k in stack_folds]
        board[name] = row
    return board, stack_scores, weights_by_fold, avg_w


def fold_score_table(p, folds, oof):
    out = []
    for (fa, fb), preds in zip(folds, oof):
        scale, m, S_act = mase_scale(p.sales, fa - 1), fold_scored(p, fa, fb), p.sales[:, fa:fb]
        out.append({k: score(v, S_act, m, scale) for k, v in preds.items()})
    return out


# ------------------------------------------------------------------- driver
def run_origin(p, F, L, T, threads):
    """Everything that can be forecast from data up to day T. Returns log-space predictions per model."""
    S = p.sales
    base = baseline_preds(L, S, T)
    ets, top = ets_preds(L, S, T, base["seasonal_naive"])
    booster, info = fit_lgbm(p, F, T, threads)
    preds = {**base, "ets": ets, "lightgbm": lgbm_preds(booster, p, F, T)}
    return preds, booster, info, top


def mean_scores(per_fold: list[dict], metric: str, which=None) -> float:
    rows = per_fold if which is None else [per_fold[i] for i in which]
    return float(np.mean([r[metric] for r in rows]))


def lib_versions():
    return {"python": platform.python_version(), "numpy": np.__version__, "pandas": pd.__version__, "lightgbm": lgb.__version__,
            "statsmodels": statsmodels.__version__, "scikit-learn": sklearn.__version__}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--data", default=str(DATA))
    ap.add_argument("--stores", type=int, default=None, help="use only the first N stores (quick test runs)")
    ap.add_argument("--threads", type=int, default=os.cpu_count() or 4)
    ap.add_argument("--out-dir", default=str(MODELS_DIR))
    ap.add_argument("--no-save", action="store_true")
    a = ap.parse_args(argv)
    t_start = time.time()

    log(f"Loading {a.data}")
    p = ff.load_panel(a.data, a.stores)
    n, T_all = p.shape
    log(f"{n:,} series x {T_all:,} days  ({p.dates[0].date()} to {p.dates[-1].date()})")
    F = ff.build_features(p)
    L = np.log1p(p.sales)

    test_a = T_all - H
    folds = [(test_a - H * (N_FOLDS - i), test_a - H * (N_FOLDS - i - 1)) for i in range(N_FOLDS)]
    log("Folds: " + ", ".join(f"{p.dates[x].date()}..{p.dates[y - 1].date()}" for x, y in folds) + f" | test {p.dates[test_a].date()}..{p.dates[-1].date()}")

    # ---- rolling-origin backtest
    oof, fold_scores, fold_info = [], [], []
    for i, (fa, fb) in enumerate(folds):
        t0 = time.time()
        T = fa - 1
        preds, _, info, _ = run_origin(p, F, L, T, a.threads)
        scale, m = mase_scale(p.sales, T), fold_scored(p, fa, fb)
        S_act = p.sales[:, fa:fb]
        oof.append(preds)
        fold_scores.append({k: score(v, S_act, m, scale) for k, v in preds.items()})
        fold_info.append(info)
        log(f"Fold {i + 1}/{N_FOLDS}: LightGBM {info['best_iteration']} trees, RMSLE lgbm {fold_scores[-1]['lightgbm']['rmsle']:.4f} "
            f"| seasonal naive {fold_scores[-1]['seasonal_naive']['rmsle']:.4f}  ({time.time() - t0:.0f}s)")

    board, stack_scores, weights_by_fold, avg_w = build_board(p, folds, oof, fold_scores)

    chosen, reason = choose_model({k: board[k]["rmsle"] for k in SINGLES}, board["stack"]["rmsle"])
    log(f"Selection locked from the backtest: {chosen}")

    # ---- final test set: scored ONCE
    T_test = test_a - 1
    log("Training final models on all data before the test window ...")
    t0 = time.time()
    preds, booster, info, top = run_origin(p, F, L, T_test, a.threads)
    w_final = fit_blend_weights(oof, p, folds, list(range(N_FOLDS)))
    preds["stack"] = blend(preds, w_final)
    preds["simple_average"] = blend(preds, avg_w)
    scale, m, S_act = mase_scale(p.sales, T_test), fold_scored(p, test_a, T_all), p.sales[:, test_a:T_all]
    test_scores = {k: score(v, S_act, m, scale) for k, v in preds.items()}
    log(f"Test scored ({time.time() - t0:.0f}s)")

    # ---- feature importance
    gain = booster.feature_importance("gain")
    imp = sorted(zip(ff.FEATURE_COLS, gain), key=lambda x: -x[1])
    total = float(sum(gain)) or 1.0
    importance = [dict(feature=f, gain=float(g), share=float(g / total)) for f, g in imp[:20]]

    train_seconds = time.time() - t_start
    card = dict(
        created=time.strftime("%Y-%m-%d %H:%M:%S"), horizon_days=H, target="log1p(sales)",
        data=dict(file=str(Path(a.data).name), first_date=str(p.dates[0].date()), last_date=str(p.dates[-1].date()), series=int(n), days=int(T_all),
                  backtest_folds=[dict(fold=i + 1, start=str(p.dates[x].date()), end=str(p.dates[y - 1].date())) for i, (x, y) in enumerate(folds)],
                  test_window=dict(start=str(p.dates[test_a].date()), end=str(p.dates[-1].date()))),
        leaderboard=[dict(model=k, label=LABEL[k], complexity=COMPLEXITY[k], **board[k], test=test_scores[k]) for k in sorted(board, key=lambda k: board[k]["rmsle"])],
        leaderboard_note="Backtest numbers are means over folds 2-4 (the folds the stack can be scored on). RMSLE is on log1p(sales); MAE/MASE/bias are in sales units on scored rows.",
        chosen_model=chosen, reason=reason, selection_rule="Stack only if it beats the best single model and all baselines by > 1% on mean backtest RMSLE; within 1% -> simpler.",
        blend_weights=dict(zip(BASE_NAMES, map(float, w_final))), blend_weights_by_fold={f"fold_{k}": dict(zip(BASE_NAMES, v)) for k, v in weights_by_fold.items()},
        test_scores={k: v for k, v in test_scores.items()}, chosen_test_scores=test_scores[chosen],
        feature_importance_top20=importance, lightgbm=dict(params=LGB_PARAMS, **info, features=ff.FEATURE_COLS, categorical=ff.CATEGORICAL),
        ets=dict(series="top 30 by sales in the last 364 days before the forecast origin", history_days=ETS_HISTORY, model="damped additive trend, additive weekly seasonality", others="seasonal naive"),
        training_seconds=round(train_seconds, 1), library_versions=lib_versions(),
    )

    print_leaderboard(card)
    if not a.no_save:
        out = Path(a.out_dir)
        out.mkdir(parents=True, exist_ok=True)
        joblib.dump(dict(booster=booster, feature_cols=ff.FEATURE_COLS, categorical=ff.CATEGORICAL, horizon=H, chosen=chosen, blend_weights=w_final,
                         blend_order=BASE_NAMES, series_keys=p.keys, ets_top_series=p.keys.iloc[top].to_dict("records"),
                         trained_through=str(p.dates[T_test].date()), best_iteration=info["best_iteration"], lags=ff.LAGS, windows=ff.WINDOWS,
                         note="Trained on data before the 16-day test window; the test window was scored once."), out / "favorita_model.joblib")
        (out / "favorita_card.json").write_text(json.dumps(card, indent=2), encoding="utf-8")
        log(f"Saved {out / 'favorita_model.joblib'} and {out / 'favorita_card.json'}")
    return card


def print_leaderboard(card: dict):
    print("\nLEADERBOARD  (backtest = mean of folds 2-4; test = final untouched 16 days)\n")
    cols = f"{'Model':<34}{'RMSLE':>8}{'MAE':>10}{'MASE':>8}{'Bias':>10}{'| test RMSLE':>14}{'test MAE':>10}"
    print(cols)
    print("-" * len(cols))
    for r in card["leaderboard"]:
        star = "  <-- chosen" if r["model"] == card["chosen_model"] else ""
        print(f"{r['label']:<34}{r['rmsle']:>8.4f}{r['mae']:>10.2f}{r['mase']:>8.3f}{r['bias']:>10.2f}{'| ' + format(r['test']['rmsle'], '.4f'):>14}{r['test']['mae']:>10.2f}{star}")
    print(f"\nChosen: {card['chosen_model']}\nReason: {card['reason']}")
    print("Blend weights (final): " + ", ".join(f"{k} {v:.2f}" for k, v in card["blend_weights"].items()))
    print("\nTop features by gain: " + ", ".join(f"{f['feature']} ({f['share']:.0%})" for f in card["feature_importance_top20"][:8]))
    print(f"Training time: {card['training_seconds']:.0f}s\n")


if __name__ == "__main__":
    main()
