"""Store views (orders, products, regions, pulse) and the partial-day fix in /forecast."""
import unittest

import pandas as pd
from fastapi.testclient import TestClient

import main
import store_api

client = TestClient(main.app)


class StateNameTests(unittest.TestCase):
    def test_spellings_merge(self):
        for raw in ("Rajshthan", "RJ", "rajsthan", " RAJASTHAN "):
            self.assertEqual(store_api.clean_state(raw), "RAJASTHAN")
        self.assertEqual(store_api.clean_state("New Delhi"), "DELHI")
        self.assertEqual(store_api.clean_state("Orissa"), "ODISHA")
        self.assertEqual(store_api.clean_state(None), "UNKNOWN")


class OrdersTests(unittest.TestCase):
    def test_counts_add_up_and_rows_are_orders(self):
        j = client.get("/store/orders?limit=5").json()
        c = j["counts"]
        self.assertEqual(c["all"], sum(v for k, v in c.items() if k != "all"))
        self.assertEqual(j["total"], c["all"])
        self.assertEqual(len(j["rows"]), 5)
        lines = pd.read_csv(store_api.DATA_FILE, usecols=["Order ID"])
        self.assertEqual(c["all"], lines["Order ID"].nunique())
        for r in j["rows"]:
            self.assertEqual(len(r["items"]), r["lines"])
            self.assertAlmostEqual(sum(i["amount"] for i in r["items"]), r["total"], places=1)
        dates = [r["date"] for r in j["rows"]]
        self.assertEqual(dates, sorted(dates, reverse=True))

    def test_status_filter_and_search(self):
        j = client.get("/store/orders?status=returned&limit=20").json()
        self.assertTrue(j["rows"])
        self.assertTrue(all(r["group"] == "returned" for r in j["rows"]))
        oid = j["rows"][0]["order_id"]
        hit = client.get(f"/store/orders?q={oid}").json()
        self.assertEqual(hit["total"], 1)
        self.assertEqual(client.get(f"/store/orders/{oid}").json()["order"]["order_id"], oid)
        self.assertEqual(client.get("/store/orders/does-not-exist").status_code, 404)

    def test_bad_inputs(self):
        self.assertEqual(client.get("/store/orders?status=pending").status_code, 422)
        self.assertEqual(client.get("/store/orders?fulfilment=mars").status_code, 422)
        self.assertEqual(client.get("/store/orders?sort=random").status_code, 422)

    def test_amount_sort(self):
        rows = client.get("/store/orders?sort=amount&limit=10").json()["rows"]
        totals = [r["total"] for r in rows]
        self.assertEqual(totals, sorted(totals, reverse=True))


class ProductsTests(unittest.TestCase):
    def test_styles_and_sizes(self):
        j = client.get("/store/products?limit=6").json()
        self.assertEqual(len(j["rows"]), 6)
        revenues = [r["revenue"] for r in j["rows"]]
        self.assertEqual(revenues, sorted(revenues, reverse=True))
        for r in j["rows"]:
            self.assertEqual(sum(s["units"] for s in r["sizes"]), r["units"])
            self.assertEqual(len(r["weekly_units"]), len(j["weeks"]))
            self.assertTrue(set(r["quiet_sizes"]) <= {s["size"] for s in r["sizes"]})
        self.assertEqual(sum(c["styles"] for c in j["categories"]), j["all"])

    def test_quiet_only_and_category(self):
        j = client.get("/store/products?quiet_only=true&limit=50").json()
        self.assertTrue(all(r["quiet_sizes"] for r in j["rows"]))
        self.assertEqual(j["total"], j["quiet"]["styles"])
        k = client.get("/store/products?category=kurta&limit=50").json()
        self.assertTrue(all(r["category"] == "kurta" for r in k["rows"]))


class RegionsTests(unittest.TestCase):
    def test_shares_add_to_100(self):
        j = client.get("/store/regions").json()
        self.assertAlmostEqual(sum(r["share"] for r in j["rows"]), 100, delta=0.5)
        names = [r["key"] for r in j["rows"]]
        self.assertEqual(len(names), len(set(names)))
        self.assertNotIn("RJ", names)
        top = j["rows"][0]
        d = client.get(f"/store/regions/{top['key']}").json()
        self.assertTrue(d["cities"])
        self.assertEqual(client.get("/store/regions/ATLANTIS").status_code, 404)


class PulseTests(unittest.TestCase):
    def test_last_full_day(self):
        j = client.get("/store/pulse").json()
        self.assertNotIn(j["date"], j["partial_days"])
        self.assertEqual(j["orders"], sum(j["groups"].values()))
        self.assertLessEqual(len(j["daily"]), 30)
        self.assertEqual(j["daily"][-1]["date"], j["date"])


class ForecastPartialDayTests(unittest.TestCase):
    def test_partial_last_day_is_replaced_not_used_raw(self):
        j = client.get("/forecast?days=3").json()
        excluded = main.load_excluded_dates()
        if not excluded:
            self.skipTest("metrics.json has no excluded dates")
        self.assertEqual(len(j["replaced_partial_days"]), len(excluded))
        r = j["replaced_partial_days"][0]
        self.assertIn(r["date"], excluded)
        self.assertGreater(r["model_estimate"], r["partial_actual"])
        self.assertEqual(j["history_end"], r["date"])
        self.assertEqual(j["forecast"][0]["date"], (pd.Timestamp(r["date"]) + pd.Timedelta(days=1)).strftime("%Y-%m-%d"))


if __name__ == "__main__":
    unittest.main()
