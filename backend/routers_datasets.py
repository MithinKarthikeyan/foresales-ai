"""Dataset-scoped API: upload, preview, mapping, quality, KPIs, charts, AI, ML, reports.

Every route needs the session id (header X-Session-Id, or ?session= for file
downloads). A dataset can only be reached by the session that created it.
"""
import io
import math
from datetime import date

import pandas as pd
from fastapi import APIRouter, File, Header, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel

from analytics import kpis as K
from datasets import canonical, loader, schema_detect, store
from ml.anomaly import detect_anomalies
from ml.series import build_series

# scikit-learn, openpyxl and reportlab cost ~90 MB of memory just to import, so the modules that use them
# (ai.analyst, ai.insights, ml.forecast, ml.segment, reports.*) are imported inside the routes that need them.

router = APIRouter(prefix="/datasets", tags=["datasets"])
DEMO_FILE = store.BASE.parent / "data" / "eligible_sales.csv"


def sid(header, query=None):
    try:
        return store.valid_session(header or query)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


def load(session, ds_id):
    try:
        meta = store.get_meta(session, ds_id)
        raw = store.load_raw(session, ds_id)
    except store.NotFound as exc:
        raise HTTPException(status_code=404, detail="Dataset not found.") from exc
    return meta, raw


def clean(session, ds_id, filters=None):
    meta, raw = load(session, ds_id)
    mapping = meta.get("mapping", {})
    if not canonical.mapping_columns(mapping):
        raise HTTPException(status_code=409, detail="No columns are mapped yet. Confirm the column mapping first.")
    df, log = canonical.cached_prepare(ds_id, raw, mapping)
    return meta, raw, K.apply_filters(df, filters), df


def jsonable(x):
    if isinstance(x, dict):
        return {k: jsonable(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [jsonable(v) for v in x]
    if isinstance(x, float) and (math.isnan(x) or math.isinf(x)):
        return None
    if hasattr(x, "item") and not isinstance(x, (str, bytes)):
        try:
            return jsonable(x.item())
        except Exception:
            return str(x)
    if isinstance(x, (pd.Timestamp, date)):
        return str(x)
    return x


def register(session, raw, filename, size):
    detection = schema_detect.detect(raw)
    meta = store.create(session, raw, dict(
        filename=filename, size_bytes=size, rows=int(len(raw)), columns=int(raw.shape[1]),
        column_names=list(raw.columns), mapping=detection["mapping"], detection=detection))
    return meta


@router.post("/upload")
async def upload(file: UploadFile = File(...), x_session_id: str | None = Header(None)):
    session = sid(x_session_id)
    try:
        loader.check_name(file.filename)
        data = await file.read(loader.MAX_BYTES + 1)
        raw = loader.read_upload(file.filename, data)
    except loader.UploadError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return jsonable(register(session, raw, file.filename, len(data)))


@router.post("/demo")
def load_demo(x_session_id: str | None = Header(None)):
    session = sid(x_session_id)
    if not DEMO_FILE.exists():
        raise HTTPException(status_code=404, detail="The demo dataset file is not available on this server.")
    raw = loader.read_upload(DEMO_FILE.name, DEMO_FILE.read_bytes(), enforce_limit=False)
    return jsonable(register(session, raw, "Amazon sales demo (" + DEMO_FILE.name + ")", DEMO_FILE.stat().st_size))


@router.get("")
def list_all(x_session_id: str | None = Header(None)):
    return jsonable(store.list_datasets(sid(x_session_id)))


@router.get("/{ds_id}")
def get_one(ds_id: str, x_session_id: str | None = Header(None)):
    return jsonable(load(sid(x_session_id), ds_id)[0])


@router.delete("/{ds_id}")
def delete_one(ds_id: str, x_session_id: str | None = Header(None)):
    session = sid(x_session_id)
    load(session, ds_id)
    canonical.forget(ds_id)
    store.delete(session, ds_id)
    return {"deleted": ds_id}


@router.get("/{ds_id}/preview")
def preview(ds_id: str, page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=200), x_session_id: str | None = Header(None)):
    meta, raw = load(sid(x_session_id), ds_id)
    start = (page - 1) * page_size
    chunk = raw.iloc[start:start + page_size].where(raw.iloc[start:start + page_size].notna(), None)
    return jsonable(dict(columns=list(raw.columns), rows=chunk.to_dict("records"), page=page, page_size=page_size, total_rows=len(raw)))


class MappingBody(BaseModel):
    mapping: dict[str, str | None]


@router.put("/{ds_id}/mapping")
def set_mapping(ds_id: str, body: MappingBody, x_session_id: str | None = Header(None)):
    session = sid(x_session_id)
    meta, raw = load(session, ds_id)
    new = {}
    for field, col in body.mapping.items():
        if field not in schema_detect.FIELDS:
            raise HTTPException(status_code=422, detail=f"Unknown field '{field}'.")
        if col:
            if col not in raw.columns:
                raise HTTPException(status_code=422, detail=f"Column '{col}' is not in the dataset.")
            new[field] = dict(column=col, confidence=1.0, needs_review=False, manual=True)
    if len({m["column"] for m in new.values()}) != len(new):
        raise HTTPException(status_code=422, detail="The same column can't be mapped to two fields.")
    meta["mapping"] = new
    store.save_meta(session, ds_id, meta)
    canonical.forget(ds_id)
    return jsonable(meta)


@router.get("/{ds_id}/quality")
def quality(ds_id: str, x_session_id: str | None = Header(None)):
    meta, raw = load(sid(x_session_id), ds_id)
    return jsonable(canonical.quality_report(raw, meta.get("mapping", {})))


def _filters(date_from, date_to, product, category, region, country):
    sp = lambda v: [x for x in v.split("||") if x] if v else None
    return dict(date_from=date_from, date_to=date_to, product=sp(product), category=sp(category), region=sp(region), country=sp(country))


FILTER_Q = dict(date_from=Query(None), date_to=Query(None), product=Query(None), category=Query(None), region=Query(None), country=Query(None))


@router.get("/{ds_id}/filters")
def filters(ds_id: str, x_session_id: str | None = Header(None)):
    return jsonable(K.filter_options(clean(sid(x_session_id), ds_id)[3]))


@router.get("/{ds_id}/kpis")
def kpis(ds_id: str, date_from: str | None = None, date_to: str | None = None, product: str | None = None, category: str | None = None,
         region: str | None = None, country: str | None = None, x_session_id: str | None = Header(None)):
    df = clean(sid(x_session_id), ds_id, _filters(date_from, date_to, product, category, region, country))[2]
    return jsonable(dict(rows=len(df), kpis=K.compute_kpis(df)))


@router.get("/{ds_id}/charts")
def charts(ds_id: str, date_from: str | None = None, date_to: str | None = None, product: str | None = None, category: str | None = None,
           region: str | None = None, country: str | None = None, x_session_id: str | None = Header(None)):
    df = clean(sid(x_session_id), ds_id, _filters(date_from, date_to, product, category, region, country))[2]
    return jsonable(dict(rows=len(df), charts=K.compute_charts(df)))


@router.get("/{ds_id}/products")
def products(ds_id: str, x_session_id: str | None = Header(None)):
    res = K.product_performance(clean(sid(x_session_id), ds_id)[2], 50)
    return jsonable(dict(available=res is not None, products=res or [], reason=None if res else "Needs product and revenue columns."))


@router.get("/{ds_id}/orders")
def orders(ds_id: str, q: str = "", sort: str = "newest", limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
           x_session_id: str | None = Header(None)):
    return jsonable(K.dataset_orders(clean(sid(x_session_id), ds_id)[2], q=q, sort=sort, limit=limit, offset=offset))


@router.get("/{ds_id}/regions")
def regions(ds_id: str, x_session_id: str | None = Header(None)):
    return jsonable(K.dataset_regions(clean(sid(x_session_id), ds_id)[2]))


@router.get("/{ds_id}/insights")
def get_insights(ds_id: str, ai: bool = True, x_session_id: str | None = Header(None)):
    from ai import insights as insights_mod

    return jsonable(insights_mod.generate(clean(sid(x_session_id), ds_id)[2], use_ai=ai))


class AskBody(BaseModel):
    question: str


@router.post("/{ds_id}/ask")
def ask(ds_id: str, body: AskBody, x_session_id: str | None = Header(None)):
    q = body.question.strip()
    if not q:
        raise HTTPException(status_code=422, detail="Please type a question.")
    if len(q) > 2000:
        raise HTTPException(status_code=422, detail="Question is too long (maximum 2,000 characters).")
    from ai import analyst

    df = clean(sid(x_session_id), ds_id)[2]
    try:
        return jsonable(analyst.run(df, q))
    except Exception as exc:
        return jsonable(dict(source="error", answer=f"I couldn't answer that from this dataset ({type(exc).__name__}). Try rephrasing.", tables=[], chart=None, spec=None))


@router.get("/{ds_id}/forecast")
def forecast(ds_id: str, days: int = Query(14, ge=1, le=30), tune: bool = False, x_session_id: str | None = Header(None)):
    df = clean(sid(x_session_id), ds_id)[3]
    s, info = build_series(df)
    if s is None:
        return dict(available=False, reason=info["reason"])
    from ml.forecast import run_forecast

    res = run_forecast(s, info["freq"], days, do_tune=tune)
    res["series_notes"] = info.get("notes", [])
    return jsonable(res)


@router.get("/{ds_id}/anomalies")
def anomalies(ds_id: str, x_session_id: str | None = Header(None)):
    return jsonable(detect_anomalies(clean(sid(x_session_id), ds_id)[3]))


@router.get("/{ds_id}/segments")
def segments(ds_id: str, x_session_id: str | None = Header(None)):
    from ml.segment import segment_customers

    return jsonable(segment_customers(clean(sid(x_session_id), ds_id)[3]))


def _report(ds_id, session, ai):
    from reports import builder

    meta, raw, df, _ = clean(session, ds_id)
    return builder.collect(df, raw, meta, meta["mapping"], use_ai=ai)


@router.get("/{ds_id}/report.pdf")
def report_pdf(ds_id: str, ai: bool = True, x_session_id: str | None = Header(None)):
    from reports import pdf as pdf_report

    data = pdf_report.render(_report(ds_id, sid(x_session_id), ai))
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": 'attachment; filename="sales-report.pdf"'})


@router.get("/{ds_id}/report.xlsx")
def report_xlsx(ds_id: str, ai: bool = True, x_session_id: str | None = Header(None)):
    from reports import excel as excel_report

    data = excel_report.render(_report(ds_id, sid(x_session_id), ai))
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="sales-report.xlsx"'})
