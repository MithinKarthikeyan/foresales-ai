"""The shared, compact copy of eligible_sales.csv (sales_data.py) and the JSON error handler in main.py."""
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pandas as pd
from fastapi.testclient import TestClient

import main
import sales_data


class SharedDataTests(unittest.TestCase):
    def test_lines_are_compact_and_complete(self):
        df = sales_data.lines()
        self.assertIs(df, sales_data.lines())          # one copy per process, shared
        raw = pd.read_csv(sales_data.CSV_FILE, usecols=["Order ID", "Amount", "Qty"])
        self.assertEqual(len(df), len(raw.dropna(subset=["Amount"])))
        self.assertAlmostEqual(df["Amount"].sum(), raw["Amount"].sum(), places=2)
        self.assertEqual(int(df["Qty"].sum()), int(raw["Qty"].sum()))
        for c in sales_data.CATEGORY_COLUMNS:
            self.assertEqual(str(df[c].dtype), "category", c)
        self.assertEqual(str(df["Qty"].dtype), "int32")
        self.assertLess(df.memory_usage(deep=True).sum(), 40 * 2**20)

    def test_aggregates_match_the_csv(self):
        agg = sales_data.aggregates()
        raw = pd.read_csv(sales_data.CSV_FILE, usecols=["Category", "Amount"]).dropna(subset=["Amount"])
        self.assertAlmostEqual(agg["total_sales"], raw["Amount"].sum(), places=2)
        self.assertEqual(agg["eligible_rows"], len(raw))
        expected = raw.dropna(subset=["Category"]).groupby("Category")["Amount"].sum()
        for row in agg["category_totals"]:
            self.assertAlmostEqual(row["sales"], expected[row["category"]], places=2)
        for c, by_day in agg["category_daily"].items():
            self.assertAlmostEqual(sum(by_day.values()), expected[c], places=2)

    def test_derived_files_match_the_committed_csv(self):
        """Fails if eligible_sales.csv changed but `python sales_data.py` was not run before committing."""
        self.assertFalse(sales_data._stale())


class RebuildTests(unittest.TestCase):
    """A changed CSV is picked up: the Parquet and JSON files are rebuilt from it."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.csv = self.tmp / "eligible_sales.csv"
        pd.read_csv(sales_data.CSV_FILE, nrows=300).to_csv(self.csv, index=False)
        self.patches = [patch.object(sales_data, "CSV_FILE", self.csv),
                        patch.object(sales_data, "PARQUET_FILE", self.tmp / "eligible_sales.parquet"),
                        patch.object(sales_data, "AGG_FILE", self.tmp / "sales_aggregates.json")]
        for p in self.patches:
            p.start()
        sales_data.reset()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        sales_data.reset()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_builds_then_rebuilds_when_the_csv_changes(self):
        self.assertEqual(len(sales_data.lines()), 300)
        self.assertTrue(sales_data.PARQUET_FILE.exists())
        pd.read_csv(sales_data.CSV_FILE, nrows=120).to_csv(self.csv, index=False)
        sales_data.reset()                              # a new process
        self.assertTrue(sales_data._stale())
        self.assertEqual(len(sales_data.lines()), 120)
        self.assertEqual(sales_data.aggregates()["eligible_rows"], 120)

    def test_small_chunks_give_the_same_result(self):
        sales_data.build(chunksize=1000)
        one = sales_data.aggregates()
        sales_data.reset()
        sales_data.build(chunksize=7)
        many = sales_data.aggregates()
        self.assertAlmostEqual(one["total_sales"], many["total_sales"], places=6)
        self.assertEqual(one["category_totals"][0]["category"], many["category_totals"][0]["category"])
        self.assertEqual(list(sales_data.lines()["Category"].dtype.categories),
                         sorted(sales_data.lines()["Category"].astype(str).unique()))


class JsonErrorTests(unittest.TestCase):
    def test_unhandled_error_is_json_with_cors_headers(self):
        client = TestClient(main.app, raise_server_exceptions=False)
        with patch.object(main, "load_sales_aggregates", side_effect=RuntimeError("disk on fire")):
            r = client.get("/sales/summary", headers={"Origin": "http://localhost:5173"})
        self.assertEqual(r.status_code, 500)
        self.assertEqual(r.json()["detail"], "Internal server error.")
        self.assertNotIn("disk on fire", r.json()["detail"])
        self.assertEqual(r.headers.get("access-control-allow-origin"), "http://localhost:5173")


if __name__ == "__main__":
    unittest.main()
