"""The 80% band on the Amazon /forecast response."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

import evaluate_model
import main

client = TestClient(main.app)


class PredictionBandTests(unittest.TestCase):
    def test_edges_are_the_conformal_order_statistics(self):
        # 19 misses: ratios e^-0.09 ... e^0.09. With an 80% band, k_lo = floor(20*0.1) = 2
        # and k_hi = ceil(20*0.9) = 18, so the edges are the 2nd and 18th smallest.
        logs = np.linspace(-0.09, 0.09, 19)
        predicted = np.full(19, 100.0)
        actual = predicted * np.exp(logs)
        band = evaluate_model.prediction_band(actual, predicted)
        self.assertAlmostEqual(band["lower_ratio"], float(np.exp(logs[1])))
        self.assertAlmostEqual(band["upper_ratio"], float(np.exp(logs[17])))
        self.assertEqual(band["misses_used"], 19)
        self.assertEqual(band["level"], 0.8)

    def test_a_model_that_overshoots_gets_a_band_mostly_below_it(self):
        predicted = np.full(30, 100.0)
        actual = np.linspace(70, 95, 30)
        band = evaluate_model.prediction_band(actual, predicted)
        self.assertLess(band["upper_ratio"], 1.0)
        self.assertGreater(band["lower_ratio"], 0.69)

    def test_too_few_days_is_refused(self):
        with self.assertRaises(ValueError):
            evaluate_model.prediction_band([1, 2, 3], [1, 2, 3])

    def test_zero_days_are_skipped(self):
        actual = [0.0] + [100.0] * 20
        band = evaluate_model.prediction_band(actual, [100.0] * 21)
        self.assertEqual(band["misses_used"], 20)


class ForecastEndpointBandTests(unittest.TestCase):
    def test_each_day_has_lower_and_upper_around_the_prediction(self):
        res = client.get("/forecast?days=5")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        band = json.loads(main.METRICS_FILE.read_text(encoding="utf-8"))["interval"]
        # Existing fields are unchanged.
        self.assertEqual(body["forecast_days"], 5)
        self.assertIn("total_predicted_sales", body)
        self.assertEqual(body["interval"]["level"], 0.8)
        for row in body["forecast"]:
            self.assertEqual(set(row), {"date", "predicted_sales", "lower", "upper"})
            self.assertLessEqual(row["lower"], row["upper"])
            self.assertGreaterEqual(row["lower"], 0)
            self.assertAlmostEqual(row["lower"], row["predicted_sales"] * band["lower_ratio"], delta=0.02)
            self.assertAlmostEqual(row["upper"], row["predicted_sales"] * band["upper_ratio"], delta=0.02)

    def test_without_a_saved_band_the_old_response_comes_back(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "metrics.json"
            path.write_text(json.dumps({"summary": {}}), encoding="utf-8")
            with patch.object(main, "METRICS_FILE", path):
                body = client.get("/forecast?days=3").json()
        self.assertIsNone(body["interval"])
        for row in body["forecast"]:
            self.assertEqual(set(row), {"date", "predicted_sales"})

    def test_saved_forecast_matches_a_live_run_for_every_horizon(self):
        """models/forecast_cache.json must give exactly what running the model gives."""
        for days in (1, 7, 14, 30):
            self.assertEqual(client.get(f"/forecast?days={days}").json(), main.compute_amazon_forecast(days))

    def test_saved_forecast_is_for_the_current_model_and_data(self):
        """Fails if the data, model or metrics changed but `python build_cache.py` was not run."""
        saved = json.loads(main.FORECAST_CACHE_FILE.read_text(encoding="utf-8"))
        self.assertEqual(saved["inputs"], main.forecast_inputs_key())

    def test_the_saved_metrics_file_has_a_band(self):
        band = main.load_forecast_band()
        self.assertIsNotNone(band)
        self.assertLess(band["lower_ratio"], 1.0)
        self.assertGreater(band["upper_ratio"], band["lower_ratio"])


if __name__ == "__main__":
    unittest.main()
