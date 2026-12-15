from datetime import datetime, timedelta, timezone

import jwt
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from tests.conftest import PASSWORD

COOKIE = get_settings().refresh_cookie_name


def _login(client, email="buyer@acme.io", password=PASSWORD):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def test_login_sets_httponly_strict_refresh_cookie_and_short_access_token(client, seed):
    r = _login(client)
    assert r.status_code == 200
    header = r.headers["set-cookie"].lower()
    assert f"{COOKIE}=" in header and "httponly" in header and "samesite=strict" in header
    assert "path=/api/v1/auth" in header
    body = r.json()
    assert body["expires_in"] == 15 * 60
    claims = jwt.decode(body["access_token"], options={"verify_signature": False})
    assert claims["exp"] - claims["iat"] == 15 * 60


def test_refresh_rotates_token_and_returns_new_access_token(client, seed):
    _login(client)
    first = client.cookies.get(COOKIE)
    r = client.post("/api/v1/auth/refresh")
    assert r.status_code == 200 and r.json()["user"]["email"] == "buyer@acme.io"
    assert client.cookies.get(COOKIE) != first
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"})
    assert me.status_code == 200


def test_reusing_a_rotated_refresh_token_revokes_the_whole_session(seed):
    a = TestClient(app)
    _login(a)
    stolen = a.cookies.get(COOKIE)
    assert a.post("/api/v1/auth/refresh").status_code == 200  # legit user rotates

    attacker = TestClient(app, cookies={COOKIE: stolen})
    r = attacker.post("/api/v1/auth/refresh")
    assert r.status_code == 401 and "already used" in r.json()["error"]["message"]
    # the legitimate user's newer token is now revoked too
    assert a.post("/api/v1/auth/refresh").status_code == 401


def test_logout_revokes_session(client, seed):
    _login(client)
    token = client.cookies.get(COOKIE)
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert TestClient(app, cookies={COOKIE: token}).post("/api/v1/auth/refresh").status_code == 401


def test_refresh_without_cookie_and_with_garbage(client, seed):
    assert client.post("/api/v1/auth/refresh").status_code == 401
    assert TestClient(app, cookies={COOKIE: "nope"}).post("/api/v1/auth/refresh").status_code == 401


def test_deactivated_user_cannot_refresh(client, auth, seed):
    buyer = TestClient(app)
    _login(buyer)
    client.patch(f"/api/v1/users/{seed['users']['acme'].id}", json={"is_active": False}, headers=auth["admin"])
    assert buyer.post("/api/v1/auth/refresh").status_code == 401


def test_expired_access_token_then_refresh_recovers(client, seed):
    _login(client)
    s = get_settings()
    old = jwt.encode({"sub": str(seed["users"]["acme"].id), "exp": datetime.now(timezone.utc) - timedelta(seconds=1)},
                     s.jwt_secret, algorithm=s.jwt_algorithm)
    assert client.get("/api/v1/cart", headers={"Authorization": f"Bearer {old}"}).status_code == 401
    fresh = client.post("/api/v1/auth/refresh").json()["access_token"]
    assert client.get("/api/v1/cart", headers={"Authorization": f"Bearer {fresh}"}).status_code == 200


def test_failed_logins_for_one_account_are_rate_limited(client, seed):
    for _ in range(5):
        assert _login(client, password="wrong").status_code == 401
    r = _login(client, password="wrong")
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "rate_limited"
    assert int(r.headers["retry-after"]) > 0
    # even the right password is refused while locked
    assert _login(client).status_code == 429
    # other accounts are unaffected
    assert _login(client, email="buyer@beta.io").status_code == 200


def test_successful_login_resets_failure_count(client, seed):
    for _ in range(4):
        _login(client, password="wrong")
    assert _login(client).status_code == 200
    for _ in range(4):
        assert _login(client, password="wrong").status_code == 401


def test_signups_are_rate_limited_per_ip(client, seed):
    for i in range(5):
        r = client.post("/api/v1/auth/register", json={
            "company_name": f"Spam Co {i}", "full_name": "Spam", "email": f"s{i}@spam.io", "password": "Spam12345"})
        assert r.status_code == 201
    r = client.post("/api/v1/auth/register", json={
        "company_name": "Spam Co 9", "full_name": "Spam", "email": "s9@spam.io", "password": "Spam12345"})
    assert r.status_code == 429
