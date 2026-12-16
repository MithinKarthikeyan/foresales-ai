import io

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .builder import kpi_text, money

INK, MUTED, ACCENT = colors.HexColor("#0f172a"), colors.HexColor("#64748b"), colors.HexColor("#4f46e5")


def _tbl(rows, widths=None, header=True):
    t = Table(rows, colWidths=widths, repeatRows=1 if header else 0)
    st = [("FONTSIZE", (0, 0), (-1, -1), 8), ("TEXTCOLOR", (0, 0), (-1, -1), INK),
          ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f1f5f9")]),
          ("LINEBELOW", (0, 0), (-1, 0), 0.6, ACCENT), ("VALIGN", (0, 0), (-1, -1), "TOP"),
          ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    if header:
        st += [("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
    t.setStyle(TableStyle(st))
    return t


def render(rep: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title="ForeSales analytics report")
    ss = getSampleStyleSheet()
    H1 = ParagraphStyle("h1", parent=ss["Title"], textColor=INK, fontSize=22, alignment=0)
    H2 = ParagraphStyle("h2", parent=ss["Heading2"], textColor=ACCENT, fontSize=13, spaceBefore=12, spaceAfter=4)
    B = ParagraphStyle("b", parent=ss["BodyText"], textColor=INK, fontSize=9, leading=12.5)
    S = ParagraphStyle("s", parent=B, textColor=MUTED, fontSize=8)
    P = lambda t, st=B: Paragraph(str(t).replace("&", "&amp;").replace("<", "&lt;"), st)
    m, q = rep["meta"], rep["quality"]
    out = [P("Sales analytics report", H1), P(f"Dataset: {m.get('filename', 'dataset')}  |  {q['rows']:,} rows  |  {q['columns']} columns", S), Spacer(1, 6)]

    out += [P("1. Dataset overview", H2),
            P(f"The file has {q['rows']:,} rows and {q['columns']} columns. Data quality score: {q['quality_score']}/100 "
              f"({q['completeness']}% complete, {q['duplicates']:,} duplicate rows).")]
    rows = [["Field", "Column"]] + [[f.replace("_", " ").title(), c] for f, c in rep["mapping"].items()]
    out += [Spacer(1, 4), _tbl(rows, [50 * mm, 100 * mm])]

    out += [P("2. Data-quality summary", H2)]
    out += [P(f"- {l['detail']}") for l in q["cleaning_log"]] or [P("No cleaning actions were needed.")]
    if q["missing_by_column"]:
        out += [Spacer(1, 4), _tbl([["Column", "Missing", "%"]] + [[r["column"], f"{r['missing']:,}", f"{r['percent']}%"] for r in q["missing_by_column"][:12]], [80 * mm, 30 * mm, 25 * mm])]
    out += [P(q["note"], S)]

    out += [P("3. Key performance indicators", H2),
            _tbl([["Metric", "Value", "Note"]] + [[k["label"], kpi_text(k), (k.get("hint") or k.get("reason") or "")[:60]] for k in rep["kpis"]], [55 * mm, 40 * mm, 65 * mm])]

    ch = rep["charts"]
    def series_table(key, title, cols=("Label", "Value"), limit=12):
        c = ch.get(key)
        if not c or not c["available"]:
            return [P(f"{title}: {c['reason'] if c else 'n/a'}", S)]
        return [P(title, B), _tbl([list(cols)] + [[r["label"], money(r["value"])] for r in c["data"][:limit]], [95 * mm, 45 * mm]), Spacer(1, 4)]

    out += [P("4. Sales performance", H2)] + series_table("monthly", "Revenue by month") + series_table("growth", "Month-over-month growth (%)")
    out += [P("5. Product and category insights", H2)] + series_table("top_products", "Top products") + series_table("categories", "Categories")
    if rep["products"]:
        rows = [["Product", "Revenue", "Share %", "ABC", "Growth %"]]
        for r in rep["products"][:10]:
            rows.append([str(r["product"])[:32], money(r["revenue"]), f"{r['share']:.2f}", r["abc"], "-" if r.get("growth_pct") is None else f"{r['growth_pct']:.1f}"])
        out += [P("Product ABC analysis (A = top 80% of revenue)", B), _tbl(rows, [60 * mm, 32 * mm, 22 * mm, 14 * mm, 22 * mm])]
    out += [P("6. Customer and regional insights", H2)] + series_table("regions", "Top regions") + series_table("customers", "Customers by number of purchases")
    sg = rep["segments"]
    if sg.get("available"):
        out += [P(f"Customer segments ({sg['method']}).", S), _tbl([["Segment", "Customers", "Avg spend", "Share of revenue %"]] + [[s["segment"], f"{s['customers']:,}", money(s["avg_spend"]), s["share_of_revenue"]] for s in sg["segments"]])]
    else:
        out += [P(f"Customer segments: {sg['reason']}", S)]

    out += [P("7. Important trends", H2)]
    for i in rep["insights"]["insights"]:
        if i["category"] in ("Trends", "Overview", "Profit"):
            out.append(P(f"- {i['title']}: {i['text']}"))

    out += [P("8. Anomaly findings", H2)]
    an = rep["anomalies"]
    if not an.get("available"):
        out.append(P(an["reason"]))
    elif not an["anomalies"]:
        out.append(P("No unusual sales days were detected."))
    else:
        out += [P(an["method"], S), _tbl([["Date", "Type", "Actual", "Expected", "z"]] + [[a["date"], a["direction"], money(a["actual"]), money(a["expected"]), a["z"]] for a in an["anomalies"][:12]])]

    out += [P("9. Forecast", H2)]
    fc = rep["forecast"]
    if not fc.get("available"):
        out.append(P(fc["reason"]))
    else:
        out += [P(f"Model used: {fc['chosen']['label']}. {fc['chosen']['reason']}"), P(fc["caveat"], S),
                _tbl([["Date", "Predicted", "Low", "High"]] + [[r["date"], money(r["predicted"]), money(r["lower"]), money(r["upper"])] for r in fc["forecast"][:14]])]

    out += [P("10. Recommendations", H2)]
    ins = rep["insights"]
    if ins.get("ai_text"):
        out += [P("AI-written summary, checked so that every figure comes from your data:", S)] + [P(l.lstrip("-* ")) if not l.startswith("#") else P(l.lstrip("# "), B) for l in ins["ai_text"].splitlines() if l.strip()]
    else:
        out += [P(f"- {i['text']}") for i in ins["insights"] if i["category"] in ("Suggestions", "Risks")] or [P("No specific recommendations from the data.")]
        if ins.get("notice"):
            out.append(P(ins["notice"], S))
    doc.build(out)
    return buf.getvalue()
