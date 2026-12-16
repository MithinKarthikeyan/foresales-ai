import tempfile
import unittest
from pathlib import Path

import pandas as pd

from ml import favorita as fav

D = pd.Timestamp


def stores():
    return pd.DataFrame({"store_nbr": [1, 2, 3], "city": ["Quito", "Quito", "Cuenca"], "state": ["Pichincha", "Pichincha", "Azuay"],
                         "store_type": ["A", "B", "A"], "cluster": [1, 2, 3]})


def holidays():
    rows = [
        ("2020-01-01", "Holiday", "National", "Ecuador", "False"),
        ("2020-02-10", "Holiday", "Regional", "Pichincha", "False"),
        ("2020-03-05", "Holiday", "Local", "Cuenca", "False"),
        ("2020-04-01", "Holiday", "National", "Ecuador", "True"),      # moved away: people worked
        ("2020-04-03", "Transfer", "National", "Ecuador", "False"),    # where it was actually celebrated
        ("2020-05-01", "Work Day", "National", "Ecuador", "False"),    # a working day, not a holiday
        ("2020-06-01", "Event", "National", "Ecuador", "False"),       # e.g. Black Friday: not a day off
        ("2020-07-01", "Bridge", "National", "Ecuador", "False"),
    ]
    return pd.DataFrame(rows, columns=["date", "type", "locale", "locale_name", "transferred"]).assign(date=lambda d: pd.to_datetime(d["date"]))


def flag(cal, date, store, col):
    return int(cal[(cal["date"] == date) & (cal["store_nbr"] == store)][col].iloc[0])


class HolidayJoinTests(unittest.TestCase):
    def setUp(self):
        dates = pd.date_range("2020-01-01", "2020-07-31")
        self.cal = fav.holiday_calendar(dates, stores(), holidays())

    def test_national_applies_to_every_store(self):
        for s in (1, 2, 3):
            self.assertEqual(flag(self.cal, D("2020-01-01"), s, "holiday_national"), 1)

    def test_regional_only_in_that_state(self):
        self.assertEqual(flag(self.cal, D("2020-02-10"), 1, "holiday_regional"), 1)   # Pichincha
        self.assertEqual(flag(self.cal, D("2020-02-10"), 2, "holiday_regional"), 1)   # Pichincha
        self.assertEqual(flag(self.cal, D("2020-02-10"), 3, "holiday_regional"), 0)   # Azuay
        self.assertEqual(flag(self.cal, D("2020-02-10"), 3, "is_holiday"), 0)

    def test_local_only_in_that_city(self):
        self.assertEqual(flag(self.cal, D("2020-03-05"), 3, "holiday_local"), 1)      # Cuenca
        self.assertEqual(flag(self.cal, D("2020-03-05"), 1, "holiday_local"), 0)      # Quito

    def test_transferred_row_is_not_a_holiday_but_its_transfer_date_is(self):
        self.assertEqual(flag(self.cal, D("2020-04-01"), 1, "is_holiday"), 0)
        self.assertEqual(flag(self.cal, D("2020-04-03"), 1, "is_holiday"), 1)

    def test_work_day_and_event_are_not_holidays_but_bridge_is(self):
        self.assertEqual(flag(self.cal, D("2020-05-01"), 1, "is_holiday"), 0)
        self.assertEqual(flag(self.cal, D("2020-06-01"), 1, "is_holiday"), 0)
        self.assertEqual(flag(self.cal, D("2020-07-01"), 1, "is_holiday"), 1)

    def test_ordinary_day_has_no_flags(self):
        self.assertEqual(flag(self.cal, D("2020-01-15"), 1, "is_holiday"), 0)

    def test_transferred_given_as_real_boolean(self):
        h = holidays().assign(transferred=lambda d: d["transferred"].eq("True"))
        cal = fav.holiday_calendar(pd.date_range("2020-04-01", "2020-04-03"), stores(), h)
        self.assertEqual(flag(cal, D("2020-04-01"), 1, "is_holiday"), 0)


class MissingDateFillTests(unittest.TestCase):
    def train(self):
        rows = [(d, s, f, v, 1) for d, v in [("2020-12-23", 10), ("2020-12-24", 20), ("2020-12-26", 30), ("2020-12-27", 40)]
                for s, f in [(1, "BREAD"), (1, "MILK")]]
        rows = [r for r in rows if not (r[2] == "MILK" and r[0] == "2020-12-24")]   # MILK also misses the 24th
        return pd.DataFrame(rows, columns=["date", "store_nbr", "family", "sales", "onpromotion"]).assign(date=lambda d: pd.to_datetime(d["date"]))

    def test_every_series_gets_every_day(self):
        out = fav.fill_missing_dates(self.train())
        self.assertEqual(len(out), 2 * 5)                       # 2 series x 5 days (23..27)
        self.assertEqual(out.groupby(["store_nbr", "family"]).size().tolist(), [5, 5])

    def test_filled_rows_are_zero_and_flagged(self):
        out = fav.fill_missing_dates(self.train())
        gap = out[(out["date"] == D("2020-12-25"))]
        self.assertTrue((gap["sales"] == 0).all() and (gap["onpromotion"] == 0).all() and gap["was_missing"].all())
        milk24 = out[(out["family"] == "MILK") & (out["date"] == D("2020-12-24"))].iloc[0]
        self.assertEqual((milk24["sales"], milk24["was_missing"]), (0, True))

    def test_real_values_are_untouched(self):
        t = self.train()
        out = fav.fill_missing_dates(t)
        self.assertEqual(out["sales"].sum(), t["sales"].sum())
        self.assertFalse(out.loc[out["date"] == D("2020-12-23"), "was_missing"].any())
        self.assertEqual(str(out["sales"].dtype), "float32")

    def test_christmas_is_excluded_from_scoring_only(self):
        df = fav.mark_scoring(fav.fill_missing_dates(self.train()))
        self.assertEqual(len(df), 10)                           # row still there...
        self.assertEqual(int((~df["scored"]).sum()), 2)         # ...but not scored (2 series)
        self.assertNotIn(D("2020-12-25"), set(fav.scoring_frame(df)["date"]))

    def test_dec_25_in_every_year_is_unscored_and_other_dec_days_are_scored(self):
        d = pd.DataFrame({"date": pd.to_datetime(["2019-12-25", "2020-12-25", "2020-12-24", "2020-12-26"])})
        self.assertEqual(fav.mark_scoring(d)["scored"].tolist(), [False, False, True, True])


class OilAndPipelineTests(unittest.TestCase):
    def test_oil_forward_fills_and_back_fills_the_start(self):
        oil = pd.DataFrame({"date": pd.to_datetime(["2020-01-02", "2020-01-05"]), "oil_price": [50.0, 52.0]})
        out = fav.fill_oil(oil, pd.date_range("2020-01-01", "2020-01-06"))
        self.assertEqual(out["oil_price"].tolist(), [50.0, 50.0, 50.0, 50.0, 52.0, 52.0])

    def test_end_to_end_writes_parquet_with_small_dtypes(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            pd.DataFrame({"id": range(6), "date": ["2020-12-24", "2020-12-26"] * 3, "store_nbr": [1, 1, 2, 2, 3, 3],
                          "family": ["BREAD"] * 6, "sales": [5.0, 0.0, 7.0, 3.0, 2.0, 4.0], "onpromotion": [0, 1, 0, 2, 0, 0]}).to_csv(d / "train.csv", index=False)
            stores().rename(columns={"store_type": "type"}).to_csv(d / "stores.csv", index=False)
            pd.DataFrame({"date": ["2020-12-24", "2020-12-26"], "dcoilwtico": [45.0, None]}).to_csv(d / "oil.csv", index=False)
            holidays().assign(description="x").to_csv(d / "holidays_events.csv", index=False)
            out = Path(tmp) / "out" / "favorita.parquet"
            df = fav.build(d, out)
            back = pd.read_parquet(out)
        self.assertEqual(len(back), 3 * 3)                       # 3 series x (24, 25, 26 Dec)
        self.assertEqual(str(back["family"].dtype), "category")
        self.assertEqual((str(back["store_nbr"].dtype), str(back["sales"].dtype)), ("int16", "float32"))
        self.assertTrue((back.loc[back["date"] == D("2020-12-26"), "oil_price"] == 45.0).all())   # forward-filled
        info = fav.summarize(df)
        self.assertEqual((info["series"], info["dec25_rows_excluded"], info["rows"]), (3, 3, 9))
        self.assertAlmostEqual(info["total_sales_per_year"][2020], 21.0)

    def test_missing_files_give_a_clear_message(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError) as e:
                fav.build(tmp, Path(tmp) / "x.parquet")
        self.assertIn("train.csv", str(e.exception))


if __name__ == "__main__":
    unittest.main()
