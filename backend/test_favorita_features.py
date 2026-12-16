import unittest

import numpy as np
import pandas as pd

from ml import favorita_features as ff


def panel(n=3, days=460, seed=0):
    rng = np.random.default_rng(seed)
    dates = pd.date_range("2015-01-01", periods=days)
    sales = rng.gamma(2.0, 10.0, (n, days)).astype(np.float32)
    z = np.zeros((n, days), np.int8)
    return ff.Panel(dates=dates, sales=sales, promo=rng.integers(0, 5, (n, days)).astype(np.float32), oil=rng.uniform(40, 60, days).astype(np.float32),
                    hol_national=z.copy(), hol_regional=z.copy(), hol_local=z.copy(), family=np.arange(n) % 2, store_type=np.arange(n) % 3,
                    cluster=np.arange(n).astype(np.int16), keys=pd.DataFrame({"store_nbr": range(n), "family": ["A"] * n}),
                    scored_day=~((dates.month == 12) & (dates.day == 25)))


class NoLeakageTests(unittest.TestCase):
    def test_sales_features_ignore_the_last_15_days_before_the_target(self):
        """Changing sales on any day u > t - 16 must not change the features of target day t."""
        p = panel()
        base = ff.build_features(p)
        t = 420
        p2 = panel()
        p2.sales[:, t - 15:] = 999.0           # everything from 15 days before t onwards (t itself included)
        changed = ff.build_features(p2)
        sales_feats = [c for c in ff.NUMERIC_COLS if c.startswith(("lag_", "roll_"))]
        self.assertTrue(sales_feats)
        for c in sales_feats:
            np.testing.assert_array_equal(base[c][:, t], changed[c][:, t], err_msg=c)

    def test_the_shortest_lag_is_exactly_16_days(self):
        p = panel()
        F = ff.build_features(p)
        np.testing.assert_allclose(F["lag_16"][:, 100], np.log1p(p.sales[:, 84]), rtol=1e-6)
        self.assertTrue(np.isnan(F["lag_16"][:, 15]).all())
        self.assertFalse(np.isnan(F["lag_16"][:, 16]).any())

    def test_every_lag_is_at_least_the_horizon(self):
        self.assertGreaterEqual(min(ff.LAGS), ff.HORIZON)

    def test_rolling_stats_are_shifted_by_the_horizon(self):
        p = panel()
        F = ff.build_features(p)
        t, w = 200, 7
        window = np.log1p(p.sales[:, t - 16 - w + 1: t - 16 + 1])
        np.testing.assert_allclose(F["roll_mean_7"][:, t], window.mean(axis=1), rtol=1e-4)
        np.testing.assert_allclose(F["roll_std_7"][:, t], window.std(axis=1), rtol=1e-3, atol=1e-5)

    def test_oil_is_lagged(self):
        p = panel()
        F = ff.build_features(p)
        self.assertEqual(F["oil_lag16"][100], p.oil[84])

    def test_known_in_advance_features_use_the_target_day_itself(self):
        p = panel()
        F = ff.build_features(p)
        np.testing.assert_array_equal(F["onpromotion"][:, 300], p.promo[:, 300])


class CalendarTests(unittest.TestCase):
    def test_payday_flag_is_15th_and_last_day(self):
        p = panel(days=120)
        F = ff.build_features(p)
        days = {(d.month, d.day): F["payday"][i] for i, d in enumerate(p.dates)}
        self.assertEqual((days[(1, 15)], days[(1, 31)], days[(2, 28)], days[(2, 14)], days[(1, 30)]), (1, 1, 1, 0, 0))

    def test_assemble_shapes_and_order(self):
        p = panel(n=3)
        F = ff.build_features(p)
        X, y, scored = ff.assemble(p, F, 380, 396)
        self.assertEqual(X.shape, (3 * 16, len(ff.FEATURE_COLS)))
        self.assertEqual(y.shape, scored.shape)
        # series-major: first 16 rows are series 0, days 380..395
        np.testing.assert_allclose(y[:16], np.log1p(p.sales[0, 380:396]))
        self.assertEqual(X[16, ff.FEATURE_COLS.index("cluster")], 1)


if __name__ == "__main__":
    unittest.main()
