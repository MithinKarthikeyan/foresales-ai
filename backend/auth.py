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
    AUTH_DB_PATH=/storage/auth.db   where accounts are stored (default: backend/data/auth.db).
                              On a host, point it at a persistent volume so accounts survive redeploys.
    AUTH_SECRET=...           signing key. Set it on any host. If unset, one is generated once and
                              saved as "auth_secret" in the same folder as the database.
    AUTH_TOKEN_HOURS=12       how long a login lasts
    REQUIRE_APPROVAL=true     new sign-ups wait as "pending" until an admin approves them
    ADMIN_EMAIL / ADMIN_PASSWORD   the admin account, created (or promoted) when the API starts
Roles: "admin" can list users, approve / suspend / reactivate / delete them, create users and
reset passwords (/admin/...). Passwords can never be viewed, only replaced: only hashes are kept.
Every request re-checks the user in the database, so suspending or deleting someone, or
changing their password, ends their session straight away.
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
MAX_FAILS, MAX_REGISTERS, FAIL_WINDOW = 5, 15, 15 * 60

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


def db_path() -> Path:
    """AUTH_DB_PATH when set (read on every call, so a host can point it at a volume), else data/auth.db."""
    env = os.getenv("AUTH_DB_PATH", "").strip()
    return Path(env) if env else DB_FILE


def secret_path() -> Path:
    """The generated key lives next to the database, so it is kept on the same volume."""
    return db_path().parent / "auth_secret" if os.getenv("AUTH_DB_PATH", "").strip() else SECRET_FILE


def _secret() -> bytes:
    env = os.getenv("AUTH_SECRET")
    if env:
        return env.encode()
    f = secret_path()
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(secrets.token_hex(32))
    return f.read_text().strip().encode()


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


def make_token(user_id: int, email: str, now: float | None = None, tv: int = 0) -> str:
    now = time.time() if now is None else now
    body = _b64(json.dumps({"uid": user_id, "email": email, "tv": tv, "exp": int(now + token_hours() * 3600)}, separators=(",", ":")).encode())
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


def require_approval() -> bool:
    return os.getenv("REQUIRE_APPROVAL", "true").strip().lower() in ("1", "true", "yes")


def _db() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    con.execute("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw TEXT NOT NULL, created REAL NOT NULL)")
    cols = {r[1] for r in con.execute("PRAGMA table_info(users)")}
    for name, ddl in (("role", "TEXT NOT NULL DEFAULT 'user'"), ("status", "TEXT NOT NULL DEFAULT 'active'"),
                      ("tv", "INTEGER NOT NULL DEFAULT 0"), ("last_login", "REAL")):
        if name not in cols:
            con.execute(f"ALTER TABLE users ADD COLUMN {name} {ddl}")        # existing accounts stay active users
    con.execute("CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, ts REAL NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT)")
    _ensure_admin(con)
    con.commit()
    return con


def _ensure_admin(con: sqlite3.Connection) -> None:
    """Create or promote the admin named in ADMIN_EMAIL. The password is only used when the account is new."""
    email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    if not email or not EMAIL_RE.match(email):
        return
    row = con.execute("SELECT id, role, status FROM users WHERE email = ?", (email,)).fetchone()
    if row:
        if row[1] != "admin" or row[2] != "active":
            con.execute("UPDATE users SET role='admin', status='active' WHERE id=?", (row[0],))
        return
    pw = os.getenv("ADMIN_PASSWORD", "")
    if MIN_PASSWORD <= len(pw) <= MAX_PASSWORD:
        con.execute("INSERT INTO users (email, pw, created, role, status) VALUES (?, ?, ?, 'admin', 'active')", (email, hash_password(pw), time.time()))


def log_event(con: sqlite3.Connection, actor: str, action: str, target: str | None = None) -> None:
    con.execute("INSERT INTO audit (ts, actor, action, target) VALUES (?, ?, ?, ?)", (time.time(), actor, action, target))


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
_reg_hits: dict[str, list[float]] = {}


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "").strip()
    if xff:
        return xff.split(",")[0].strip() or "?"
    return request.client.host if request.client else "?"


def _blocked(key: str) -> bool:
    now = time.time()
    _fails[key] = [t for t in _fails.get(key, []) if now - t < FAIL_WINDOW]
    return len(_fails[key]) >= MAX_FAILS


def _reg_blocked(ip: str) -> bool:
    now = time.time()
    _reg_hits[ip] = [t for t in _reg_hits.get(ip, []) if now - t < FAIL_WINDOW]
    return len(_reg_hits[ip]) >= MAX_REGISTERS


def reset_rate_limits() -> None:
    _fails.clear()
    _reg_hits.clear()


# ------------------------------------------------------------------ API
class Credentials(BaseModel):
    email: str
    password: str


class NewPassword(BaseModel):
    password: str


class PasswordChange(BaseModel):
    current_password: str
    new_password: str


class NewUser(BaseModel):
    email: str
    password: str
    role: str = "user"


class StatusChange(BaseModel):
    status: str | None = None
    role: str | None = None


STATUSES = ("pending", "active", "suspended")
ROLES = ("user", "admin")

router = APIRouter(prefix="/auth", tags=["auth"])
admin_router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/config")
def config():
    """Lets the website know whether it must show a login screen."""
    return {"required": auth_required(), "registration_open": registration_open(), "approval_required": require_approval()}


@router.post("/register", status_code=201)
def register(body: Credentials, request: Request):
    if not registration_open():
        raise HTTPException(403, "Registration is closed.")
    ip = _client_ip(request)
    if _reg_blocked(ip):
        raise HTTPException(429, "Too many account creations from this address. Try again later.")
    email = normalise_email(body.email)
    check_password_rules(body.password)
    pw = hash_password(body.password)
    status = "pending" if require_approval() else "active"
    with _lock, _conn() as con:
        try:
            cur = con.execute("INSERT INTO users (email, pw, created, status) VALUES (?, ?, ?, ?)", (email, pw, time.time(), status))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "An account with that email already exists.") from None
        uid = cur.lastrowid
        log_event(con, email, "registered", email)
    _reg_hits.setdefault(ip, []).append(time.time())
    if status == "pending":
        return {"status": "pending", "email": email, "message": "Account created. An admin must approve it before you can sign in."}
    return {"status": "active", "token": make_token(uid, email), "email": email, "role": "user", "expires_in_hours": token_hours()}


@router.post("/login")
def login(body: Credentials, request: Request):
    email = body.email.strip().lower()
    key = f"{_client_ip(request)}|{email}"
    if _blocked(key):
        raise HTTPException(429, "Too many failed attempts. Try again in 15 minutes.")
    with _lock, _conn() as con:
        row = con.execute("SELECT id, pw, role, status, tv FROM users WHERE email = ?", (email,)).fetchone()
        ok = verify_password(body.password, row[1] if row else _DUMMY_HASH)
        if not row or not ok:
            _fails.setdefault(key, []).append(time.time())
            raise HTTPException(401, "Wrong email or password.")
        # status is only revealed after the right password, so emails cannot be probed
        if row[3] == "pending":
            raise HTTPException(403, "Your account is waiting for admin approval.")
        if row[3] == "suspended":
            raise HTTPException(403, "Your account has been suspended. Contact the admin.")
        con.execute("UPDATE users SET last_login=? WHERE id=?", (time.time(), row[0]))
    _fails.pop(key, None)
    return {"token": make_token(row[0], email, tv=row[4]), "email": email, "role": row[2], "expires_in_hours": token_hours()}


def current_user(request: Request) -> dict:
    """The signed-in user, re-checked against the database on every request."""
    h = request.headers.get("authorization", "")
    data = read_token(h[7:]) if h.lower().startswith("bearer ") else None
    if not data:
        raise HTTPException(401, "Please sign in.", headers={"WWW-Authenticate": "Bearer"})
    with _conn() as con:
        row = con.execute("SELECT email, role, status, tv FROM users WHERE id = ?", (data["uid"],)).fetchone()
    if not row or row[3] != data.get("tv", 0) or row[2] != "active":
        raise HTTPException(401, "Your session has ended. Please sign in again.", headers={"WWW-Authenticate": "Bearer"})
    return {"uid": data["uid"], "email": row[0], "role": row[1]}


def require_admin(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(403, "Admins only.")
    return user


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return {"email": user["email"], "role": user["role"]}


@router.post("/change-password")
def change_password(body: PasswordChange, user: dict = Depends(current_user)):
    check_password_rules(body.new_password)
    with _lock, _conn() as con:
        row = con.execute("SELECT pw FROM users WHERE id = ?", (user["uid"],)).fetchone()
        if not row or not verify_password(body.current_password, row[0]):
            raise HTTPException(401, "Current password is wrong.")
        con.execute("UPDATE users SET pw=?, tv=tv+1 WHERE id=?", (hash_password(body.new_password), user["uid"]))
        log_event(con, user["email"], "changed own password", user["email"])
        tv = con.execute("SELECT tv FROM users WHERE id=?", (user["uid"],)).fetchone()[0]
    return {"token": make_token(user["uid"], user["email"], tv=tv), "email": user["email"], "role": user["role"]}


# ------------------------------------------------------------------ admin
def _user_row(r) -> dict:
    return {"id": r[0], "email": r[1], "role": r[2], "status": r[3], "created": r[4], "last_login": r[5]}


def _admins_left(con, excluding: int) -> int:
    return con.execute("SELECT COUNT(*) FROM users WHERE role='admin' AND status='active' AND id != ?", (excluding,)).fetchone()[0]


@admin_router.get("/users")
def list_users(admin: dict = Depends(require_admin)):
    with _conn() as con:
        rows = con.execute("SELECT id, email, role, status, created, last_login FROM users ORDER BY created DESC").fetchall()
    users = [_user_row(r) for r in rows]
    return {"users": users, "counts": {s: sum(u["status"] == s for u in users) for s in STATUSES}}


@admin_router.post("/users", status_code=201)
def create_user(body: NewUser, admin: dict = Depends(require_admin)):
    email = normalise_email(body.email)
    check_password_rules(body.password)
    if body.role not in ROLES:
        raise HTTPException(422, "Role must be user or admin.")
    with _lock, _conn() as con:
        try:
            cur = con.execute("INSERT INTO users (email, pw, created, role, status) VALUES (?, ?, ?, ?, 'active')", (email, hash_password(body.password), time.time(), body.role))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "An account with that email already exists.") from None
        log_event(con, admin["email"], f"created {body.role}", email)
        r = con.execute("SELECT id, email, role, status, created, last_login FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
    return _user_row(r)


@admin_router.patch("/users/{user_id}")
def update_user(user_id: int, body: StatusChange, admin: dict = Depends(require_admin)):
    if body.status is None and body.role is None:
        raise HTTPException(422, "Nothing to change.")
    if body.status is not None and body.status not in STATUSES:
        raise HTTPException(422, f"Status must be one of: {', '.join(STATUSES)}.")
    if body.role is not None and body.role not in ROLES:
        raise HTTPException(422, "Role must be user or admin.")
    with _lock, _conn() as con:
        row = con.execute("SELECT email, role, status FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "No such user.")
        new_status, new_role = body.status or row[2], body.role or row[1]
        loses_admin = row[1] == "admin" and row[2] == "active" and (new_role != "admin" or new_status != "active")
        if loses_admin and _admins_left(con, user_id) == 0:
            raise HTTPException(409, "You cannot remove the last active admin.")
        if user_id == admin["uid"] and loses_admin:
            raise HTTPException(409, "You cannot suspend or demote your own admin account.")
        # bumping tv ends any session the user has right now
        con.execute("UPDATE users SET status=?, role=?, tv=tv+1 WHERE id=?", (new_status, new_role, user_id))
        log_event(con, admin["email"], f"set status={new_status} role={new_role}", row[0])
        r = con.execute("SELECT id, email, role, status, created, last_login FROM users WHERE id=?", (user_id,)).fetchone()
    return _user_row(r)


@admin_router.post("/users/{user_id}/password")
def reset_password(user_id: int, body: NewPassword, admin: dict = Depends(require_admin)):
    check_password_rules(body.password)
    with _lock, _conn() as con:
        row = con.execute("SELECT email FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "No such user.")
        con.execute("UPDATE users SET pw=?, tv=tv+1 WHERE id=?", (hash_password(body.password), user_id))
        log_event(con, admin["email"], "reset password", row[0])
    reset_rate_limits()
    return {"ok": True, "email": row[0]}


@admin_router.delete("/users/{user_id}")
def delete_user(user_id: int, admin: dict = Depends(require_admin)):
    with _lock, _conn() as con:
        row = con.execute("SELECT email, role, status FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "No such user.")
        if user_id == admin["uid"]:
            raise HTTPException(409, "You cannot delete your own account.")
        if row[1] == "admin" and row[2] == "active" and _admins_left(con, user_id) == 0:
            raise HTTPException(409, "You cannot delete the last active admin.")
        con.execute("DELETE FROM users WHERE id=?", (user_id,))
        log_event(con, admin["email"], "deleted user", row[0])
    return {"ok": True, "email": row[0]}


@admin_router.get("/log")
def audit_log(limit: int = 100, admin: dict = Depends(require_admin)):
    with _conn() as con:
        rows = con.execute("SELECT ts, actor, action, target FROM audit ORDER BY id DESC LIMIT ?", (max(1, min(limit, 500)),)).fetchall()
    return {"events": [{"ts": r[0], "actor": r[1], "action": r[2], "target": r[3]} for r in rows]}


def auth_guard(request: Request) -> None:
    """App-wide dependency: when AUTH_REQUIRED is on, everything except the public paths needs a token.
    Admin routes always need an admin, whatever AUTH_REQUIRED says."""
    if request.method == "OPTIONS":
        return
    p = request.url.path
    if p.startswith("/admin/"):
        return          # protected by require_admin on each route
    if not auth_required() or p in PUBLIC_PATHS or p.startswith("/auth/"):
        return
    current_user(request)
