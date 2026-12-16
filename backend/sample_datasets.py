"""Synthetic sales datasets with DIFFERENT structures, used to test that the
platform adapts instead of assuming one schema."""
import numpy as np
import pandas as pd

rng = np.random.default_rng(7)


def _dates(n, days):
    start = pd.Timestamp("2022-01-01")
    return start + pd.to_timedelta(rng.integers(0, days, n), unit="D")


def retail_superstore(n=3000):
    d = _dates(n, 700)
    cat = rng.choice(["Furniture", "Technology", "Office Supplies"], n, p=[.2, .25, .55])
    qty = rng.integers(1, 8, n)
    sales = np.round(rng.gamma(2.0, 120, n) * qty, 2)
    return pd.DataFrame({
        "Order ID": [f"CA-{i // 2:05d}" for i in range(n)], "Order Date": d.strftime("%m/%d/%Y"),
        "Customer ID": rng.choice([f"C{i:04d}" for i in range(400)], n), "Customer Name": rng.choice([f"Name {i}" for i in range(400)], n),
        "Segment": rng.choice(["Consumer", "Corporate"], n), "Region": rng.choice(["West", "East", "Central", "South"], n),
        "Category": cat, "Product Name": [f"{c} item {rng.integers(1, 60)}" for c in cat],
        "Sales": sales, "Quantity": qty, "Discount": rng.choice([0, 0.1, 0.2, 0.3], n), "Profit": np.round(sales * rng.normal(0.12, 0.2, n), 2)})


def supermarket(n=1000):
    d = _dates(n, 90)
    price = np.round(rng.uniform(10, 100, n), 2)
    qty = rng.integers(1, 11, n)
    cogs = price * qty
    return pd.DataFrame({
        "Invoice ID": [f"{rng.integers(100,999)}-{rng.integers(10,99)}-{i:04d}" for i in range(n)], "Branch": rng.choice(list("ABC"), n),
        "City": rng.choice(["Yangon", "Naypyitaw", "Mandalay"], n), "Customer type": rng.choice(["Member", "Normal"], n),
        "Product line": rng.choice(["Health and beauty", "Electronic accessories", "Food and beverages", "Sports and travel"], n),
        "Unit price": price, "Quantity": qty, "Tax 5%": np.round(cogs * .05, 4), "Total": np.round(cogs * 1.05, 4),
        "Date": d.strftime("%m/%d/%Y"), "Payment": rng.choice(["Cash", "Credit card", "Ewallet"], n), "cogs": cogs,
        "gross income": np.round(cogs * .05, 4), "Rating": np.round(rng.uniform(4, 10, n), 1)})


def ecommerce_transactions(n=8000):
    d = _dates(n, 600) + pd.to_timedelta(rng.integers(0, 86400, n), unit="s")
    return pd.DataFrame({
        "InvoiceNo": [f"5{i // 3:05d}" for i in range(n)], "StockCode": rng.choice([f"SKU{i}" for i in range(150)], n),
        "Description": rng.choice([f"WHITE HANGING HEART {i}" for i in range(150)], n), "Quantity": rng.integers(1, 20, n),
        "InvoiceDate": d.strftime("%Y-%m-%d %H:%M:%S"), "UnitPrice": np.round(rng.uniform(0.5, 30, n), 2),
        "CustomerID": rng.choice([f"{12000 + i}" for i in range(500)], n), "Country": rng.choice(["United Kingdom", "France", "Germany", "Spain"], n, p=[.8, .08, .07, .05])})


def custom_names(n=1500):
    d = _dates(n, 400)
    return pd.DataFrame({
        "Purchase Date": d.strftime("%d-%b-%Y"), "Item Name": rng.choice([f"Gadget {i}" for i in range(30)], n),
        "Total Amount": ["$" + f"{v:,.2f}" for v in rng.gamma(2, 80, n)], "Buyer Location": rng.choice(["Delhi", "Mumbai", "Pune", "Chennai"], n),
        "Pay Mode": rng.choice(["UPI", "Card", "COD"], n), "Units": rng.integers(1, 5, n)})


def dirty(n=1200):
    df = retail_superstore(n)
    df = pd.concat([df, df.sample(60, random_state=1)], ignore_index=True)           # duplicates
    df["Sales"] = df["Sales"].astype(object)
    df.loc[df.sample(40, random_state=2).index, "Sales"] = "twelve"                        # text in numbers
    df.loc[df.sample(50, random_state=3).index, "Order Date"] = "not a date"           # bad dates
    df.loc[df.sample(80, random_state=4).index, "Category"] = None                    # missing
    df.loc[df.sample(5, random_state=5).index, "Sales"] = "9999999"                    # outliers
    return df


ALL = dict(retail=retail_superstore, supermarket=supermarket, ecommerce=ecommerce_transactions, custom=custom_names, dirty=dirty)
