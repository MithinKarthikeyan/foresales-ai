"""Map arbitrary column names to canonical sales fields.

Name matching (synonyms, token overlap, fuzzy) is combined with value profiling
(does it parse as a date / number?). Nothing is assumed: a field is only mapped
when a real column supports it. Low-confidence matches are flagged for review.
"""
import re
from difflib import SequenceMatcher

import pandas as pd

FIELDS = {
    "order_id": dict(kind="id", syn=["order id", "orderid", "order no", "order number", "invoice no", "invoice number", "invoice", "transaction id", "receipt no", "receipt", "order"]),
    "date": dict(kind="date", syn=["order date", "date", "purchase date", "transaction date", "invoice date", "invoicedate", "sale date", "sales date", "order datetime", "timestamp", "day"]),
    "product": dict(kind="text", syn=["product name", "product", "item name", "item", "product title", "item description", "description", "sku", "style", "stock code", "stockcode", "product id"]),
    "category": dict(kind="text", syn=["product category", "category", "product line", "department", "product type", "item category", "sub category", "type", "segment"]),
    "customer_id": dict(kind="id", syn=["customer id", "customerid", "cust id", "client id", "user id", "customer no", "customer number", "buyer id"]),
    "customer_name": dict(kind="text", syn=["customer name", "customer", "client name", "client", "buyer", "name"]),
    "quantity": dict(kind="num", syn=["quantity", "qty", "units sold", "units", "order quantity", "quantity ordered", "no of units"]),
    "unit_price": dict(kind="num", syn=["unit price", "unitprice", "price each", "selling price", "price", "rate", "item price", "sale price"]),
    "revenue": dict(kind="num", syn=["revenue", "total sales", "sales", "total amount", "net sales", "gross sales", "sales amount", "sale amount", "total revenue", "amount", "line total", "total", "turnover"]),
    "profit": dict(kind="num", syn=["profit", "net profit", "gross profit", "gross income", "margin amount", "earnings"]),
    "discount": dict(kind="num", syn=["discount", "discount amount", "discount percent", "discount %", "discount rate", "promo discount"]),
    "region": dict(kind="text", syn=["region", "state", "ship state", "province", "area", "zone", "territory", "branch", "location", "city", "ship city"]),
    "country": dict(kind="text", syn=["country", "ship country", "nation", "country code"]),
    "payment_method": dict(kind="text", syn=["payment method", "payment type", "payment mode", "pay mode", "payment", "payment_method"]),
}
LABELS = {
    "order_id": "Order ID", "date": "Order date", "product": "Product", "category": "Category",
    "customer_id": "Customer ID", "customer_name": "Customer name", "quantity": "Quantity",
    "unit_price": "Unit price", "revenue": "Revenue / sales", "profit": "Profit",
    "discount": "Discount", "region": "Region", "country": "Country", "payment_method": "Payment method",
}
ACCEPT = 0.6   # at or above: mapped automatically
REVIEW = 0.4   # between: suggested but flagged for the user to confirm
SAMPLE = 2000


def norm(name: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", str(name).lower())).strip()


def clean_number(series: pd.Series) -> pd.Series:
    """Parse numbers that may contain currency symbols, commas, %, spaces."""
    s = series.astype(str).str.strip()
    neg = s.str.match(r"^\(.*\)$")
    s = s.str.replace(r"[^0-9.,\-eE]", "", regex=True).str.replace(",", "", regex=False)
    out = pd.to_numeric(s, errors="coerce")
    out[neg & out.notna()] = -out[neg & out.notna()].abs()
    out[series.isna()] = float("nan")
    return out


def parse_dates(series: pd.Series) -> pd.Series:
    s = series.astype(str).str.strip()
    s = s.where(series.notna())
    a = pd.to_datetime(s, errors="coerce", format="mixed", dayfirst=False)
    b = pd.to_datetime(s, errors="coerce", format="mixed", dayfirst=True)
    return b if b.notna().sum() > a.notna().sum() else a


def _name_score(col: str, syn: list[str]) -> float:
    n = norm(col)
    if not n:
        return 0.0
    best = 0.0
    ntok = set(n.split())
    for i, s in enumerate(syn):
        pen = min(i * 0.012, 0.15)
        if n == s:
            best = max(best, 1.0 - pen)
            continue
        stok = set(s.split())
        if stok and (stok <= ntok or ntok <= stok) and len(stok & ntok) >= 1 and len(s) > 3:
            head = 0.1 if (n.split()[-1] in stok) else 0.0   # "Buyer Location" is about location, not buyer
            best = max(best, 0.72 + head - pen)
        ratio = SequenceMatcher(None, n, s).ratio()
        if ratio >= 0.82:
            best = max(best, ratio * 0.85 - pen)
    return best


def _profile(series: pd.Series) -> dict:
    s = series.dropna().astype(str).str.strip()
    s = s[s != ""]
    if s.empty:
        return dict(n=0, num=0.0, date=0.0, uniq=0.0, card=0)
    sample = s.sample(min(len(s), SAMPLE), random_state=0) if len(s) > SAMPLE else s
    num = clean_number(sample).notna().mean()
    # a pure number column is not a date, even though some parsers accept it
    looks_dateish = sample.str.contains(r"[-/:]|[A-Za-z]{3}", regex=True).mean()
    date = parse_dates(sample).notna().mean() if looks_dateish > 0.6 else 0.0
    return dict(n=len(s), num=float(num), date=float(date), uniq=s.nunique() / len(s), card=int(s.nunique()))


def _compatible(kind: str, prof: dict) -> float:
    """Multiplier 0..1 for how well the values fit the field's expected type."""
    if prof["n"] == 0:
        return 0.0
    if kind == "date":
        return 1.0 if prof["date"] >= 0.8 else (0.4 if prof["date"] >= 0.5 else 0.0)
    if kind == "num":
        return 1.0 if prof["num"] >= 0.8 else (0.3 if prof["num"] >= 0.5 else 0.0)
    if kind == "text":
        # low-cardinality-ish text; a mostly-numeric column is not a category/region
        if prof["num"] > 0.95 and prof["uniq"] > 0.5:
            return 0.2
        return 1.0 if prof["uniq"] < 0.9 or prof["card"] < 5000 else 0.5
    return 1.0  # id


def detect(raw: pd.DataFrame) -> dict:
    profiles = {c: _profile(raw[c]) for c in raw.columns}
    candidates = []  # (score, field, column)
    for field, spec in FIELDS.items():
        for col in raw.columns:
            ns = _name_score(col, spec["syn"])
            prof = profiles[col]
            if ns == 0 and spec["kind"] == "date" and prof["date"] >= 0.95:
                ns = 0.5   # unknown name but values are clearly dates
            if ns == 0:
                continue
            candidates.append((ns * _compatible(spec["kind"], prof), field, col))

    candidates.sort(reverse=True)
    mapping, used_cols, used_fields = {}, set(), set()
    for score, field, col in candidates:
        if score < REVIEW or field in used_fields or col in used_cols:
            continue
        mapping[field] = dict(column=col, confidence=round(score, 2), needs_review=score < ACCEPT)
        used_fields.add(field)
        used_cols.add(col)

    missing = [f for f in FIELDS if f not in mapping]
    warnings = []
    if "date" not in mapping:
        warnings.append("No date column detected: time-based charts, trends and forecasts need one.")
    if "revenue" not in mapping and not ({"quantity", "unit_price"} <= used_fields):
        warnings.append("No revenue/sales column detected (and no quantity x price to derive it). Map one to enable revenue analytics.")
    if any(m["needs_review"] for m in mapping.values()):
        warnings.append("Some columns were matched with low confidence. Please review the mapping.")
    return dict(
        mapping={f: m for f, m in mapping.items()},
        unmapped_fields=missing,
        warnings=warnings,
        labels=LABELS,
    )
