"""Backtest the ForeSales forecasting recipe and save the scores.

Reads the saved model and daily sales and never changes them. For each of the
last few 14-day windows it retrains a copy of the model (same settings) on the
days before the window, forecasts the window the same way /forecast does, and
compares the result with simple guesses. It also scores the saved model itself
on the days it never trained on. Scores go to models/metrics.json.

Run from the backend folder:  python evaluate_model.py
"""
import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from sklearn.base import clone

from main import DAILY_FILE, METRICS_FILE, create_next_day_features, load_forecast_model

HORIZON = 14
WINDOWS = 3
BAND_LEVEL = 0.8

# Days the data does not fully cover. They are dropped before scoring and must
# be the final days, so the lag features of the days before them stay valid.
EXCLUDED_DATES = {"2022-06-29": "partial last day"}


def load_daily():
    daily = pd.read_csv(DAILY_FILE, parse_dates=["Date"])
    return daily.sort_values("Date").reset_index(drop=True)


def drop_excluded_last_days(daily, excluded):
    dates = daily["Date"].dt.strftime("%Y-%m-%d")
    keep = ~dates.isin(excluded)
    kept = int(keep.sum())

    if not keep.iloc[:kept].all():
        raise ValueError("Excluded dates must be the last days of the data.")

    return daily.iloc[:kept].reset_index(drop=True)


def error_metrics(actual, predicted):
    """MAE and RMSE in sales units, MAPE in percent. Actuals must be non-zero."""
    actual = np.asarray(actual, dtype=float)
    miss = np.asarray(predicted, dtype=float) - actual

    return {
        "mae": float(np.mean(np.abs(miss))),
        "rmse": float(np.sqrt(np.mean(miss ** 2))),
        "mape": float(np.mean(np.abs(miss) / actual) * 100),
    }


def prediction_band(actual, predicted, level=BAND_LEVEL):
    """Split-conformal band from backtest misses, as ratios to apply to a forecast.

    Each miss is log(actual / predicted). The band's edges are the order
    statistics a split-conformal interval uses, so with n misses it is valid
    when future misses look like past ones. Ratios keep the band above zero.
    """
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    ok = (actual > 0) & (predicted > 0)
    misses = np.sort(np.log(actual[ok] / predicted[ok]))
    n = len(misses)
    tail = (1 - level) / 2
    lo_k = int(np.floor((n + 1) * tail + 1e-9))    # 1-based order statistic; 1e-9 absorbs float error
    hi_k = int(np.ceil((n + 1) * (1 - tail) - 1e-9))
    if n < 10 or lo_k < 1 or hi_k > n:
        raise ValueError(f"Need more backtest days for a {level:.0%} band (have {n}).")
    inside = (misses >= misses[lo_k - 1]) & (misses <= misses[hi_k - 1])
    return {
        "level": level,
        "lower_ratio": float(np.exp(misses[lo_k - 1])),
        "upper_ratio": float(np.exp(misses[hi_k - 1])),
        "misses_used": n,
        "backtest_coverage": float(inside.mean()),
        "method": (
            f"Split-conformal: the {lo_k}th and {hi_k}th of {n} backtest misses, measured as "
            "actual / predicted over every forecast day of the rolling backtest. The forecast "
            "is multiplied by these ratios. Same width for every day ahead, because there are "
            "too few backtest days to measure each day ahead on its own."
        ),
    }


def baseline_forecasts(history, horizon):
    """Simple guesses that only use sales known before the forecast starts."""
    last_week = history[-7:]

    return {
        "same_weekday_last_week": [last_week[k % 7] for k in range(horizon)],
        "last_value": [history[-1]] * horizon,
        "average_last_7": [float(np.mean(last_week))] * horizon,
    }


def training_table(sales, dates, feature_cols, stop):
    rows = [
        create_next_day_features(sales[:i], dates[i])
        for i in range(14, stop)
    ]
    features = pd.DataFrame(
        [[row[col] for col in feature_cols] for row in rows],
        columns=feature_cols,
    )
    return features, np.array(sales[14:stop])


def recursive_forecast(model, feature_cols, history, dates, horizon):
    """Forecast like /forecast: each prediction becomes history for the next day."""
    history = list(history)
    predictions = []

    for date in dates[:horizon]:
        row = create_next_day_features(history, date)
        input_data = pd.DataFrame([[row[col] for col in feature_cols]], columns=feature_cols)
        prediction = max(0.0, float(model.predict(input_data)[0]))
        predictions.append(prediction)
        history.append(prediction)

    return predictions


def run_backtest(daily, saved_model, feature_cols):
    sales = daily["Sales"].astype(float).tolist()
    dates = list(daily["Date"])

    windows = []
    pooled = {"actual": [], "model": {}}

    # Oldest window first.
    for number in reversed(range(WINDOWS)):
        cut = len(sales) - HORIZON * (number + 1)

        model = clone(saved_model)
        if model.get_params().get("random_state") is None:
            model.set_params(random_state=42)

        features, target = training_table(sales, dates, feature_cols, cut)
        model.fit(features, target)

        actual = sales[cut:cut + HORIZON]
        predictions = {
            "model": recursive_forecast(model, feature_cols, sales[:cut], dates[cut:], HORIZON),
            **baseline_forecasts(sales[:cut], HORIZON),
        }

        pooled["actual"] += actual
        for name, values in predictions.items():
            pooled["model"].setdefault(name, []).extend(values)

        windows.append({
            "start": dates[cut].strftime("%Y-%m-%d"),
            "end": dates[cut + HORIZON - 1].strftime("%Y-%m-%d"),
            "training_rows": len(target),
            "scores": {name: error_metrics(actual, values) for name, values in predictions.items()},
        })

    summary = {name: error_metrics(pooled["actual"], values) for name, values in pooled["model"].items()}
    params = model.get_params()

    return {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "method": (
            f"Rolling backtest: {WINDOWS} windows of {HORIZON} days. For each window a copy of the "
            "model (same settings) is retrained on the days before it, then forecasts the window "
            "recursively. Scores are estimates for this model recipe; see saved_model_holdout "
            "for the saved file itself."
        ),
        "model": {
            "type": type(saved_model).__name__,
            "n_estimators": params.get("n_estimators"),
            "max_depth": params.get("max_depth"),
            "min_samples_leaf": params.get("min_samples_leaf"),
            "random_state": params.get("random_state"),
        },
        "excluded_dates": [{"date": d, "reason": r} for d, r in EXCLUDED_DATES.items()],
        "data": {
            "first_date": dates[0].strftime("%Y-%m-%d"),
            "last_date_used": dates[-1].strftime("%Y-%m-%d"),
            "days_used": len(sales),
        },
        "horizon_days": HORIZON,
        "windows": windows,
        "summary": summary,
        "interval": prediction_band(pooled["actual"], pooled["model"]["model"]),
    }


def confirm_training_block(model, targets):
    """Check the model trained on exactly the first rows of targets and return how many.

    Each tree keeps the average target of the rows it trained on, so a wrong
    block of days shows up as a different average.
    """
    message = "Cannot confirm which days the saved model trained on."
    rows = int(model.estimators_[0].tree_.weighted_n_node_samples[0])
    if len(targets) < rows:
        raise ValueError(message)

    block = np.asarray(targets[:rows], dtype=float)
    differences = [
        abs(block[sample].mean() - tree.tree_.value[0, 0, 0])
        for tree, sample in zip(model.estimators_, model.estimators_samples_)
    ]
    if max(differences) > 1e-6:
        raise ValueError(message)

    return rows


def evaluate_saved_model(daily, saved_model, feature_cols):
    """Score the saved model on the days after the ones it trained on."""
    sales = daily["Sales"].astype(float).tolist()
    dates = list(daily["Date"])

    features, target = training_table(sales, dates, feature_cols, len(sales))
    trained_rows = confirm_training_block(saved_model, target)
    if trained_rows >= len(target):
        raise ValueError("The saved model has no unseen days left to be scored on.")

    unseen = features.iloc[trained_rows:]
    actual = target[trained_rows:]
    cut = 14 + trained_rows  # position in sales of the first unseen day
    days = len(actual)

    one_step = {
        "saved_model": saved_model.predict(unseen),
        "last_value": unseen["lag_1"],
        "same_weekday_last_week": unseen["lag_7"],
        "average_last_7": unseen["rolling_mean_7"],
    }
    from_cutoff = {
        "saved_model": recursive_forecast(saved_model, feature_cols, sales[:cut], dates[cut:], days),
        **baseline_forecasts(sales[:cut], days),
    }

    return {
        "what": "The saved forecast_model.joblib scored only on days it never trained on.",
        "trained_on": {
            "rows": trained_rows,
            "first_target_date": dates[14].strftime("%Y-%m-%d"),
            "last_target_date": dates[cut - 1].strftime("%Y-%m-%d"),
        },
        "tested_on": {
            "first_date": dates[cut].strftime("%Y-%m-%d"),
            "last_date": dates[-1].strftime("%Y-%m-%d"),
            "days": days,
        },
        "context": {
            "average_daily_sales_tested": float(np.mean(actual)),
            "average_daily_sales_previous_7_days": float(np.mean(sales[cut - 7:cut])),
        },
        "one_step_ahead": {name: error_metrics(actual, values) for name, values in one_step.items()},
        "forecast_from_last_training_day": {name: error_metrics(actual, values) for name, values in from_cutoff.items()},
    }


def print_scores(title, scores):
    print(title)
    for name, row in scores.items():
        print(f"  {name:24} MAE {row['mae']:>9,.0f}  RMSE {row['rmse']:>9,.0f}  MAPE {row['mape']:5.1f}%")


def main():
    saved_model, feature_cols = load_forecast_model()
    daily = drop_excluded_last_days(load_daily(), EXCLUDED_DATES)

    result = run_backtest(daily, saved_model, feature_cols)
    result["saved_model_holdout"] = evaluate_saved_model(daily, saved_model, feature_cols)
    METRICS_FILE.write_text(json.dumps(result, indent=2), encoding="utf-8")

    holdout = result["saved_model_holdout"]
    print(f"Used {result['data']['days_used']} days, {result['data']['first_date']} to {result['data']['last_date_used']}")
    print_scores("Backtest of the model recipe (3 windows):", result["summary"])
    print(f"Saved model trained on {holdout['trained_on']['first_target_date']} to {holdout['trained_on']['last_target_date']}; "
          f"scored on {holdout['tested_on']['first_date']} to {holdout['tested_on']['last_date']} ({holdout['tested_on']['days']} days)")
    print_scores("Saved model, one step ahead:", holdout["one_step_ahead"])
    print_scores("Saved model, forecast from its last training day:", holdout["forecast_from_last_training_day"])
    band = result["interval"]
    print(f"{band['level']:.0%} band: x{band['lower_ratio']:.3f} to x{band['upper_ratio']:.3f} "
          f"from {band['misses_used']} backtest days")
    print(f"Saved {METRICS_FILE}")


if __name__ == "__main__":
    main()
