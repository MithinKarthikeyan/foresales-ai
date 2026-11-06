import unittest

import pandas as pd
from sklearn.ensemble import RandomForestRegressor

import evaluate_model

FEATURE_COLS = [
    "day_of_week", "day_of_month", "month",
    "lag_1", "lag_7", "lag_14", "rolling_mean_7", "rolling_mean_14",
]


class ErrorMetricsTests(unittest.TestCase):
    def test_mae_rmse_mape(self):
        result = evaluate_model.error_metrics([100, 200], [110, 180])
        self.assertAlmostEqual(result["mae"], 15.0)
        self.assertAlmostEqual(result["rmse"], (500 / 2) ** 0.5)
        self.assertAlmostEqual(result["mape"], 10.0)

    def test_perfect_forecast_has_no_error(self):
        result = evaluate_model.error_metrics([5, 6], [5, 6])
        self.assertEqual(result, {"mae": 0.0, "rmse": 0.0, "mape": 0.0})


class BaselineTests(unittest.TestCase):
    def test_baselines_use_only_known_history(self):
        guesses = evaluate_model.baseline_forecasts(list(range(1, 15)), 14)
        self.assertEqual(guesses["last_value"], [14] * 14)
        self.assertEqual(guesses["average_last_7"], [11.0] * 14)
        self.assertEqual(guesses["same_weekday_last_week"], list(range(8, 15)) * 2)


class ExcludedDaysTests(unittest.TestCase):
    def daily(self):
        return pd.DataFrame({
            "Date": pd.to_datetime(["2022-06-27", "2022-06-28", "2022-06-29"]),
            "Sales": [1.0, 2.0, 3.0],
        })

    def test_drops_excluded_last_day(self):
        result = evaluate_model.drop_excluded_last_days(self.daily(), {"2022-06-29": "partial"})
        self.assertEqual(list(result["Sales"]), [1.0, 2.0])

    def test_refuses_to_drop_a_day_in_the_middle(self):
        with self.assertRaises(ValueError):
            evaluate_model.drop_excluded_last_days(self.daily(), {"2022-06-28": "oops"})


class TrainingBlockTests(unittest.TestCase):
    def setUp(self):
        self.targets = [10.0, 20.0, 15.0, 30.0, 25.0, 40.0, 35.0, 50.0, 45.0, 60.0, 55.0, 70.0]
        features = pd.DataFrame({"x": range(10)})
        self.model = RandomForestRegressor(n_estimators=10, max_depth=2, random_state=0)
        self.model.fit(features, self.targets[:10])

    def test_finds_the_rows_the_model_trained_on(self):
        self.assertEqual(evaluate_model.confirm_training_block(self.model, self.targets), 10)

    def test_rejects_a_different_block_of_days(self):
        with self.assertRaises(ValueError):
            evaluate_model.confirm_training_block(self.model, self.targets[2:])

    def test_rejects_too_few_days(self):
        with self.assertRaises(ValueError):
            evaluate_model.confirm_training_block(self.model, self.targets[:5])


class SavedModelHoldoutTests(unittest.TestCase):
    def test_scores_only_days_after_training(self):
        dates = pd.date_range("2022-01-01", periods=40)
        sales = [100.0 + 3 * i + 10 * (i % 7) for i in range(40)]
        daily = pd.DataFrame({"Date": dates, "Sales": sales})

        # Train on the first 20 usable rows, which are days 14 to 33.
        features, target = evaluate_model.training_table(sales, list(dates), FEATURE_COLS, 14 + 20)
        model = RandomForestRegressor(n_estimators=10, max_depth=3, random_state=1).fit(features, target)

        result = evaluate_model.evaluate_saved_model(daily, model, FEATURE_COLS)

        self.assertEqual(result["trained_on"]["rows"], 20)
        self.assertEqual(result["trained_on"]["last_target_date"], str(dates[33].date()))
        self.assertEqual(result["tested_on"]["first_date"], str(dates[34].date()))
        self.assertEqual(result["tested_on"]["days"], 40 - 14 - 20)


if __name__ == "__main__":
    unittest.main()
