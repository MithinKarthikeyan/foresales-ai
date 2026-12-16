"""Tune the global LightGBM with Optuna, using ONLY the 4 backtest folds.

    python -m ml.tune_favorita [--trials 40] [--stores N] [--no-save]

Objective = mean RMSLE over the 4 backtest folds. The final 16-day test window is not touched while tuning.
Trial 0 is the default configuration, so "before" and "after" come from exactly the same code.
The tuned model is saved ONLY if it improves the backtest score. Reports the 5 diagnostics at the end.
"""
import argparse
import json
import os
import time
import warnings
from pathlib import Path

import joblib
import lightgbm as lgb
import numpy as np
import optuna

from . import favorita_analysis as fa_
from . import favorita_features as ff
from . import train_favorita as tf

warnings.filterwarnings("ignore")
optuna.logging.set_verbosity(optuna.logging.WARNING)
H = ff.HORIZON
ES_ROUNDS = 50
DEFAULTS = dict(num_leaves=63, learning_rate=0.1, min_child_samples=200, feature_fraction=0.8, bagging_fraction=0.8, lambda_l2=1.0, n_estimators=1500)
DS_PARAMS = dict(feature_pre_filter=False, max_bin=255, force_col_wise=True)     # dataset-level settings must not change between trials
STUDY_DB = tf.BACKEND / "data" / "processed" / "optuna_favorita.db"


def lgb_params(d: dict, threads: int) -> dict:
    return {**tf.LGB_PARAMS, "num_leaves": int(d["num_leaves"]), "learning_rate": float(d["learning_rate"]), "min_data_in_leaf": int(d["min_child_samples"]),
            "feature_fraction": float(d["feature_fraction"]), "bagging_fraction": float(d["bagging_fraction"]), "lambda_l2": float(d["lambda_l2"]),
            "num_threads": threads, **DS_PARAMS}


class FoldData:
    """Training/validation Datasets and test rows for one backtest fold, built once and reused by every trial."""

    def __init__(self, p, F, fold):
        fa, fb = fold
        T = fa - 1
        a, v = ff.MIN_TRAIN_DAY, T + 1 - tf.VAL_DAYS
        Xtr, ytr, mtr = ff.assemble(p, F, a, v)
        Xva, yva, mva = ff.assemble(p, F, v, T + 1)
        kw = dict(feature_name=ff.FEATURE_COLS, categorical_feature=ff.CATEGORICAL, params=DS_PARAMS)
        self.dtr = lgb.Dataset(Xtr[mtr], ytr[mtr], **kw)
        self.dva = lgb.Dataset(Xva[mva], yva[mva], reference=self.dtr, **kw)
        self.dtr.construct()
        self.dva.construct()
        self.X_test, _, _ = ff.assemble(p, F, fa, fb)
        self.T = T

    def fit_predict(self, params: dict, n_estimators: int, n_series: int):
        b = lgb.train(params, self.dtr, num_boost_round=n_estimators, valid_sets=[self.dva],
                      callbacks=[lgb.early_stopping(ES_ROUNDS, verbose=False)])
        pred = np.clip(b.predict(self.X_test, num_iteration=b.best_iteration).reshape(n_series, H), 0, None)
        return pred, int(b.best_iteration)


def run_trial_config(p, fold_data, folds, cfg, threads, cb=None):
    """Score one configuration on every fold. cb(k, running_mean) may raise TrialPruned."""
    params = lgb_params(cfg, threads)
    preds, rm, iters = [], [], []
    for k, fd in enumerate(fold_data):
        pr, it = fd.fit_predict(params, int(cfg["n_estimators"]), p.shape[0])
        fa, fb = folds[k]
        sc = tf.score(pr, p.sales[:, fa:fb], tf.fold_scored(p, fa, fb), tf.mase_scale(p.sales, fa - 1))["rmsle"]
        preds.append(pr); rm.append(sc); iters.append(it)
        if cb:
            cb(k, float(np.mean(rm)))
    return preds, rm, iters


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--data", default=str(tf.DATA))
    ap.add_argument("--trials", type=int, default=40)
    ap.add_argument("--stores", type=int, default=None)
    ap.add_argument("--threads", type=int, default=os.cpu_count() or 4)
    ap.add_argument("--out-dir", default=str(tf.MODELS_DIR))
    ap.add_argument("--db", default=str(STUDY_DB))
    ap.add_argument("--no-save", action="store_true")
    a = ap.parse_args(argv)
    t_start = time.time()

    p = ff.load_panel(a.data, a.stores)
    n, T_all = p.shape
    F = ff.build_features(p)
    L = np.log1p(p.sales)
    test_a = T_all - H
    folds = [(test_a - H * (tf.N_FOLDS - i), test_a - H * (tf.N_FOLDS - i - 1)) for i in range(tf.N_FOLDS)]
    tf.log(f"{n:,} series. Backtest folds {p.dates[folds[0][0]].date()} .. {p.dates[folds[-1][1] - 1].date()}. Test window {p.dates[test_a].date()}..{p.dates[-1].date()} is NOT used here.")

    tf.log("Building per-fold LightGBM datasets (once) and baseline/ETS forecasts ...")
    fold_data = [FoldData(p, F, f) for f in folds]
    base_oof = []
    for fa, fb in folds:
        T = fa - 1
        base = tf.baseline_preds(L, p.sales, T)
        ets, _ = tf.ets_preds(L, p.sales, T, base["seasonal_naive"])
        base_oof.append({**base, "ets": ets})

    cache: dict[int, list] = {}
    Path(a.db).parent.mkdir(parents=True, exist_ok=True)
    study = optuna.create_study(study_name=f"favorita_lgbm_{n}", direction="minimize", storage=f"sqlite:///{a.db}", load_if_exists=True,
                                sampler=optuna.samplers.TPESampler(seed=0), pruner=optuna.pruners.MedianPruner(n_startup_trials=6, n_warmup_steps=0))
    if not study.trials:
        study.enqueue_trial(DEFAULTS, skip_if_exists=True)

    def objective(trial):
        cfg = dict(
            num_leaves=trial.suggest_int("num_leaves", 15, 255, log=True), learning_rate=trial.suggest_float("learning_rate", 0.04, 0.15, log=True),
            min_child_samples=trial.suggest_int("min_child_samples", 20, 1000, log=True), feature_fraction=trial.suggest_float("feature_fraction", 0.5, 1.0),
            bagging_fraction=trial.suggest_float("bagging_fraction", 0.5, 1.0), lambda_l2=trial.suggest_float("lambda_l2", 1e-3, 30.0, log=True),
            n_estimators=trial.suggest_int("n_estimators", 400, 1500, step=100))
        t0 = time.time()

        def cb(k, running):
            trial.report(running, k)
            if trial.number > 0 and trial.should_prune():
                tf.log(f"  trial {trial.number:>2} pruned after fold {k + 1} (running RMSLE {running:.4f})")
                raise optuna.TrialPruned()

        preds, rm, iters = run_trial_config(p, fold_data, folds, cfg, a.threads, cb)
        cache[trial.number] = preds
        trial.set_user_attr("rmsle_by_fold", rm)
        trial.set_user_attr("best_iterations", iters)
        tf.log(f"  trial {trial.number:>2} mean RMSLE {np.mean(rm):.4f} folds {[round(x, 4) for x in rm]} trees {iters} ({time.time() - t0:.0f}s)")
        return float(np.mean(rm))

    todo = max(0, a.trials - len([t for t in study.trials if t.state.is_finished()]))
    tf.log(f"Optuna: {a.trials} trials total, {todo} to run (study stored in {Path(a.db).name}, resumable)")
    study.optimize(objective, n_trials=todo, gc_after_trial=True)

    done = [t for t in study.trials if t.state == optuna.trial.TrialState.COMPLETE]
    first = next(t for t in study.trials if t.number == 0)
    best = study.best_trial
    cfg_default = {**DEFAULTS}
    cfg_best = {**best.params}
    if best.number == 0:
        cfg_best = {**DEFAULTS}

    def get_preds(trial_no, cfg):
        if trial_no in cache:
            return cache[trial_no]
        tf.log(f"Recomputing fold predictions for trial {trial_no} ...")
        return run_trial_config(p, fold_data, folds, cfg, a.threads)[0]

    preds_default = get_preds(0, cfg_default)
    preds_tuned = get_preds(best.number, cfg_best)
    rm_default = [tf.score(preds_default[k], p.sales[:, f[0]:f[1]], tf.fold_scored(p, *f), tf.mase_scale(p.sales, f[0] - 1))["rmsle"] for k, f in enumerate(folds)]
    rm_tuned = [tf.score(preds_tuned[k], p.sales[:, f[0]:f[1]], tf.fold_scored(p, *f), tf.mase_scale(p.sales, f[0] - 1))["rmsle"] for k, f in enumerate(folds)]
    mean_default, mean_tuned = float(np.mean(rm_default)), float(np.mean(rm_tuned))
    improved = mean_tuned < mean_default and best.number != 0
    tf.log(f"Backtest mean RMSLE: default {mean_default:.4f} -> tuned {mean_tuned:.4f}  ({(mean_default - mean_tuned) / mean_default * 100:+.2f}%)  improved={improved}")

    def boards(lgbm_preds):
        oof = [{**base_oof[k], "lightgbm": lgbm_preds[k]} for k in range(tf.N_FOLDS)]
        fs = tf.fold_score_table(p, folds, oof)
        board, stack_scores, wbf, avg_w = tf.build_board(p, folds, oof, fs)
        chosen, reason = tf.choose_model({k: board[k]["rmsle"] for k in tf.SINGLES}, board["stack"]["rmsle"])
        return oof, fs, board, stack_scores, wbf, avg_w, chosen, reason

    before = boards(preds_default)
    after = boards(preds_tuned)

    # ---- which model is "current" after this run
    use = after if improved else before
    oof, fs, board, stack_scores, wbf, avg_w, chosen, reason = use
    label = "tuned" if improved else "default"

    # ---- diagnostics on the out-of-fold predictions of the model that is kept (backtest only)
    if chosen == "stack":
        pred_by_fold = {}
        for k in range(1, tf.N_FOLDS):
            w = tf.fit_blend_weights(oof, p, folds, list(range(k)))
            pred_by_fold[k] = tf.blend(oof[k], w)
        used_folds = "folds 2-4 (the stack needs an earlier fold to learn its weights)"
    else:
        pred_by_fold = {k: oof[k][chosen] for k in range(tf.N_FOLDS)}
        used_folds = "folds 1-4"
    res = fa_.residual_table(p, folds, pred_by_fold)
    report = dict(
        diagnostics_model=f"{chosen} ({label} LightGBM)", diagnostics_folds=used_folds,
        error_by_store_type=fa_.breakdown(res, "store_type"), error_by_family=fa_.breakdown(res, "family"),
        weekday_residuals=fa_.weekday_check(res), prediction_band=fa_.coverage(res, 0.8),
    )

    # ---- stack vs LightGBM stability (same folds 2-4, stack weights from earlier folds only)
    stab = []
    for k in range(1, tf.N_FOLDS):
        l, s = use[1][k]["lightgbm"]["rmsle"], use[3][k]["rmsle"]
        stab.append(dict(fold=k + 1, lightgbm=l, stack=s, stack_better_by_pct=(l - s) / l * 100))
    report["stack_vs_lightgbm"] = dict(
        mean_lightgbm=float(np.mean([x["lightgbm"] for x in stab])), mean_stack=float(np.mean([x["stack"] for x in stab])),
        mean_improvement_pct=float(np.mean([x["stack_better_by_pct"] for x in stab])), folds=stab, stack_wins=int(sum(x["stack"] < x["lightgbm"] for x in stab)),
        of=len(stab), note="Selection rule needs > 1% improvement; smaller gains are treated as noise.")

    tuning = dict(trials_total=len(study.trials), trials_completed=len(done), trials_pruned=len([t for t in study.trials if t.state == optuna.trial.TrialState.PRUNED]),
                  best_trial=best.number, best_params=best.params, default_params=DEFAULTS, rmsle_by_fold_default=rm_default, rmsle_by_fold_tuned=rm_tuned,
                  mean_rmsle_default=mean_default, mean_rmsle_tuned=mean_tuned, improved=improved,
                  folds_tuned_better=int(sum(t < d for t, d in zip(rm_tuned, rm_default))), objective="mean RMSLE over 4 backtest folds; final test window never used",
                  best_iterations=best.user_attrs.get("best_iterations"), top5=[dict(trial=t.number, value=t.value, params=t.params) for t in sorted(done, key=lambda t: t.value)[:5]])
    report.update(tuning=tuning, leaderboard_before=_board_rows(before[2]), leaderboard_after=_board_rows(after[2]),
                  chosen_before=before[6], chosen_after=after[6], reason_before=before[7], reason_after=after[7], kept=label)

    # ---- save only if improved
    out = Path(a.out_dir)
    if improved and not a.no_save:
        tf.log("Improved. Training the tuned final models on data before the test window and scoring the test window ONCE ...")
        card_path, model_path = out / "favorita_card.json", out / "favorita_model.joblib"
        if card_path.exists():
            (out / "favorita_card.default.json").write_bytes(card_path.read_bytes())
            (out / "favorita_model.default.joblib").write_bytes(model_path.read_bytes())
        save_tuned(p, F, L, folds, test_a, cfg_best, oof, board, wbf, avg_w, chosen, reason, report, a, out, t_start)
    report["test_window_used_for_tuning"] = False
    if not a.no_save:
        out.mkdir(parents=True, exist_ok=True)
        (out / "favorita_report.json").write_text(json.dumps(report, indent=2, default=float), encoding="utf-8")
        tf.log(f"Saved {out / 'favorita_report.json'}")
    print_report(report)
    return report


def _board_rows(board):
    return [dict(model=k, label=tf.LABEL[k], **{m: board[k][m] for m in ("rmsle", "mae", "mase", "bias")}) for k in sorted(board, key=lambda k: board[k]["rmsle"])]


def save_tuned(p, F, L, folds, test_a, cfg, oof, board, wbf, avg_w, chosen, reason, report, a, out, t_start):
    T_test = test_a - 1
    params = lgb_params(cfg, a.threads)
    fd = FoldData(p, F, (test_a, p.shape[1]))
    booster = lgb.train(params, fd.dtr, num_boost_round=int(cfg["n_estimators"]), valid_sets=[fd.dva], callbacks=[lgb.early_stopping(ES_ROUNDS, verbose=False)])
    base = tf.baseline_preds(L, p.sales, T_test)
    ets, top = tf.ets_preds(L, p.sales, T_test, base["seasonal_naive"])
    preds = {**base, "ets": ets, "lightgbm": np.clip(booster.predict(fd.X_test, num_iteration=booster.best_iteration).reshape(p.shape[0], H), 0, None)}
    w_final = tf.fit_blend_weights(oof, p, folds, list(range(tf.N_FOLDS)))
    preds["stack"], preds["simple_average"] = tf.blend(preds, w_final), tf.blend(preds, avg_w)
    scale, m, S_act = tf.mase_scale(p.sales, T_test), tf.fold_scored(p, test_a, p.shape[1]), p.sales[:, test_a:]
    test_scores = {k: tf.score(v, S_act, m, scale) for k, v in preds.items()}
    gain = booster.feature_importance("gain")
    imp = sorted(zip(ff.FEATURE_COLS, gain), key=lambda x: -x[1])
    total = float(sum(gain)) or 1.0
    band = report["prediction_band"]
    card = dict(
        created=time.strftime("%Y-%m-%d %H:%M:%S"), horizon_days=H, target="log1p(sales)", tuned=True,
        data=dict(file="favorita.parquet", first_date=str(p.dates[0].date()), last_date=str(p.dates[-1].date()), series=int(p.shape[0]), days=int(p.shape[1]),
                  backtest_folds=[dict(fold=i + 1, start=str(p.dates[x].date()), end=str(p.dates[y - 1].date())) for i, (x, y) in enumerate(folds)],
                  test_window=dict(start=str(p.dates[test_a].date()), end=str(p.dates[-1].date()))),
        leaderboard=[dict(model=k, label=tf.LABEL[k], complexity=tf.COMPLEXITY[k], **board[k], test=test_scores[k]) for k in sorted(board, key=lambda k: board[k]["rmsle"])],
        leaderboard_note="Backtest numbers are means over folds 2-4 (the folds the stack can be scored on). RMSLE is on log1p(sales); MAE/MASE/bias are in sales units on scored rows.",
        chosen_model=chosen, reason=reason, selection_rule="Stack only if it beats the best single model and all baselines by > 1% on mean backtest RMSLE; within 1% -> simpler.",
        blend_weights=dict(zip(tf.BASE_NAMES, map(float, w_final))), test_scores=test_scores, chosen_test_scores=test_scores[chosen],
        feature_importance_top20=[dict(feature=f, gain=float(g), share=float(g / total)) for f, g in imp[:20]],
        lightgbm=dict(params={k: v for k, v in params.items() if k != "num_threads"}, best_iteration=int(booster.best_iteration), features=ff.FEATURE_COLS, categorical=ff.CATEGORICAL),
        tuning=report["tuning"], prediction_band=dict(level=band["level"], q_lo=band["q_lo"], q_hi=band["q_hi"], out_of_sample_coverage=band.get("out_of_sample_coverage"),
                                                       method="per-horizon-day empirical quantiles of backtest log errors (conformal), calibrated on all backtest folds"),
        test_note="The test window was scored once for the original model and once for this tuned model. It was never used for tuning or selection.",
        training_seconds=round(time.time() - t_start, 1), library_versions=tf.lib_versions())
    joblib.dump(dict(booster=booster, feature_cols=ff.FEATURE_COLS, categorical=ff.CATEGORICAL, horizon=H, chosen=chosen, blend_weights=w_final, blend_order=tf.BASE_NAMES,
                     series_keys=p.keys, ets_top_series=p.keys.iloc[top].to_dict("records"), trained_through=str(p.dates[T_test].date()),
                     best_iteration=int(booster.best_iteration), lags=ff.LAGS, windows=ff.WINDOWS, band=card["prediction_band"],
                     note="Tuned. Trained on data before the 16-day test window."), out / "favorita_model.joblib")
    (out / "favorita_card.json").write_text(json.dumps(card, indent=2, default=float), encoding="utf-8")
    report["tuned_test_scores"] = test_scores
    report["tuned_chosen"] = chosen
    tf.log("Saved tuned favorita_model.joblib and favorita_card.json (previous versions kept as *.default.*)")


def print_report(r):
    tu = r["tuning"]
    print("\n" + "=" * 78 + "\nTUNING REPORT\n" + "=" * 78)
    print(f"\n1. LEADERBOARD  before vs after tuning (mean backtest RMSLE, folds 2-4; lower is better)\n")
    print(f"{'Model':<34}{'before':>9}{'after':>9}")
    after = {x["model"]: x for x in r["leaderboard_after"]}
    for x in r["leaderboard_before"]:
        print(f"{x['label']:<34}{x['rmsle']:>9.4f}{after[x['model']]['rmsle']:>9.4f}")
    print(f"\n   LightGBM mean over ALL 4 folds: default {tu['mean_rmsle_default']:.4f} -> tuned {tu['mean_rmsle_tuned']:.4f} ({(tu['mean_rmsle_default'] - tu['mean_rmsle_tuned']) / tu['mean_rmsle_default'] * 100:+.2f}%); tuned better in {tu['folds_tuned_better']}/4 folds")
    print(f"   Trials: {tu['trials_completed']} completed, {tu['trials_pruned']} pruned. Best trial #{tu['best_trial']}: {json.dumps({k: (round(v, 4) if isinstance(v, float) else v) for k, v in tu['best_params'].items()})}")
    print(f"   Chosen before: {r['chosen_before']} | after: {r['chosen_after']} | kept: {r['kept']} | saved tuned model: {tu['improved']}")
    s = r["stack_vs_lightgbm"]
    print(f"\n2. STACK vs LIGHTGBM ALONE (folds 2-4): LightGBM {s['mean_lightgbm']:.4f}, stack {s['mean_stack']:.4f} -> stack {s['mean_improvement_pct']:+.2f}% ; wins {s['stack_wins']}/{s['of']} folds")
    for x in s["folds"]:
        print(f"   fold {x['fold']}: lgbm {x['lightgbm']:.4f}  stack {x['stack']:.4f}  ({x['stack_better_by_pct']:+.2f}%)")
    print(f"\n3. ERROR BY STORE TYPE and FAMILY  (model: {r['diagnostics_model']}, {r['diagnostics_folds']})")
    for x in r["error_by_store_type"]:
        print(f"   type {x['store_type']}: RMSLE {x['rmsle']:.3f}  MAE {x['mae']:.1f}  bias {x['bias']:+.1f}  zero-sales {x['pct_zero']:.0f}%")
    print("   hardest families (RMSLE):")
    for x in r["error_by_family"][:8]:
        print(f"     {x['family']:<28}{x['rmsle']:.3f}  zero-sales {x['pct_zero']:.0f}%  mean sales {x['mean_sales']:.1f}")
    print("   easiest families:")
    for x in r["error_by_family"][-4:]:
        print(f"     {x['family']:<28}{x['rmsle']:.3f}  zero-sales {x['pct_zero']:.0f}%  mean sales {x['mean_sales']:.1f}")
    w = r["weekday_residuals"]
    print(f"\n4. WEEKDAY RESIDUALS (mean of actual-minus-predicted log sales; + = under-forecast)")
    print("   " + "  ".join(f"{d['weekday'][:3]} {d['mean_resid']:+.3f}" for d in w["by_weekday"]))
    print(f"   eta-squared {w['eta_squared']:.4f}  F-test p={w['p_value']:.3g}  RMSLE {w['rmsle']:.3f} -> {w['verdict']}")
    b = r["prediction_band"]
    print(f"\n5. 80% PREDICTION BAND (conformal, per horizon day)")
    for x in b["per_fold_out_of_sample"]:
        print(f"   fold {x['fold']} (calibrated on folds {x['calibrated_on_folds']}): {x['coverage'] * 100:.1f}% inside")
    print(f"   OUT-OF-SAMPLE coverage: {b.get('out_of_sample_coverage', float('nan')) * 100:.1f}%  | in-sample: {b['in_sample_coverage'] * 100:.1f}%")
    if "by_horizon_day" in b:
        hd = b["by_horizon_day"]
        print(f"   by horizon day: min {min(hd.values()) * 100:.1f}% (day {min(hd, key=hd.get)}), max {max(hd.values()) * 100:.1f}% (day {max(hd, key=hd.get)})")
        print(f"   least-covered families: " + ", ".join(f"{k} {v * 100:.0f}%" for k, v in b["by_family_worst5"].items()))
    if "tuned_test_scores" in r:
        t = r["tuned_test_scores"][r["tuned_chosen"]]
        print(f"\nFINAL TEST (scored once for the tuned model): {r['tuned_chosen']} RMSLE {t['rmsle']:.4f}  MAE {t['mae']:.2f}  MASE {t['mase']:.3f}  bias {t['bias']:+.2f}")
    print()


if __name__ == "__main__":
    main()
