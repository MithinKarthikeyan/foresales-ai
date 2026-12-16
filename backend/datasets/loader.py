"""Read uploaded CSV / Excel files safely into an all-text DataFrame."""
import csv
import io
import os
from pathlib import Path

import pandas as pd

ALLOWED = {".csv", ".xlsx", ".xls"}
MAX_BYTES = int(float(os.getenv("MAX_UPLOAD_MB", "50")) * 1024 * 1024)
MAX_COLUMNS = 500


class UploadError(ValueError):
    """A problem with the uploaded file that the user can fix."""


def check_name(filename: str | None) -> str:
    if not filename:
        raise UploadError("No file name was provided.")
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED:
        raise UploadError(
            f"Unsupported file type '{ext or 'none'}'. Please upload a .csv, .xlsx or .xls file."
        )
    return ext


def _sniff(data: bytes) -> str:
    sample = data[:20000].decode("utf-8", errors="ignore")
    try:
        return csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
    except csv.Error:
        return ","


def _read_csv(data: bytes) -> pd.DataFrame:
    last = None
    sep = _sniff(data)
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return pd.read_csv(io.BytesIO(data), dtype=str, encoding=enc, sep=sep)
        except UnicodeDecodeError as exc:
            last = exc
        except (pd.errors.ParserError, pd.errors.EmptyDataError) as exc:
            raise UploadError(f"The CSV file could not be parsed: {exc}") from exc
    raise UploadError(f"Could not decode the CSV file (tried common encodings): {last}")


def _read_excel(data: bytes, ext: str) -> pd.DataFrame:
    engine = "openpyxl" if ext == ".xlsx" else "xlrd"
    try:
        return pd.read_excel(io.BytesIO(data), dtype=str, engine=engine)
    except Exception as exc:  # corrupt / password protected / wrong extension
        raise UploadError(f"The Excel file could not be read ({type(exc).__name__}). Is it a valid {ext} file?") from exc


def read_upload(filename: str | None, data: bytes, enforce_limit: bool = True) -> pd.DataFrame:
    ext = check_name(filename)
    if not data:
        raise UploadError("The file is empty.")
    if enforce_limit and len(data) > MAX_BYTES:
        raise UploadError(f"The file is {len(data) / 1e6:.1f} MB; the limit is {MAX_BYTES / 1e6:.0f} MB.")

    df = _read_csv(data) if ext == ".csv" else _read_excel(data, ext)

    df.columns = [str(c).strip() for c in df.columns]
    df = df.dropna(how="all").dropna(axis=1, how="all").reset_index(drop=True)
    # Make duplicate column names unique so nothing is silently lost.
    seen: dict[str, int] = {}
    cols = []
    for c in df.columns:
        n = seen.get(c, 0)
        seen[c] = n + 1
        cols.append(c if n == 0 else f"{c}.{n}")
    df.columns = cols

    if df.shape[1] < 2:
        raise UploadError("The file needs at least two columns.")
    if df.shape[1] > MAX_COLUMNS:
        raise UploadError(f"The file has {df.shape[1]} columns; the limit is {MAX_COLUMNS}.")
    if df.empty:
        raise UploadError("The file has headers but no data rows.")
    return df
