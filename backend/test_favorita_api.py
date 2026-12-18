import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

import favorita_api
import main
from ml import favorita_features as ff
from ml import favorita_serving as sv
from test_favorita_features import panel

client = TestClient(main.app)
N_FUT = 16


def fake_serving():
    keys = pd.DataFrame({"store_nbr": [1, 1, 2], "family": ["GROCERY I", "BEVERAGES", "GROCERY I"]})
    meta = keys.assign(city=["Quito", "Quito", "Cuenca"], state=["Pichincha", "Pichincha", "Azuay"], store_type=["D", "D", "A"], cluster=[13, 13, 6])
    pred = np.array([[100 + d for d in range(N_FUT)], [50.0] * N_FUT, [10.0] * N_FUT], dtype=np.float32)
    dates = [str(d.date()) for d in pd.date_range("2017-08-16", periods=N_FUT)]
    return dict(
        origin="2017-08-15", model=dict(name="lightgbm", trained_through="2017-07-30"), series_keys=keys, series_meta=meta, future_dates=dates,
        pred=pred, lower=pred * 0.8, upper=pred * 1.25, hist_dates=[str(d.date()) for d in pd.date_range("2017-05-18", periods=90)],
        hist=np.full((3, 90), 99.0, np.float32), band=dict(level=0.8, method="conformal", q_lo=[-0.2] * N_FUT, q_hi=[0.2] * N_FUT, out_of_sample_coverage=0.8),
        drivers=dict(families=[dict(family="BEVERAGES", promo_lift_pct=40.0, promo_days=10, holiday_lift_pct=5.0, holiday_days=3),
                               dict(family="GROCERY I", promo_lift_pct=20.0, promo_days=9, holiday_lift_pct=-2.0, holiday_days=3)], promo_data_starts="2014-04-01", method="x"),
        summary=dict(first_date="2013-01-01", last_date="2017-08-15", days=1688, stores=2, families=2, series=3, total_sales=1234.5, pct_zero_sales=10.0, total_sales_per_year={2013: 1.0}),
        trend=[dict(date="2017-08-14", sales=5.0), dict(date="2017-08-15", sales=6.0)],
        family_totals=[dict(family="GROCERY I", sales=900.0), dict(family="BEVERAGES", sales=300.0)])


CARD = dict(chosen_model="lightgbm", reason="because", leaderboard_note="note", leaderboard=[
    dict(model="stack", label="Stack", rmsle=0.39, mae=54.0, mase=0.73, bias=-17.0, test=dict(rmsle=0.40)),
    dict(model="lightgbm", label="Global LightGBM", rmsle=0.394, mae=56.0, mase=0.75, bias=-17.6, test=dict(rmsle=0.40))])


class WithFakeArtifacts(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        joblib.dump(fake_serving(), d / "serving.joblib")
        (d / "card.json").write_text(json.dumps(CARD), encoding="utf-8")
        self.patches = [patch.object(favorita_api, "SERVING_FILE", d / "serving.joblib"), patch.object(favorita_api, "CARD_FILE", d / "card.json")]
        for p in self.patches:
            p.start()
        favorita_api.reset_cache()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        favorita_api.reset_cache()
        self.tmp.cleanup()


class ForecastEndpointTests(WithFakeArtifacts):
    URL = "/forecast?dataset=favorita&store=1&family=GROCERY I&days=16"

    def test_returns_predictions_with_band_and_prediction_flag(self):
        r = client.get(self.URL)
        self.assertEqual(r.status_code, 200)
        j = r.json()
        self.assertIs(j["is_prediction"], True)
        self.assertEqual((j["store"], j["family"], j["forecast_days"], len(j["forecast"])), (1, "GROCERY I", 16, 16))
        self.assertEqual(j["forecast"][0]["date"], "2017-08-16")
        self.assertEqual(j["forecast"][0]["predicted_sales"], 100.0)
        for row in j["forecast"]:
            self.assertLessEqual(row["lower"], row["predicted_sales"])
            self.assertLessEqual(row["predicted_sales"], row["upper"])
        self.assertEqual(j["band"]["level"], 0.8)
        self.assertEqual(len(j["history"]), 90)
        self.assertEqual(j["store_info"]["city"], "Quito")

    def test_fewer_days_returns_the_first_days(self):
        j = client.get("/forecast?dataset=favorita&store=1&family=GROCERY I&days=3").json()
        self.assertEqual([r["date"] for r in j["forecast"]], ["2017-08-16", "2017-08-17", "2017-08-18"])

    def test_family_match_ignores_case(self):
        self.assertEqual(client.get("/forecast?dataset=favorita&store=2&family=grocery i&days=2").status_code, 200)

    def test_bad_inputs(self):
        self.assertEqual(client.get("/forecast?dataset=favorita&store=1&family=GROCERY I&days=17").status_code, 422)   # past the horizon
        self.assertEqual(client.get("/forecast?dataset=favorita&store=1&family=GROCERY I&days=0").status_code, 422)
        self.assertEqual(client.get("/forecast?dataset=favorita&family=GROCERY I").status_code, 422)                    # no store
        self.assertEqual(client.get("/forecast?dataset=favorita&store=1").status_code, 422)                             # no family
        r = client.get("/forecast?dataset=favorita&store=99&family=GROCERY I")
        self.assertEqual(r.status_code, 404)
        self.assertIn("/favorita/series", r.json()["detail"])
        self.assertEqual(client.get("/forecast?dataset=favorita&store=1&family=NOPE").status_code, 404)

    def test_amazon_rejects_store_and_family(self):
        self.assertEqual(client.get("/forecast?store=1&family=X").status_code, 422)

    def test_unknown_dataset(self):
        r = client.get("/forecast?dataset=walmart")
        self.assertEqual(r.status_code, 422)
        self.assertIn("amazon", r.json()["detail"])


class OtherEndpointTests(WithFakeArtifacts):
    def test_series_lists_for_dropdowns(self):
        j = client.get("/favorita/series").json()
        self.assertEqual([s["store_nbr"] for s in j["stores"]], [1, 2])
        self.assertEqual(j["families"], ["BEVERAGES", "GROCERY I"])
        self.assertEqual(j["max_forecast_days"], 16)

    def test_drivers_per_family(self):
        j = client.get("/favorita/drivers").json()
        self.assertEqual({f["family"] for f in j["families"]}, {"BEVERAGES", "GROCERY I"})
        self.assertIn("promo_lift_pct", j["families"][0])
        self.assertIn("holiday_lift_pct", j["families"][0])

    def test_model_card_and_leaderboard_for_favorita(self):
        c = client.get("/model/card?dataset=favorita").json()
        self.assertEqual((c["dataset"], c["chosen_model"]), ("favorita", "lightgbm"))
        lb = client.get("/model/leaderboard?dataset=favorita").json()
        self.assertEqual([r["model"] for r in lb["leaderboard"]], ["stack", "lightgbm"])
        self.assertEqual([r["chosen"] for r in lb["leaderboard"]], [False, True])

    def test_existing_endpoints_accept_dataset_favorita(self):
        self.assertEqual(client.get("/sales/summary?dataset=favorita").json()["total_sales"], 1234.5)
        self.assertEqual(client.get("/sales/categories?dataset=favorita").json()["categories"][0]["category"], "GROCERY I")
        self.assertEqual(len(client.get("/sales/top-categories?dataset=favorita").json()["top_categories"]), 2)
        self.assertEqual(len(client.get("/sales/trends?dataset=favorita").json()["records"]), 2)
        self.assertEqual(client.get("/model/metrics?dataset=favorita").json()["chosen_model"], "lightgbm")


class AmazonUnchangedTests(unittest.TestCase):
    def test_default_and_explicit_amazon_are_identical(self):
        self.assertEqual(client.get("/sales/summary").json(), client.get("/sales/summary?dataset=amazon").json())
        self.assertEqual(client.get("/model/metrics").json(), client.get("/model/metrics?dataset=amazon").json())

    def test_amazon_forecast_still_works(self):
        r = client.get("/forecast?days=3")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["forecast_days"], 3)

    def test_amazon_card_and_leaderboard(self):
        c = client.get("/model/card?dataset=amazon").json()
        self.assertEqual(c["dataset"], "amazon")
        self.assertIn("evaluation", c)
        lb = client.get("/model/leaderboard").json()
        maes = [r["mae"] for r in lb["leaderboard"]]
        self.assertEqual(maes, sorted(maes))
        self.assertEqual(sum(r["chosen"] for r in lb["leaderboard"]), 1)

    def test_direct_calls_still_work_without_arguments(self):
        # older tests call these functions directly; the new parameters must have plain defaults
        self.assertEqual(main.top_categories()["status"], "success")
        self.assertIn("summary", main.model_metrics())


class CategoryWeeklyTests(unittest.TestCase):
    def test_weekly_matrix_adds_up_to_category_totals(self):
        j = client.get("/sales/category-weekly?top=3").json()
        self.assertEqual(len(j["categories"]), 3)
        for c in j["categories"]:
            self.assertEqual(len(c["sales"]), len(j["weeks"]))
        self.assertEqual(len(j["complete_week"]), len(j["weeks"]))
        totals = {c["category"]: c["sales"] for c in client.get("/sales/categories").json()["categories"]}
        top = j["categories"][0]
        self.assertLessEqual(sum(top["sales"]), totals[top["category"]] + 1)

    def test_bad_inputs(self):
        self.assertEqual(client.get("/sales/category-weekly?top=0").status_code, 422)
        self.assertEqual(client.get("/sales/category-weekly?dataset=other").status_code, 422)

    def test_favorita_weeks_sum_the_stored_history_per_family(self):
        with patch.object(favorita_api, "serving", fake_serving):
            j = client.get("/sales/category-weekly?dataset=favorita&top=2").json()
        self.assertEqual(j["unit"], "units")
        self.assertEqual([c["category"] for c in j["categories"]], ["GROCERY I", "BEVERAGES"])   # two series vs one
        self.assertAlmostEqual(sum(j["categories"][0]["sales"]), 2 * 99 * 90, places=0)
        self.assertAlmostEqual(sum(j["categories"][1]["sales"]), 99 * 90, places=0)
        self.assertEqual(len(j["complete_week"]), len(j["weeks"]))
        self.assertFalse(j["complete_week"][0])      # 2017-05-18 is a Thursday: the first week is partial
        self.assertTrue(all(j["complete_week"][1:-1]))


class MissingArtifactTests(unittest.TestCase):
    def test_helpful_404_when_nothing_is_built(self):
        with tempfile.TemporaryDirectory() as t, patch.object(favorita_api, "SERVING_FILE", Path(t) / "no.joblib"), patch.object(favorita_api, "CARD_FILE", Path(t) / "no.json"):
            favorita_api.reset_cache()
            for url in ("/favorita/series", "/favorita/drivers", "/model/card?dataset=favorita", "/model/leaderboard?dataset=favorita",
                        "/forecast?dataset=favorita&store=1&family=A", "/sales/summary?dataset=favorita"):
                r = client.get(url)
                self.assertEqual(r.status_code, 404, url)
                self.assertIn("ml.", r.json()["detail"], url)
            favorita_api.reset_cache()


# --------------------------------------------------------------- ml.favorita_serving
class DriversTests(unittest.TestCase):
    def make(self):
        rng = np.random.default_rng(3)
        rows = []
        dates = pd.date_range("2016-01-01", "2016-12-31")
        for fam, base in (("A", 100.0), ("B", 20.0)):
            for store in (1, 2, 3):
                for d in dates:
                    trend = 1 + 0.05 * (d.month - 1)                      # sales grow through the year: lift must not pick that up
                    promo = int(d >= pd.Timestamp("2016-03-01") and d.day != 7 and rng.random() < 0.3)
                    hol = int(d.day == 7)
                    s = base * trend * (2.0 if promo else 1.0) * (1.5 if hol else 1.0)
                    rows.append((d, store, fam, s, promo * 3, hol, not (d.month == 12 and d.day == 25)))
        return pd.DataFrame(rows, columns=["date", "store_nbr", "family", "sales", "onpromotion", "is_holiday", "scored"])

    def test_lifts_are_recovered_despite_a_trend(self):
        out = sv.compute_drivers(self.make())
        fams = {f["family"]: f for f in out["families"]}
        for fam in ("A", "B"):
            self.assertAlmostEqual(fams[fam]["promo_lift_pct"], 100.0, delta=8)      # sales were doubled on promo days
        # holidays were 1.5x with no promo; ordinary days average ~1.3x from promos after March, so the lift lands near +15% to +50%
        self.assertTrue(10 < fams["A"]["holiday_lift_pct"] < 40)

    def test_promo_lift_ignores_the_period_before_promotions_were_recorded(self):
        out = sv.compute_drivers(self.make())
        self.assertGreaterEqual(out["promo_data_starts"], "2016-03-01")

    def test_no_effect_gives_roughly_zero_lift(self):
        df = self.make().assign(sales=lambda d: 100.0, )
        out = sv.compute_drivers(df)
        for f in out["families"]:
            self.assertAlmostEqual(f["promo_lift_pct"], 0.0, delta=0.5)
            self.assertAlmostEqual(f["holiday_lift_pct"], 0.0, delta=0.5)


class FutureForecastTests(unittest.TestCase):
    def setUp(self):
        self.p = panel(n=3, days=460)
        self.p.keys = pd.DataFrame({"store_nbr": [1, 2, 3], "family": ["A", "A", "B"]})
        self.fdates = pd.date_range(self.p.dates[-1] + pd.Timedelta(days=1), periods=16)
        rows = [(d, s, f, (i + s) % 5) for i, d in enumerate(self.fdates) for s, f in zip([1, 2, 3], ["A", "A", "B"])]
        self.test = pd.DataFrame(rows, columns=["date", "store_nbr", "family", "onpromotion"])
        self.stores = pd.DataFrame({"store_nbr": [1, 2, 3], "city": ["Quito", "Cuenca", "Quito"], "state": ["Pichincha", "Azuay", "Pichincha"],
                                    "store_type": ["A", "B", "A"], "cluster": [1, 2, 3]})
        self.hol = pd.DataFrame({"date": [self.fdates[1], self.fdates[2], self.fdates[3]], "type": ["Holiday"] * 3, "locale": ["National", "Local", "Regional"],
                                 "locale_name": ["Ecuador", "Cuenca", "Pichincha"], "transferred": ["False"] * 3})

    def test_extension_adds_16_known_in_advance_days(self):
        e = sv.extend_panel(self.p, self.test, self.stores, self.hol)
        self.assertEqual(e.shape, (3, 460 + 16))
        self.assertEqual(e.dates[-1], self.fdates[-1])
        T = 460
        # promotions come from test.csv, matched by store and family
        want = self.test[(self.test["date"] == self.fdates[4]) & (self.test["store_nbr"] == 2)]["onpromotion"].iloc[0]
        self.assertEqual(e.promo[1, T + 4], want)
        self.assertEqual(e.hol_national[:, T + 1].tolist(), [1, 1, 1])        # national: every store
        self.assertEqual(e.hol_local[:, T + 2].tolist(), [0, 1, 0])           # local: Cuenca only (store 2)
        self.assertEqual(e.hol_regional[:, T + 3].tolist(), [1, 0, 1])        # regional: Pichincha stores
        self.assertEqual(e.hol_national[:, :T].sum(), 0)                      # history untouched

    def test_wrong_future_window_is_rejected(self):
        bad = self.test.assign(date=self.test["date"] + pd.Timedelta(days=3))
        with self.assertRaises(ValueError):
            sv.extend_panel(self.p, bad, self.stores, self.hol)
        with self.assertRaises(ValueError):
            sv.extend_panel(self.p, self.test.iloc[:-3], self.stores, self.hol)

    def test_baseline_forecast_from_the_last_real_day(self):
        e = sv.extend_panel(self.p, self.test, self.stores, self.hol)
        pred, dates, name = sv.forecast_future(e, dict(chosen="seasonal_naive"))
        self.assertEqual((pred.shape, name), ((3, 16), "seasonal_naive"))
        self.assertEqual(list(dates), list(self.fdates))
        np.testing.assert_allclose(pred[:, 0], np.log1p(self.p.sales[:, -7]), rtol=1e-5)    # same weekday last week

    def test_lightgbm_forecast_ignores_future_sales_placeholders(self):
        F = ff.build_features(self.p)
        X, y, m = ff.assemble(self.p, F, 400, 440)
        booster = lgb.train(dict(objective="regression", verbose=-1, num_threads=2, min_data_in_leaf=5), lgb.Dataset(X[m], y[m], feature_name=ff.FEATURE_COLS,
                            categorical_feature=ff.CATEGORICAL), num_boost_round=10)
        art = dict(chosen="lightgbm", booster=booster, best_iteration=10)
        e = sv.extend_panel(self.p, self.test, self.stores, self.hol)
        a, _, _ = sv.forecast_future(e, art)
        e2 = sv.extend_panel(self.p, self.test, self.stores, self.hol)
        e2.sales[:, -16:] = 987654.0
        b, _, _ = sv.forecast_future(e2, art)
        np.testing.assert_allclose(a, b)
        self.assertTrue(np.isfinite(a).all() and (a >= 0).all())


@unittest.skipUnless(favorita_api.SERVING_FILE.exists() and favorita_api.CARD_FILE.exists(), "Favorita artifacts not built")
class RealArtifactSmokeTests(unittest.TestCase):
    def test_grocery_forecast_from_the_real_model(self):
        favorita_api.reset_cache()
        j = client.get("/forecast?dataset=favorita&store=1&family=GROCERY I&days=16").json()
        self.assertEqual((len(j["forecast"]), j["is_prediction"], j["forecast"][0]["date"]), (16, True, "2017-08-16"))
        self.assertTrue(all(r["lower"] <= r["predicted_sales"] <= r["upper"] for r in j["forecast"]))
        self.assertGreater(j["forecast"][0]["predicted_sales"], 0)
        s = client.get("/favorita/series").json()
        self.assertEqual((len(s["stores"]), len(s["families"])), (54, 33))
        d = client.get("/favorita/drivers").json()
        self.assertEqual(len(d["families"]), 33)


if __name__ == "__main__":
    unittest.main()
