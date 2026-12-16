"""Email + password accounts for the API.

Design (kept small and standard-library only, so there is nothing extra to install):
- Passwords are never stored. Only a salted scrypt hash is, in a local SQLite file.
- Login returns a signed token (HMAC-SHA256) that expires. Every protected request sends it
  as `Authorization: Bearer <token>`.
- Login attempts are rate-limited per IP+email, and a wrong email costs the same time as a
  wrong password, so the API does not reveal which emails exist.
- Switches (environment variables):
    AUTH_REQUIRED=true        every data endpoint needs a valid token (use this when deployed)
    ALLOW_REGISTRATION=true   anyone can create an account; set false once your account exists
    AUTH_SECRET=...           signing key; if unset one is generated once and saved next to the DB
    AUTH_TOKEN_HOURS=12       how long a login lasts
"""
from __future__ import annotations

import base64
import contextlib
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

DATA_DIR = Path(__file__).resolve().parent / "data"
DB_FILE = DATA_DIR / "auth.db"
SECRET_FILE = DATA_DIR / "auth_secret"

EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$")
MIN_PASSWORD, MAX_PASSWORD = 10, 128
SCRYPT = dict(n=2**14, r=8, p=1, dklen=32)
MAX_FAILS, FAIL_WINDOW = 5, 15 * 60

PUBLIC_PATHS = {"/", "/health", "/docs", "/redoc", "/openapi.json"}


# ------------------------------------------------------------------ settings (read at request time)
def auth_required() -> bool:
    return os.getenv("AUTH_REQUIRED", "false").strip().lower() in ("1", "true", "yes")


def registration_open() -> bool:
    return os.getenv("ALLOW_REGISTRATION", "true").strip().lower() in ("1", "true", "yes")


def token_hours() -> float:
    try:
        return float(os.getenv("AUTH_TOKEN_HOURS", "12"))
    except ValueError:
        return 12.0


def _secret() -> bytes:
    env = os.getenv("AUTH_SECRET")
    if env:
        return env.encode()
    if not SECRET_FILE.exists():
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        SECRET_FILE.write_text(secrets.token_hex(32))
    return SECRET_FILE.read_text().strip().encode()


# ------------------------------------------------------------------ passwords
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(password.encode(), salt=salt, **SCRYPT)
    return f"scrypt${SCRYPT['n']}${SCRYPT['r']}${SCRYPT['p']}${salt.hex()}${h.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, h = stored.split("$")
        got = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=len(h) // 2)
        return hmac.compare_digest(got, bytes.fromhex(h))
    except (ValueError, TypeError):
        return False


_DUMMY_HASH = hash_password("not-a-real-password")      # used so unknown emails take as long as known ones


def check_password_rules(password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise HTTPException(422, f"Password must be at least {MIN_PASSWORD} characters.")
    if len(password) > MAX_PASSWORD:
        raise HTTPException(422, f"Password must be at most {MAX_PASSWORD} characters.")
    if password.lower() in {"password123", "1234567890", "qwertyuiop"} or len(set(password)) < 4:
        raise HTTPException(422, "That password is too easy to guess. Use a longer, less predictable one.")


# ------------------------------------------------------------------ tokens
def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_token(user_id: int, email: str, now: float | None = None) -> str:
    now = time.time() if now is None else now
    body = _b64(json.dumps({"uid": user_id, "email": email, "exp": int(now + token_hours() * 3600)}, separators=(",", ":")).encode())
    sig = _b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def read_token(token: str, now: float | None = None) -> dict | None:
    try:
        body, sig = token.split(".")
        want = _b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, want):
            return None
        data = json.loads(_unb64(body))
        if data["exp"] < (time.time() if now is None else now):
            return None
        return data
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None


# ------------------------------------------------------------------ storage
_lock = threading.Lock()


def _db() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_FILE)
    con.execute("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw TEXT NOT NULL, created REAL NOT NULL)")
    return con


@contextlib.contextmanager
def _conn():
    con = _db()
    try:
        with con:
            yield con
    finally:
        con.close()


def normalise_email(email: str) -> str:
    e = email.strip().lower()
    if not EMAIL_RE.match(e):
        raise HTTPException(422, "Enter a valid email address.")
    return e


# ------------------------------------------------------------------ rate limit (in memory, per process)
_fails: dict[str, list[float]] = {}


def _blocked(key: str) -> bool:
    now = time.time()
    _fails[key] = [t for t in _fails.get(key, []) if now - t < FAIL_WINDOW]
    return len(_fails[key]) >= MAX_FAILS


def reset_rate_limits() -> None:
    _fails.clear()


# ------------------------------------------------------------------ API
class Credentials(BaseModel):
    email: str
    password: str


router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config")
def config():
    """Lets the website know whether it must show a login screen."""
    return {"required": auth_required(), "registration_open": registration_open()}


@router.post("/register", status_code=201)
def register(body: Credentials):
    if not registration_open():
        raise HTTPException(403, "Registration is closed.")
    email = normalise_email(body.email)
    check_password_rules(body.password)
    pw = hash_password(body.password)
    with _lock, _conn() as con:
        try:
            cur = con.execute("INSERT INTO users (email, pw, created) VALUES (?, ?, ?)", (email, pw, time.time()))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "An account with that email already exists.") from None
        uid = cur.lastrowid
    return {"token": make_token(uid, email), "email": email, "expires_in_hours": token_hours()}


@router.post("/login")
def login(body: Credentials, request: Request):
    email = body.email.strip().lower()
    key = f"{request.client.host if request.client else '?'}|{email}"
    if _blocked(key):
        raise HTTPException(429, "Too many failed attempts. Try again in 15 minutes.")
    with _lock, _conn() as con:
        row = con.execute("SELECT id, pw FROM users WHERE email = ?", (email,)).fetchone()
    ok = verify_password(body.password, row[1] if row else _DUMMY_HASH)
    if not row or not ok:
        _fails.setdefault(key, []).append(time.time())
        raise HTTPException(401, "Wrong email or password.")
    _fails.pop(key, None)
    return {"token": make_token(row[0], email), "email": email, "expires_in_hours": token_hours()}


def current_user(request: Request) -> dict:
    h = request.headers.get("authorization", "")
    data = read_token(h[7:]) if h.lower().startswith("bearer ") else None
    if not data:
        raise HTTPException(401, "Please sign in.", headers={"WWW-Authenticate": "Bearer"})
    return data


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return {"email": user["email"]}


def auth_guard(request: Request) -> None:
    """App-wide dependency: when AUTH_REQUIRED is on, everything except the public paths needs a token."""
    if not auth_required() or request.method == "OPTIONS":
        return
    p = request.url.path
    if p in PUBLIC_PATHS or p.startswith("/auth/"):
        return
    current_user(request)
