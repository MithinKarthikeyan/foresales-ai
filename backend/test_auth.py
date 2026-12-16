import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import auth
import main

client = TestClient(main.app)
GOOD = {"email": "Person@Example.com", "password": "correct-horse-battery"}


class AuthTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        self.patches = [patch.object(auth, "DB_FILE", d / "auth.db"), patch.object(auth, "SECRET_FILE", d / "secret"), patch.object(auth, "DATA_DIR", d),
                        patch.dict("os.environ", {"AUTH_REQUIRED": "false", "ALLOW_REGISTRATION": "true", "REQUIRE_APPROVAL": "false", "ADMIN_EMAIL": "", "AUTH_DB_PATH": ""}, clear=False)]
        for p in self.patches:
            p.start()
        auth.reset_rate_limits()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def test_register_login_me(self):
        r = client.post("/auth/register", json=GOOD)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["email"], "person@example.com")          # lower-cased
        token = client.post("/auth/login", json={"email": "PERSON@example.com", "password": GOOD["password"]}).json()["token"]
        me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(me.json(), {"email": "person@example.com", "role": "user"})

    def test_password_is_stored_hashed(self):
        client.post("/auth/register", json=GOOD)
        import sqlite3
        con = sqlite3.connect(auth.DB_FILE)
        pw = con.execute("select pw from users").fetchone()[0]
        con.close()
        self.assertTrue(pw.startswith("scrypt$"))
        self.assertNotIn(GOOD["password"], pw)

    def test_bad_inputs(self):
        self.assertEqual(client.post("/auth/register", json={"email": "nope", "password": GOOD["password"]}).status_code, 422)
        self.assertEqual(client.post("/auth/register", json={"email": "a@b.co", "password": "short"}).status_code, 422)
        self.assertEqual(client.post("/auth/register", json={"email": "a@b.co", "password": "aaaaaaaaaaaa"}).status_code, 422)
        client.post("/auth/register", json=GOOD)
        self.assertEqual(client.post("/auth/register", json=GOOD).status_code, 409)

    def test_wrong_password_and_unknown_email_look_the_same(self):
        client.post("/auth/register", json=GOOD)
        a = client.post("/auth/login", json={"email": GOOD["email"], "password": "wrong-password-1"})
        b = client.post("/auth/login", json={"email": "ghost@example.com", "password": "wrong-password-1"})
        self.assertEqual((a.status_code, b.status_code), (401, 401))
        self.assertEqual(a.json(), b.json())

    def test_login_is_rate_limited(self):
        client.post("/auth/register", json=GOOD)
        for _ in range(auth.MAX_FAILS):
            self.assertEqual(client.post("/auth/login", json={"email": GOOD["email"], "password": "wrong-password-1"}).status_code, 401)
        self.assertEqual(client.post("/auth/login", json=GOOD).status_code, 429)       # even the right password is refused while locked

    def test_registration_can_be_closed(self):
        with patch.dict("os.environ", {"ALLOW_REGISTRATION": "false"}):
            self.assertEqual(client.post("/auth/register", json=GOOD).status_code, 403)
            self.assertFalse(client.get("/auth/config").json()["registration_open"])

    def test_token_tampering_and_expiry(self):
        t = auth.make_token(1, "a@b.co")
        self.assertEqual(auth.read_token(t)["email"], "a@b.co")
        body, sig = t.split(".")
        self.assertIsNone(auth.read_token(body + "." + sig[:-2] + "xx"))
        self.assertIsNone(auth.read_token("garbage"))
        self.assertIsNone(auth.read_token(t, now=time.time() + 13 * 3600))
        other = auth.make_token(2, "evil@b.co").split(".")[0]
        self.assertIsNone(auth.read_token(other + "." + sig))                # signature does not transfer to another body

    def test_open_by_default_but_locked_when_required(self):
        self.assertEqual(client.get("/sales/summary").status_code, 200)
        with patch.dict("os.environ", {"AUTH_REQUIRED": "true"}):
            self.assertEqual(client.get("/sales/summary").status_code, 401)
            self.assertEqual(client.get("/health").status_code, 200)              # public
            self.assertTrue(client.get("/auth/config").json()["required"])
            client.post("/auth/register", json=GOOD)
            token = client.post("/auth/login", json=GOOD).json()["token"]
            ok = client.get("/sales/summary", headers={"Authorization": f"Bearer {token}"})
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(client.get("/sales/summary", headers={"Authorization": "Bearer nope"}).status_code, 401)
            self.assertEqual(client.get("/forecast?days=2").status_code, 401)
            self.assertEqual(client.options("/sales/summary", headers={"Origin": "http://localhost:8080", "Access-Control-Request-Method": "GET"}).status_code, 200)


if __name__ == "__main__":
    unittest.main()
