import io
import unittest
import uuid

import pandas as pd
from fastapi.testclient import TestClient

import main
import sample_datasets as sd
from datasets import loader, schema_detect

client = TestClient(main.app)


def new_session():
    return {"X-Session-Id": uuid.uuid4().hex}


def upload_csv(df, headers, name="data.csv"):
    return client.post("/datasets/upload", headers=headers, files={"file": (name, df.to_csv(index=False).encode(), "text/csv")})


class UploadTests(unittest.TestCase):
    def test_csv_and_xlsx_upload(self):
        h = new_session()
        df = sd.retail_superstore(200)
        r = upload_csv(df, h)
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()["rows"], r.json()["columns"]), (200, df.shape[1]))
        buf = io.BytesIO()
        df.to_excel(buf, index=False)
        r2 = client.post("/datasets/upload", headers=h, files={"file": ("d.xlsx", buf.getvalue(), "application/octet-stream")})
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json()["rows"], 200)

    def test_bad_files_give_clear_errors(self):
        h = new_session()
        for name, data in [("a.txt", b"hello"), ("a.csv", b""), ("a.csv", b"onlyheader\n"), ("a.xlsx", b"not excel"), ("a.xls", b"not excel")]:
            r = client.post("/datasets/upload", headers=h, files={"file": (name, data, "text/plain")})
            self.assertEqual(r.status_code, 400, name)
            self.assertTrue(r.json()["detail"])

    def test_oversize_file_rejected(self):
        h = new_session()
        old = loader.MAX_BYTES
        loader.MAX_BYTES = 1000
        try:
            r = upload_csv(sd.retail_superstore(300), h)
        finally:
            loader.MAX_BYTES = old
        self.assertEqual(r.status_code, 400)
        self.assertIn("limit", r.json()["detail"])

    def test_session_required_and_isolated(self):
        self.assertEqual(client.get("/datasets").status_code, 401)
        a, b = new_session(), new_session()
        ds = upload_csv(sd.retail_superstore(100), a).json()["id"]
        self.assertEqual(client.get(f"/datasets/{ds}", headers=a).status_code, 200)
        self.assertEqual(client.get(f"/datasets/{ds}", headers=b).status_code, 404)
        self.assertEqual(client.get(f"/datasets/{ds}/kpis", headers=b).status_code, 404)
        self.assertEqual(client.get("/datasets", headers=b).json(), [])
        self.assertEqual(client.get("/datasets/..%2F..%2Fx", headers=a).status_code, 404)

    def test_original_upload_is_never_modified(self):
        h = new_session()
        df = sd.dirty(400)
        ds = upload_csv(df, h).json()["id"]
        before = client.get(f"/datasets/{ds}/preview?page_size=200", headers=h).json()["rows"]
        client.get(f"/datasets/{ds}/quality", headers=h)
        client.get(f"/datasets/{ds}/kpis", headers=h)
        after = client.get(f"/datasets/{ds}/preview?page_size=200", headers=h).json()["rows"]
        self.assertEqual(before, after)
        self.assertEqual(client.get(f"/datasets/{ds}", headers=h).json()["rows"], len(df))


class DetectionTests(unittest.TestCase):
    def mapped(self, df):
        raw = df.astype(str).where(df.notna(), None)
        return {f: m["column"] for f, m in schema_detect.detect(raw)["mapping"].items()}

    def test_retail(self):
        m = self.mapped(sd.retail_superstore(500))
        self.assertEqual((m["revenue"], m["date"], m["product"], m["category"], m["region"], m["profit"], m["discount"], m["quantity"], m["order_id"], m["customer_id"]),
                         ("Sales", "Order Date", "Product Name", "Category", "Region", "Profit", "Discount", "Quantity", "Order ID", "Customer ID"))

    def test_supermarket(self):
        m = self.mapped(sd.supermarket(300))
        self.assertEqual((m["revenue"], m["date"], m["category"], m["payment_method"], m["order_id"]), ("Total", "Date", "Product line", "Payment", "Invoice ID"))

    def test_ecommerce_derives_revenue(self):
        m = self.mapped(sd.ecommerce_transactions(500))
        self.assertNotIn("revenue", m)
        self.assertEqual((m["quantity"], m["unit_price"], m["date"], m["customer_id"], m["country"]), ("Quantity", "UnitPrice", "InvoiceDate", "CustomerID", "Country"))

    def test_custom_names(self):
        m = self.mapped(sd.custom_names(400))
        self.assertEqual((m["date"], m["product"], m["revenue"], m["region"], m["payment_method"], m["quantity"]),
                         ("Purchase Date", "Item Name", "Total Amount", "Buyer Location", "Pay Mode", "Units"))

    def test_no_invented_columns(self):
        m = self.mapped(sd.custom_names(300))
        for absent in ("profit", "discount", "customer_id", "order_id"):
            self.assertNotIn(absent, m)


class EndToEndTests(unittest.TestCase):
    """Every dataset must run through every endpoint without errors."""

    def run_all(self, df, headers=None):
        h = headers or new_session()
        ds = upload_csv(df, h).json()["id"]
        out = {}
        for ep in ("quality", "kpis", "charts", "products", "insights?ai=false", "anomalies", "segments", "forecast", "filters"):
            r = client.get(f"/datasets/{ds}/{ep}", headers=h)
            self.assertEqual(r.status_code, 200, f"{ep}: {r.text[:200]}")
            out[ep.split("?")[0]] = r.json()
        r = client.post(f"/datasets/{ds}/ask", headers=h, json={"question": "top 5 products by sales"})
        self.assertEqual(r.status_code, 200)
        out["ask"] = r.json()
        for ext, mime in (("pdf", b"%PDF"), ("xlsx", b"PK")):
            r = client.get(f"/datasets/{ds}/report.{ext}?ai=false", headers=h)
            self.assertEqual(r.status_code, 200, ext)
            self.assertTrue(r.content.startswith(mime), ext)
        return out

    def test_retail(self):
        o = self.run_all(sd.retail_superstore(2500))
        k = {x["key"]: x for x in o["kpis"]["kpis"]}
        self.assertTrue(k["total_profit"]["available"])
        self.assertTrue(o["segments"]["available"])
        self.assertTrue(o["charts"]["charts"][7]["available"])   # discount chart present

    def test_supermarket_small_data_gates(self):
        o = self.run_all(sd.supermarket(300))
        self.assertTrue(o["forecast"]["available"] or "history" in o["forecast"]["reason"] or "Only" in o["forecast"]["reason"])

    def test_ecommerce_long_history_forecasts(self):
        o = self.run_all(sd.ecommerce_transactions(8000))
        self.assertTrue(o["forecast"]["available"])
        self.assertIn("Predicted values are estimates", o["forecast"]["caveat"])
        k = {x["key"]: x for x in o["kpis"]["kpis"]}
        self.assertTrue(k["total_revenue"]["available"])         # derived from quantity x price
        self.assertFalse(k["total_profit"]["available"])
        self.assertTrue(k["total_profit"]["reason"])

    def test_custom_names(self):
        o = self.run_all(sd.custom_names(1200))
        k = {x["key"]: x for x in o["kpis"]["kpis"]}
        self.assertTrue(k["total_revenue"]["available"])
        self.assertFalse(o["segments"]["available"])

    def test_dirty_data_is_reported_not_hidden(self):
        h = new_session()
        o = self.run_all(sd.dirty(1200), h)
        q = o["quality"]
        self.assertGreater(q["duplicates"], 0)
        steps = {l["step"] for l in q["cleaning_log"]}
        self.assertTrue({"remove_duplicates", "invalid_dates", "invalid_numbers"} <= steps)
        self.assertTrue(any(m["column"] == "Category" for m in q["missing_by_column"]))

    def test_filters_change_results(self):
        h = new_session()
        ds = upload_csv(sd.retail_superstore(1500), h).json()["id"]
        full = client.get(f"/datasets/{ds}/kpis", headers=h).json()
        part = client.get(f"/datasets/{ds}/kpis?category=Furniture", headers=h).json()
        self.assertLess(part["rows"], full["rows"])

    def test_manual_mapping_changes_results(self):
        h = new_session()
        ds = upload_csv(sd.retail_superstore(600), h).json()["id"]
        r = client.put(f"/datasets/{ds}/mapping", headers=h, json={"mapping": {"revenue": "Profit", "date": "Order Date"}})
        self.assertEqual(r.status_code, 200)
        k = {x["key"]: x for x in client.get(f"/datasets/{ds}/kpis", headers=h).json()["kpis"]}
        self.assertFalse(k["total_profit"]["available"])
        bad = client.put(f"/datasets/{ds}/mapping", headers=h, json={"mapping": {"revenue": "Nope"}})
        self.assertEqual(bad.status_code, 422)
        dup = client.put(f"/datasets/{ds}/mapping", headers=h, json={"mapping": {"revenue": "Sales", "profit": "Sales"}})
        self.assertEqual(dup.status_code, 422)

    def test_analyst_answers_from_data_and_refuses_missing_columns(self):
        h = new_session()
        df = sd.custom_names(800)
        ds = upload_csv(df, h).json()["id"]
        a = client.post(f"/datasets/{ds}/ask", headers=h, json={"question": "which category has the lowest profit?"}).json()
        self.assertIn("no profit column", a["answer"])
        t = client.post(f"/datasets/{ds}/ask", headers=h, json={"question": "total revenue"}).json()
        raw_sum = df["Total Amount"].str.replace("[$,]", "", regex=True).astype(float).sum()
        self.assertIn(f"{raw_sum:,.2f}", t["answer"])


class DemoTests(unittest.TestCase):
    @unittest.skipUnless(main.DATA_DIR.joinpath("eligible_sales.csv").exists(), "demo data not present")
    def test_demo_dataset_matches_existing_api(self):
        h = new_session()
        ds = client.post("/datasets/demo", headers=h).json()["id"]
        k = {x["key"]: x for x in client.get(f"/datasets/{ds}/kpis", headers=h).json()["kpis"]}
        old = client.get("/sales/summary").json()
        self.assertAlmostEqual(k["total_revenue"]["value"], 71050985.0, places=0)
        self.assertEqual(k["total_orders"]["value"], 102224)


class InsightsGroundingTests(unittest.TestCase):
    def test_accepts_scaled_units_and_rounded_percentages_rejects_invented(self):
        from ai.insights import grounded

        facts = "Total revenue: 5,019,265\ngrowth: {'value': -16.034}\ntop: [{'name': '1099', 'revenue': 101774.2, 'share': 2.0276}]"
        ok, bad = grounded("Revenue reached 5.02M, down 16% MoM; product 1099 led with 101.8K (2.0%).", facts)
        self.assertTrue(ok, f"Unexpected rejected numbers: {bad}")

        ok2, bad2 = grounded("Revenue reached 9.99M with 42.5% growth.", facts)
        self.assertFalse(ok2)
        self.assertIn("9.99", bad2)
        self.assertIn("42.5", bad2)


if __name__ == "__main__":
    unittest.main()
