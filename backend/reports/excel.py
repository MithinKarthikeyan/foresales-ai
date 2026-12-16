import io

import pandas as pd
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from .builder import kpi_text


def _write(xw, name, df):
    df.to_excel(xw, sheet_name=name[:31], index=False)
    ws = xw.sheets[name[:31]]
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="4F46E5")
    for i, col in enumerate(df.columns, 1):
        width = max([len(str(col))] + [len(str(v)) for v in df[col].head(200)]) + 2
        ws.column_dimensions[get_column_letter(i)].width = min(width, 60)
    ws.freeze_panes = "A2"


def render(rep: dict) -> bytes:
    buf = io.BytesIO()
    q = rep["quality"]
    with pd.ExcelWriter(buf, engine="openpyxl") as xw:
        _write(xw, "Overview", pd.DataFrame([["File", rep["meta"].get("filename")], ["Rows", q["rows"]], ["Columns", q["columns"]],
                                              ["Quality score", q["quality_score"]], ["Duplicates", q["duplicates"]]] +
                                             [[f"Mapped: {f}", c] for f, c in rep["mapping"].items()], columns=["Item", "Value"]))
        _write(xw, "KPIs", pd.DataFrame([[k["label"], kpi_text(k), k.get("hint") or k.get("reason") or ""] for k in rep["kpis"]], columns=["Metric", "Value", "Note"]))
        _write(xw, "Data quality", pd.DataFrame(q["cleaning_log"] or [dict(step="none", detail="No cleaning needed", count=0)])[["step", "count", "detail"]])
        for key, name in (("monthly", "Monthly revenue"), ("top_products", "Top products"), ("categories", "Categories"), ("regions", "Regions"), ("growth", "Growth")):
            c = rep["charts"].get(key)
            if c and c["available"]:
                _write(xw, name, pd.DataFrame(c["data"]))
        if rep["products"]:
            _write(xw, "Product analysis", pd.DataFrame(rep["products"]))
        if rep["segments"].get("available"):
            _write(xw, "Segments", pd.DataFrame(rep["segments"]["segments"]))
        an = rep["anomalies"]
        if an.get("available") and an["anomalies"]:
            _write(xw, "Anomalies", pd.DataFrame(an["anomalies"]))
        fc = rep["forecast"]
        if fc.get("available"):
            _write(xw, "Forecast (predicted)", pd.DataFrame(fc["forecast"]))
            _write(xw, "Model leaderboard", pd.DataFrame(fc["leaderboard"]))
        _write(xw, "Insights", pd.DataFrame([[i["category"], i["title"], i["text"]] for i in rep["insights"]["insights"]], columns=["Category", "Title", "Insight"]))
    return buf.getvalue()
