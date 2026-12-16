# ForeSales ML System Guide: data, models, stacking, training, evaluation, tuning

Read this with `01-ARCHITECTURE-AND-UPGRADE-PLAN.md`. Nothing here is implemented yet; this is the design we build in plan phase 8.

---

## 1. Where we are (facts from your repo)

| Item | Value |
|---|---|
| Training data | `daily_sales.csv`: **91 daily totals** (2022-03-31 to 2022-06-29); last day is partial and excluded in evaluation |
| Model | RandomForest, 200 trees, depth 4, min leaf 3 |
| Features | day_of_week, day_of_month, month, lag_1, lag_7, lag_14, rolling_mean_7, rolling_mean_14 |
| Overall backtest (3 windows x 14 days) | model MAPE **15.6%**, MAE 104,570 |
| Naive baselines | repeat last value **14.2%**, mean of last 7 days 15.0%, same weekday last week 15.5% |

**Conclusion:** the current model is *not better than "repeat yesterday"*. With ~90 points, that is expected. More data and a safer selection process will help far more than a fancier model. So the system we build must **prove** a model beats the baselines before using it.

> No model can honestly be promised to "outperform every complex dataset". What we can build is a system that tries several model families, scores them fairly on *your* data, and only uses what actually wins (falling back to a baseline otherwise).

---

## 2. How data flows through the ML system

```
Uploaded dataset -> schema mapping -> daily/weekly aggregate series (revenue by date, optionally per category/region)
   -> quality gate (enough history? gaps? partial last day dropped, missing days filled with 0 or flagged)
   -> feature builder (calendar, lags, rolling stats, holidays, trend)
   -> candidate models (section 3) -> rolling-origin backtest (section 5)
   -> stacking / selection (section 4) -> must beat best baseline -> forecast + uncertainty band
   -> saved to registry with metadata (data hash, metrics, params, date trained)
```

**Gate rules (built into the product):**
- < ~2 full seasonal cycles of history (e.g. < 28 days for weekly seasonality): refuse ML forecast, show baseline only, explain why.
- Series too sparse / mostly zeros: switch to weekly aggregation or refuse.
- Always label forecasts "Predicted" and show actuals differently.

---

## 3. Recommended base models (and why)

| Family | Model | Good when | Notes |
|---|---|---|---|
| Baselines (always run) | Last value, mean of last 7, **seasonal naive** (same weekday last week) | always | the bar to beat |
| Statistical | **ETS / Holt-Winters**, **Theta**, SARIMA (`statsmodels`) | small data (50-500 points), clear trend/seasonality | very strong on small data; often beats ML |
| Regularised linear | **Ridge / ElasticNet** on lag + calendar features | small/medium data | stable, hard to overfit |
| Tree ensembles | RandomForest (current), **LightGBM** / HistGradientBoosting | 300+ points, many features, promotions/prices | needs more data than you have now |
| Global/pretrained (optional, later) | Chronos / TimesFM-style foundation models | very short history | zero-shot forecasts; fine-tunable; heavier install |

Recommendation for **your current 91-day dataset**: ETS/Theta + Ridge + seasonal naive + (existing RF) in the stack. Add LightGBM when datasets have 1+ years of daily history. Add a foundation model only if you want zero-shot on tiny uploads.

---

## 4. Stacking ensemble design

**Idea:** train several base models, then learn how to blend their forecasts.

```
 base models ---- out-of-fold forecasts ---> meta-learner ---> final forecast
 (ETS, Theta, Ridge, RF, LightGBM, seasonal naive)         (non-negative linear regression, weights sum ~1)
```

Rules that prevent the usual mistakes:
1. **Out-of-fold only.** The meta-learner trains on forecasts each base model made on data it had *not seen* (rolling-origin folds). Never fit the meta-learner on in-sample predictions (leaks and overfits).
2. **Time order.** No shuffling. Every fold trains on the past, tests on the future.
3. **Simple meta-learner.** Non-negative linear regression (or Ridge) = interpretable weights ("60% ETS, 30% Ridge, 10% RF"). Show these in the UI.
4. **Gate:** if stack MAE is not better than the best single model (and the best baseline) on backtest, use the best single model / baseline instead. Save the decision in the registry.
5. **Simple average ensemble** (equal weights of the top 3) is the fallback when there are too few folds for a learned meta-model. On tiny data it often beats learned weights.

Sketch (scikit-learn-style, to be placed in `ml/stack.py`):

```python
from sklearn.linear_model import LinearRegression
import numpy as np

def fit_stack(oof_preds, y_true):
    """oof_preds: (n_samples, n_models) out-of-fold forecasts; y_true: actuals."""
    meta = LinearRegression(positive=True, fit_intercept=False).fit(oof_preds, y_true)
    w = meta.coef_ / meta.coef_.sum()          # normalise to blend weights
    return w

def blend(preds, w):
    return preds @ w
```

---

## 5. Train / evaluate / compare (the process)

### 5.1 Validation: rolling-origin (walk-forward) backtest
Your `evaluate_model.py` already does this (3 windows x 14 days). Generalise it:
- Folds: start with min history `H0`, forecast `h` days, slide forward by `s` days, repeat (>= 4-6 folds when data allows).
- Each fold: retrain every model on the past only, forecast the horizon **recursively as in production** (not using true lags).
- Hold out a **final untouched test window** (last 14 days) used once, at the end.

### 5.2 Metrics (report several; MAPE alone misleads)
| Metric | Why |
|---|---|
| **MAE** | average miss in currency units, easy to explain |
| **RMSE** | penalises big misses |
| **MASE** (error / seasonal-naive error) | scale-free: **< 1 means beats seasonal naive**. Best single number for "is it worth it?" |
| **sMAPE / WAPE** | % error that stays sane near zero sales |
| **Bias** (mean error) | systematic over/under-forecasting |
| **Coverage** of prediction intervals | are the 80% bands right ~80% of the time? |

### 5.3 Compare
Produce one leaderboard table per dataset: model, MAE, MASE, sMAPE, bias, train time, per-fold stability (std across folds). Prefer the **simplest model within ~2% of the best** score.

### 5.4 Checklist per model run
- [ ] Time-ordered split, no leakage (lags/rolling use only past values)
- [ ] Partial last day removed
- [ ] Beats seasonal-naive (MASE < 1) and last-value on backtest
- [ ] Stable across folds (not just one lucky window)
- [ ] Residuals show no obvious weekday pattern left
- [ ] Metadata saved (data hash, params, metrics, date)

---

## 6. Optimise and fine-tune

1. **Feature engineering first** (biggest wins on small data): weekday, month-end/payday flags, holidays (country from mapped column), promo/discount from data if present, lags 1/7/14/28, rolling mean/std, trend index, log-transform of sales.
2. **Hyper-parameter search with time-series CV** using **Optuna** (or `RandomizedSearchCV` with `TimeSeriesSplit`):
   - RF/LightGBM: `n_estimators, max_depth, min_samples_leaf/min_child_samples, learning_rate, subsample, colsample`
   - Ridge/ElasticNet: `alpha, l1_ratio`
   - ETS: trend/seasonal type, damping
   Budget: 30-100 trials, objective = mean MASE across folds. Never tune on the final test window.
3. **Regularise against overfitting** on tiny data: shallow trees, large `min_samples_leaf`, few features, early stopping.
4. **Prediction intervals:** quantile models (LightGBM quantile loss) or **conformal prediction** from backtest residuals; show an 80% band in the chart.
5. **"Fine-tuning":** for classical/tree models this means the tuning above plus periodic **retraining as new data arrives** (expanding window). For a pretrained foundation model, fine-tune on the uploaded series only if zero-shot underperforms the stack on backtest.
6. **Drift check:** compare recent error to backtest error; if it grows > 1.5x, flag "retrain recommended".

---

## 7. Other ML pieces in the product

| Feature | Method | Gate |
|---|---|---|
| **Anomaly detection** | Robust z-score on STL residuals (weekly season removed), plus Isolation Forest for multi-feature rows | need >= 4 weeks of daily data; show reason + date |
| **Customer segmentation** | RFM features -> scale -> **KMeans** (choose k by silhouette) | needs customer id + date + revenue columns |
| **Product performance** | Pareto/ABC, growth rate, share of revenue | none |
| **Trend/growth** | Period-over-period %, rolling growth, STL trend | need >= 2 periods |

---

## 8. Best data to train and test on

Your own Amazon file is small (91 daily points) so use these to build and validate the *system* on varied structures. Search the names on Kaggle / UCI / the Kaggle competition pages (I have not verified current download links, so check licences before use):

| Dataset | Why useful | Fits plan test slot |
|---|---|---|
| **Amazon Sale Report** (your current one) | baseline, messy columns | Amazon |
| **Superstore Sales** | clean retail with profit, discount, region, segment | Retail |
| **Supermarket Sales** (branch/city, 1000 rows) | tiny; tests small-data gates | Supermarket |
| **Online Retail II** (UCI) | 2 years of UK e-commerce transactions with customers, returns | E-commerce / RFM |
| **Olist Brazilian E-commerce** | multi-table, payments, regions | E-commerce / region |
| **Rossmann Store Sales** | daily store sales with promos/holidays, real forecasting benchmark | Forecast quality |
| **Store Item Demand Forecasting** (Kaggle) | 5 years daily, 50 items x 10 stores, clean seasonality | Forecast quality |
| **M5 Forecasting (Walmart)** | very large hierarchical benchmark with prices/events | Stress test / LightGBM |
| **Instacart** | customer behaviour for segmentation | Segments |

Plus two **synthetic test files we generate ourselves** (no licence issues): (a) custom column names ("Total Amount", "Purchase Date", "Item Name"), (b) dirty file with missing values, duplicates, bad dates, outliers.

**For serious forecasting accuracy,** use datasets with **>= 2 years of daily data** (Rossmann, Store Item Demand, Online Retail II aggregated). Your 91-day series can only support baselines + ETS/Ridge.

---

## 9. Implementation order for the ML system (plan phase 8)

1. `ml/backtest.py`: generalise `evaluate_model.py` (folds, metrics incl. MASE, leaderboard JSON).
2. `ml/models.py`: wrappers with one interface `fit(history)`, `forecast(h)` for baselines, ETS/Theta, Ridge, RF, optional LightGBM.
3. `ml/stack.py`: out-of-fold collection, non-negative blend, gate vs baselines.
4. `ml/registry.py`: save model + metadata per dataset; show "which model, why, how accurate" in the UI.
5. `ml/anomaly.py`, `ml/segment.py`.
6. Tests: synthetic series with known trend/seasonality (model must recover it), short-series refusal, stack never worse than best baseline on backtest.

## 10. Notes on changes (keep a log here as we go)

| Date | Change | Reason | Result (MASE/MAE) |
|---|---|---|---|
| 2026-12-15 | Baseline recorded: RF MAPE 15.6% vs last-value 14.2% | starting point | - |
