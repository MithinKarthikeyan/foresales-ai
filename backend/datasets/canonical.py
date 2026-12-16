"""Build a cleaned, canonical view of a dataset WITHOUT touching the original.

Every operation is recorded in a cleaning log so the user can see exactly what
was changed. Only mapped fields appear in the result.
"""
import hashlib
import json

import numpy as np
import pandas as pd

from .schema_detect import FIELDS, clean_number, parse_dates

NUMERIC = [f for f, s in FIELDS.items() if s["kind"] == "num"]
OUTLIER_FIELDS = ["revenue", "quantity", "unit_price", "profit"]
_CACHE: dict = {}


def mapping_columns(mapping: dict) -> dict:
    """Accept {field: {column:..}} or {field: 'col'} and return {field: column}."""
    out = {}
    for field, value in (mapping or {}).items():
        col = value.get("column") if isinstance(value, dict) else value
        if col and field in FIELDS:
            out[field] = col
    return out


def prepare(raw: pd.DataFrame, mapping: dict, drop_duplicates: bool = True):
    """Return (canonical_df, cleaning_log)."""
    cols = mapping_columns(mapping)
    missing = [c for c in cols.values() if c not in raw.columns]
    if missing:
        raise ValueError(f"Mapped column(s) not found in the dataset: {', '.join(missing)}")

    log = []
    work = raw
    if drop_duplicates:
        dup = raw.duplicated(keep="first")
        if dup.any():
            log.append(dict(step="remove_duplicates", count=int(dup.sum()),
                            detail=f"Removed {int(dup.sum())} exact duplicate rows from the working copy (the original upload is unchanged)."))
            work = raw[~dup]

    out = pd.DataFrame(index=work.index)
    for field, col in cols.items():
        kind = FIELDS[field]["kind"]
        s = work[col]
        if kind == "date":
            parsed = parse_dates(s)
            bad = int((s.notna() & parsed.isna()).sum())
            if bad:
                log.append(dict(step="invalid_dates", count=bad, detail=f"{bad} values in '{col}' are not valid dates; those rows are kept but excluded from time-based analysis."))
            out[field] = parsed
        elif kind == "num":
            parsed = clean_number(s)
            bad = int((s.notna() & parsed.isna()).sum())
            if bad:
                log.append(dict(step="invalid_numbers", count=bad, detail=f"{bad} values in '{col}' are not valid numbers and were treated as missing."))
            out[field] = parsed
        else:
            t = s.astype("string").str.strip()
            t = t.mask(t == "")
            out[field] = t

    if "revenue" not in out and {"quantity", "unit_price"} <= set(out.columns):
        out["revenue"] = out["quantity"] * out["unit_price"]
        log.append(dict(step="derived_revenue", count=int(out["revenue"].notna().sum()),
                        detail="No revenue column was mapped, so revenue was calculated as quantity x unit price."))

    neg = int((out["revenue"] < 0).sum()) if "revenue" in out else 0
    if neg:
        log.append(dict(step="negative_revenue", count=neg, detail=f"{neg} rows have negative revenue (possible returns). They are kept and counted."))

    for field in OUTLIER_FIELDS:
        if field in out:
            n = len(_outlier_idx(out[field]))
            if n:
                log.append(dict(step="outliers_flagged", field=field, count=n, detail=f"{n} extreme values in {field} were flagged (not removed)."))
    return out.reset_index(drop=True), log


def _outlier_idx(s: pd.Series):
    x = s.dropna()
    if len(x) < 20:
        return x.index[:0]
    q1, q3 = x.quantile(0.25), x.quantile(0.75)
    iqr = q3 - q1
    if iqr == 0:
        return x.index[:0]
    return x[(x < q1 - 3 * iqr) | (x > q3 + 3 * iqr)].index


def cached_prepare(dataset_id: str, raw: pd.DataFrame, mapping: dict, drop_duplicates: bool = True):
    key = (dataset_id, hashlib.md5(json.dumps(mapping_columns(mapping), sort_keys=True).encode()).hexdigest(), drop_duplicates)
    if key not in _CACHE:
        if len(_CACHE) >= 8:
            _CACHE.pop(next(iter(_CACHE)))
        _CACHE[key] = prepare(raw, mapping, drop_duplicates)
    return _CACHE[key]


def forget(dataset_id: str) -> None:
    for k in [k for k in _CACHE if k[0] == dataset_id]:
        _CACHE.pop(k, None)


def quality_report(raw: pd.DataFrame, mapping: dict) -> dict:
    canon, log = prepare(raw, mapping, drop_duplicates=True)
    n = len(raw)
    miss = (raw.isna() | (raw.astype(str).apply(lambda c: c.str.strip()) == "")).sum()
    missing = [dict(column=c, missing=int(miss[c]), percent=round(100 * miss[c] / n, 2))
               for c in raw.columns if miss[c] > 0]
    missing.sort(key=lambda r: -r["missing"])
    dups = int(raw.duplicated().sum())

    outliers = []
    for f in OUTLIER_FIELDS:
        if f in canon:
            idx = _outlier_idx(canon[f])
            if len(idx):
                outliers.append(dict(field=f, count=int(len(idx)), max=float(canon[f].max()), median=float(canon[f].median())))

    total_cells = raw.shape[0] * raw.shape[1]
    completeness = 100 * (1 - int(miss.sum()) / total_cells) if total_cells else 100.0
    invalid = sum(l["count"] for l in log if l["step"] in ("invalid_dates", "invalid_numbers"))
    score = max(0.0, completeness - 100 * dups / max(n, 1) - 100 * invalid / max(total_cells, 1))
    return dict(
        rows=n, columns=raw.shape[1], duplicates=dups,
        duplicate_percent=round(100 * dups / n, 2) if n else 0,
        missing_by_column=missing[:50],
        completeness=round(completeness, 2),
        quality_score=round(score, 1),
        outliers=outliers,
        cleaning_log=log,
        note="The original upload is never modified. Cleaning is applied to a working copy.",
    )
