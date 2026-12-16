"""Session-isolated dataset storage.

Layout:  .uploads/<session_id>/<dataset_id>/{raw.parquet, meta.json}
raw.parquet holds the uploaded data exactly as text (never modified). Every
derived view (cleaned data, canonical columns) is computed from it on demand.
A dataset can only be reached with the session id that created it.
"""
import json
import os
import re
import shutil
import time
import uuid
from pathlib import Path

import pandas as pd

BASE = Path(__file__).resolve().parent.parent / ".uploads"
TTL_SECONDS = int(os.getenv("DATASET_TTL_HOURS", "24")) * 3600
_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


class NotFound(Exception):
    pass


def valid_session(session_id: str | None) -> str:
    if not session_id or not _ID.match(session_id):
        raise ValueError("A valid session id is required (header X-Session-Id).")
    return session_id


def _dir(session_id: str, dataset_id: str | None = None) -> Path:
    valid_session(session_id)
    path = BASE / session_id
    if dataset_id is not None:
        if not _ID.match(dataset_id):
            raise NotFound("Dataset not found.")
        path = path / dataset_id
    return path


def cleanup_expired() -> int:
    """Delete session data older than the TTL. Returns datasets removed."""
    if not BASE.exists():
        return 0
    removed = 0
    cutoff = time.time() - TTL_SECONDS
    for session in BASE.iterdir():
        for ds in (session.iterdir() if session.is_dir() else []):
            meta = ds / "meta.json"
            if meta.exists() and meta.stat().st_mtime < cutoff:
                shutil.rmtree(ds, ignore_errors=True)
                removed += 1
        if session.is_dir() and not any(session.iterdir()):
            shutil.rmtree(session, ignore_errors=True)
    return removed


def create(session_id: str, raw: pd.DataFrame, meta: dict) -> dict:
    cleanup_expired()
    dataset_id = uuid.uuid4().hex[:16]
    folder = _dir(session_id, dataset_id)
    folder.mkdir(parents=True, exist_ok=True)
    raw.to_parquet(folder / "raw.parquet", index=False)
    meta = {**meta, "id": dataset_id, "created_at": time.time()}
    save_meta(session_id, dataset_id, meta)
    return meta


def save_meta(session_id: str, dataset_id: str, meta: dict) -> None:
    (_dir(session_id, dataset_id) / "meta.json").write_text(json.dumps(meta), encoding="utf-8")


def get_meta(session_id: str, dataset_id: str) -> dict:
    path = _dir(session_id, dataset_id) / "meta.json"
    if not path.exists():
        raise NotFound("Dataset not found.")
    return json.loads(path.read_text(encoding="utf-8"))


def load_raw(session_id: str, dataset_id: str) -> pd.DataFrame:
    get_meta(session_id, dataset_id)
    return pd.read_parquet(_dir(session_id, dataset_id) / "raw.parquet")


def list_datasets(session_id: str) -> list[dict]:
    folder = _dir(session_id)
    if not folder.exists():
        return []
    out = []
    for ds in folder.iterdir():
        if (ds / "meta.json").exists():
            out.append(json.loads((ds / "meta.json").read_text(encoding="utf-8")))
    return sorted(out, key=lambda m: m.get("created_at", 0), reverse=True)


def delete(session_id: str, dataset_id: str) -> None:
    get_meta(session_id, dataset_id)
    shutil.rmtree(_dir(session_id, dataset_id), ignore_errors=True)
