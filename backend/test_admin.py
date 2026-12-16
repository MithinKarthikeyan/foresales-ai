import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import auth
import main

client = TestClient(main.app)
ADMIN = {"email": "boss@example.com", "password": "admin-password-12"}
USER = {"email": "worker@example.com", "password": "worker-password-12"}


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


class AdminTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        env = {"AUTH_REQUIRED": "true", "ALLOW_REGISTRATION": "true", "REQUIRE_APPROVAL": "true", "ADMIN_EMAIL": ADMIN["email"], "ADMIN_PASSWORD": ADMIN["password"], "AUTH_DB_PATH": ""}
        self.patches = [patch.object(auth, "DB_FILE", d / "auth.db"), patch.object(auth, "SECRET_FILE", d / "secret"), patch.object(auth, "DATA_DIR", d), patch.dict("os.environ", env)]
        for p in self.patches:
            p.start()
        auth.reset_rate_limits()
        self.admin = client.post("/auth/login", json=ADMIN).json()["token"]

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def register_user(self):
        r = client.post("/auth/register", json=USER)
        self.assertEqual(r.status_code, 201)
        return r.json()

    def uid(self, email=USER["email"]):
        users = client.get("/admin/users", headers=bearer(self.admin)).json()["users"]
        return next(u["id"] for u in users if u["email"] == email)

    def test_admin_is_created_from_env_and_has_role(self):
        me = client.get("/auth/me", headers=bearer(self.admin)).json()
        self.assertEqual(me, {"email": ADMIN["email"], "role": "admin"})

    def test_new_signup_is_pending_until_approved(self):
        r = self.register_user()
        self.assertEqual(r["status"], "pending")
        self.assertNotIn("token", r)
        login = client.post("/auth/login", json=USER)
        self.assertEqual(login.status_code, 403)
        self.assertIn("approval", login.json()["detail"])
        client.patch(f"/admin/users/{self.uid()}", json={"status": "active"}, headers=bearer(self.admin))
        ok = client.post("/auth/login", json=USER)
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["role"], "user")

    def test_pending_status_is_not_revealed_without_the_password(self):
        self.register_user()
        r = client.post("/auth/login", json={"email": USER["email"], "password": "wrong-password-99"})
        self.assertEqual(r.status_code, 401)

    def test_regular_users_cannot_reach_admin_routes(self):
        self.register_user()
        client.patch(f"/admin/users/{self.uid()}", json={"status": "active"}, headers=bearer(self.admin))
        t = client.post("/auth/login", json=USER).json()["token"]
        for method, url in (("get", "/admin/users"), ("get", "/admin/log")):
            self.assertEqual(getattr(client, method)(url, headers=bearer(t)).status_code, 403)
        self.assertEqual(client.get("/admin/users").status_code, 401)

    def test_suspend_ends_the_session_immediately_and_reactivate_restores_access(self):
        self.register_user()
        uid = self.uid()
        client.patch(f"/admin/users/{uid}", json={"status": "active"}, headers=bearer(self.admin))
        t = client.post("/auth/login", json=USER).json()["token"]
        self.assertEqual(client.get("/sales/summary", headers=bearer(t)).status_code, 200)
        client.patch(f"/admin/users/{uid}", json={"status": "suspended"}, headers=bearer(self.admin))
        self.assertEqual(client.get("/sales/summary", headers=bearer(t)).status_code, 401)       # old token is dead
        self.assertEqual(client.post("/auth/login", json=USER).status_code, 403)
        client.patch(f"/admin/users/{uid}", json={"status": "active"}, headers=bearer(self.admin))
        t2 = client.post("/auth/login", json=USER).json()["token"]
        self.assertEqual(client.get("/sales/summary", headers=bearer(t2)).status_code, 200)

    def test_delete_terminates_the_user(self):
        self.register_user()
        uid = self.uid()
        client.patch(f"/admin/users/{uid}", json={"status": "active"}, headers=bearer(self.admin))
        t = client.post("/auth/login", json=USER).json()["token"]
        self.assertEqual(client.delete(f"/admin/users/{uid}", headers=bearer(self.admin)).status_code, 200)
        self.assertEqual(client.get("/sales/summary", headers=bearer(t)).status_code, 401)
        self.assertEqual(client.post("/auth/login", json=USER).status_code, 401)
        self.assertEqual(client.delete(f"/admin/users/{uid}", headers=bearer(self.admin)).status_code, 404)

    def test_admin_password_reset_replaces_the_password_and_ends_sessions(self):
        self.register_user()
        uid = self.uid()
        client.patch(f"/admin/users/{uid}", json={"status": "active"}, headers=bearer(self.admin))
        t = client.post("/auth/login", json=USER).json()["token"]
        r = client.post(f"/admin/users/{uid}/password", json={"password": "brand-new-pass-1"}, headers=bearer(self.admin))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(client.get("/sales/summary", headers=bearer(t)).status_code, 401)
        self.assertEqual(client.post("/auth/login", json=USER).status_code, 401)
        self.assertEqual(client.post("/auth/login", json={"email": USER["email"], "password": "brand-new-pass-1"}).status_code, 200)
        self.assertEqual(client.post(f"/admin/users/{uid}/password", json={"password": "short"}, headers=bearer(self.admin)).status_code, 422)

    def test_admin_can_create_a_user_who_can_log_in_at_once(self):
        r = client.post("/admin/users", json=USER, headers=bearer(self.admin))
        self.assertEqual((r.status_code, r.json()["status"]), (201, "active"))
        self.assertEqual(client.post("/auth/login", json=USER).status_code, 200)
        self.assertEqual(client.post("/admin/users", json=USER, headers=bearer(self.admin)).status_code, 409)

    def test_passwords_are_never_returned(self):
        self.register_user()
        body = client.get("/admin/users", headers=bearer(self.admin)).text
        self.assertNotIn("scrypt", body)
        self.assertNotIn(USER["password"], body)
        self.assertNotIn("pw", client.get("/admin/users", headers=bearer(self.admin)).json()["users"][0])

    def test_last_admin_and_self_are_protected(self):
        aid = self.uid(ADMIN["email"])
        for call in (lambda: client.delete(f"/admin/users/{aid}", headers=bearer(self.admin)),
                     lambda: client.patch(f"/admin/users/{aid}", json={"status": "suspended"}, headers=bearer(self.admin)),
                     lambda: client.patch(f"/admin/users/{aid}", json={"role": "user"}, headers=bearer(self.admin))):
            self.assertEqual(call().status_code, 409)

    def test_second_admin_can_be_made_and_audit_log_records_actions(self):
        self.register_user()
        uid = self.uid()
        client.patch(f"/admin/users/{uid}", json={"status": "active", "role": "admin"}, headers=bearer(self.admin))
        t = client.post("/auth/login", json=USER).json()["token"]
        self.assertEqual(client.get("/admin/users", headers=bearer(t)).status_code, 200)
        log = client.get("/admin/log", headers=bearer(self.admin)).json()["events"]
        self.assertTrue(any(e["action"].startswith("set status=active role=admin") for e in log))

    def test_users_can_change_their_own_password(self):
        client.post("/admin/users", json=USER, headers=bearer(self.admin))
        t = client.post("/auth/login", json=USER).json()["token"]
        bad = client.post("/auth/change-password", json={"current_password": "nope-nope-nope", "new_password": "another-pass-123"}, headers=bearer(t))
        self.assertEqual(bad.status_code, 401)
        ok = client.post("/auth/change-password", json={"current_password": USER["password"], "new_password": "another-pass-123"}, headers=bearer(t))
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(client.get("/sales/summary", headers=bearer(t)).status_code, 401)        # old token ended
        self.assertEqual(client.get("/sales/summary", headers=bearer(ok.json()["token"])).status_code, 200)

    def test_old_database_without_new_columns_is_upgraded(self):
        import sqlite3
        auth.DB_FILE.unlink(missing_ok=True)
        con = sqlite3.connect(auth.DB_FILE)
        con.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw TEXT NOT NULL, created REAL NOT NULL)")
        con.execute("INSERT INTO users (email, pw, created) VALUES (?, ?, 0)", (USER["email"], auth.hash_password(USER["password"])))
        con.commit(); con.close()
        r = client.post("/auth/login", json=USER)                      # existing accounts stay usable
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["role"], "user")


class StoragePathTests(unittest.TestCase):
    def test_auth_db_path_is_used_and_its_folder_created(self):
        with tempfile.TemporaryDirectory() as t:
            target = Path(t) / "volume" / "nested" / "accounts.db"      # folder does not exist yet
            default = Path(t) / "default.db"
            env = {"AUTH_DB_PATH": str(target), "AUTH_SECRET": "", "AUTH_REQUIRED": "false", "REQUIRE_APPROVAL": "false",
                   "ALLOW_REGISTRATION": "true", "ADMIN_EMAIL": ""}
            with patch.object(auth, "DB_FILE", default), patch.dict("os.environ", env):
                os.environ.pop("AUTH_SECRET", None)
                auth.reset_rate_limits()
                self.assertEqual(auth.db_path(), target)
                r = client.post("/auth/register", json=USER)
                self.assertEqual(r.status_code, 201)
                self.assertTrue(target.exists())
                self.assertFalse(default.exists())                        # the default file was not touched
                self.assertTrue((target.parent / "auth_secret").exists())  # generated key sits on the same volume
                self.assertEqual(client.post("/auth/login", json=USER).status_code, 200)
            # without the variable the default path is back
            with patch.object(auth, "DB_FILE", default), patch.dict("os.environ", {"AUTH_DB_PATH": ""}):
                self.assertEqual(auth.db_path(), default)

    def test_auth_secret_env_wins_over_any_file(self):
        with patch.dict("os.environ", {"AUTH_SECRET": "x" * 64}):
            t = auth.make_token(1, "a@b.co")
        with patch.dict("os.environ", {"AUTH_SECRET": "y" * 64}):
            self.assertIsNone(auth.read_token(t))                        # a different key rejects the old token


if __name__ == "__main__":
    unittest.main()
