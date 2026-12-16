import unittest

import numpy as np
import pandas as pd

from ml import train_favorita as tf
from test_favorita_features import panel


def scores(**kw):
    base = {"last_value": 0.50, "seasonal_naive": 0.45, "mean_28": 0.43, "ets": 0.44, "lightgbm": 0.40}
    base.update(kw)
    return base


class SelectionRuleTests(unittest.TestCase):
    def test_stack_chosen_only_when_it_clearly_beats_everything(self):
        name, why = tf.choose_model(scores(), stack_score=0.36)
        self.assertEqual(name, "stack")
        self.assertIn("beats", why)

    def test_stack_within_one_percent_loses_to_the_simpler_single_model(self):
        name, _ = tf.choose_model(scores(), stack_score=0.3975)      # only 0.6% better than LightGBM
        self.assertEqual(name, "lightgbm")

    def test_stack_worse_than_best_single_is_not_used(self):
        name, why = tf.choose_model(scores(), stack_score=0.41)
        self.assertEqual(name, "lightgbm")
        self.assertIn("does not beat", why)

    def test_no_stack_score_falls_back_to_best_single(self):
        self.assertEqual(tf.choose_model(scores(), None)[0], "lightgbm")

    def test_two_options_within_one_percent_pick_the_simpler(self):
        name, why = tf.choose_model(scores(lightgbm=0.4000, mean_28=0.4030), stack_score=None)   # 0.75% apart
        self.assertEqual(name, "mean_28")
        self.assertIn("simpler", why)

    def test_a_clearly_better_complex_model_is_kept(self):
        self.assertEqual(tf.choose_model(scores(lightgbm=0.30), stack_score=None)[0], "lightgbm")

    def test_baseline_can_win_overall(self):
        self.assertEqual(tf.choose_model(scores(lightgbm=0.60, ets=0.60), stack_score=0.5)[0], "mean_28")


class MetricTests(unittest.TestCase):
    def setUp(self):
        self.S = np.array([[0.0, 9.0, 99.0], [4.0, 4.0, 4.0]], dtype=np.float32)
        self.scored = np.ones_like(self.S, bool)
        self.scale = np.array([1.0, 2.0])

    def test_perfect_prediction_scores_zero(self):
        r = tf.score(np.log1p(self.S), self.S, self.scored, self.scale)
        self.assertAlmostEqual(r["rmsle"], 0, places=6)
        self.assertAlmostEqual(r["mae"], 0, places=4)
        self.assertAlmostEqual(r["bias"], 0, places=4)

    def test_rmsle_matches_the_definition(self):
        pred = np.log1p(self.S + 1)                                   # off by 1 sale each
        r = tf.score(pred, self.S, self.scored, self.scale)
        expected = np.sqrt(np.mean((np.log1p(self.S + 1) - np.log1p(self.S)) ** 2))
        self.assertAlmostEqual(r["rmsle"], float(expected), places=5)
        self.assertAlmostEqual(r["mae"], 1.0, places=3)
        self.assertAlmostEqual(r["bias"], 1.0, places=3)              # over-forecast -> positive bias

    def test_mase_divides_by_series_scale(self):
        pred = np.log1p(self.S + 1)
        r = tf.score(pred, self.S, self.scored, self.scale)
        self.assertAlmostEqual(r["mase"], np.mean([1 / 1, 1 / 1, 1 / 1, 1 / 2, 1 / 2, 1 / 2]), places=3)

    def test_unscored_rows_are_ignored(self):
        pred = np.log1p(self.S)
        pred[0, 2] = 50.0                                             # huge error on a row that is not scored
        scored = self.scored.copy()
        scored[0, 2] = False
        self.assertAlmostEqual(tf.score(pred, self.S, scored, self.scale)["rmsle"], 0, places=6)

    def test_negative_predictions_are_clipped_to_zero_sales(self):
        r = tf.score(np.full(self.S.shape, -5.0), self.S, self.scored, self.scale)
        r0 = tf.score(np.zeros(self.S.shape), self.S, self.scored, self.scale)
        self.assertAlmostEqual(r["rmsle"], r0["rmsle"], places=6)


class BaselineTests(unittest.TestCase):
    def test_baselines_use_only_data_up_to_the_origin(self):
        p = panel(days=120)
        L = np.log1p(p.sales)
        T = 100
        a = tf.baseline_preds(L, p.sales, T)
        p.sales[:, T + 1:] = 12345.0                                  # future values must not matter
        b = tf.baseline_preds(np.log1p(p.sales), p.sales, T)
        for k in a:
            np.testing.assert_allclose(a[k], b[k], err_msg=k)

    def test_seasonal_naive_is_same_weekday(self):
        p = panel(days=120)
        L = np.log1p(p.sales)
        T = 100
        sn = tf.baseline_preds(L, p.sales, T)["seasonal_naive"]
        for h in range(1, 17):
            src = T + h - 7 * int(np.ceil(h / 7))
            self.assertEqual((T + h - src) % 7, 0)
            self.assertLessEqual(src, T)
            self.assertGreater(src, T - 7)
            np.testing.assert_allclose(sn[:, h - 1], L[:, src])

    def test_last_value_and_mean28(self):
        p = panel(days=120)
        L = np.log1p(p.sales)
        b = tf.baseline_preds(L, p.sales, 100)
        np.testing.assert_allclose(b["last_value"][:, 0], L[:, 100])
        np.testing.assert_allclose(b["mean_28"][:, 5], np.log1p(p.sales[:, 73:101].mean(axis=1)), rtol=1e-5)


class StackTests(unittest.TestCase):
    def setUp(self):
        n = 40
        rng = np.random.default_rng(1)
        self.p = type("P", (), {})()
        self.p.shape = (n, 100)
        self.p.sales = rng.gamma(2, 5, (n, 100)).astype(np.float32)
        self.p.scored_day = np.ones(100, bool)
        self.folds = [(20, 36), (36, 52), (52, 68), (68, 84)]
        truth = [np.log1p(self.p.sales[:, a:b]) for a, b in self.folds]
        # lightgbm = truth + small noise, ets = pure noise, seasonal_naive = biased
        self.oof = [dict(lightgbm=t + rng.normal(0, .05, t.shape), ets=rng.normal(2, 1, t.shape), seasonal_naive=t + 0.5) for t in truth]

    def test_weights_are_non_negative_and_sum_to_one(self):
        w = tf.fit_blend_weights(self.oof, self.p, self.folds, [0, 1])
        self.assertTrue((w >= 0).all())
        self.assertAlmostEqual(float(w.sum()), 1.0, places=6)
        self.assertGreater(w[0], 0.5)                                  # the accurate model dominates

    def test_weights_use_only_the_folds_given(self):
        w_early = tf.fit_blend_weights(self.oof, self.p, self.folds, [0])
        corrupted = [dict(o) for o in self.oof]
        for k in range(1, 4):                                          # wreck every LATER fold
            corrupted[k] = {n: np.full_like(v, 99.0) for n, v in corrupted[k].items()}
        w_same = tf.fit_blend_weights(corrupted, self.p, self.folds, [0])
        np.testing.assert_allclose(w_early, w_same)

    def test_blend_is_a_weighted_sum(self):
        preds = {n: np.full((2, 3), v) for n, v in zip(tf.BASE_NAMES, (1.0, 2.0, 4.0))}
        out = tf.blend(preds, np.array([0.5, 0.25, 0.25]))
        np.testing.assert_allclose(out, 0.5 * 1 + 0.25 * 2 + 0.25 * 4)


if __name__ == "__main__":
    unittest.main()
