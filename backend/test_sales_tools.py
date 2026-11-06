import unittest
from unittest.mock import patch

import pandas as pd

import sales_tools

# 5 rows but only 3 orders. Order A-1 has two kurtas and one Set.
SAMPLE = pd.DataFrame({
    "Order ID": ["A-1", "A-1", "A-1", "B-2", "C-3"],
    "Date": ["2022-04-01"] * 5,
    "Category": ["kurta", "kurta", "Set", "kurta", "Set"],
    "Qty": [1, 1, 1, 2, 1],
    "Amount": [100.0, 150.0, 200.0, 300.0, 400.0],
})


@patch.object(sales_tools, "load_sales", return_value=SAMPLE)
class OrderCountTests(unittest.TestCase):
    def test_total_orders_counts_unique_order_ids(self, _):
        result = sales_tools.total_sales()
        self.assertEqual(result["total_orders"], 3)
        self.assertEqual(result["total_line_items"], 5)

    def test_total_sales_still_sums_every_row(self, _):
        self.assertEqual(sales_tools.total_sales()["total_sales"], 1150.0)

    def test_category_orders_are_unique_per_category(self, _):
        rows = {r["category"]: r for r in sales_tools.category_breakdown()}
        self.assertEqual(rows["kurta"]["orders"], 2)   # A-1 (two rows) and B-2
        self.assertEqual(rows["Set"]["orders"], 2)     # A-1 and C-3
        self.assertEqual(rows["kurta"]["units"], 4)    # units still count items


if __name__ == "__main__":
    unittest.main()
