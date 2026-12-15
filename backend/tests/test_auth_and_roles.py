from datetime import datetime, timedelta, timezone

import jwt

from app.core.config import get_settings
from tests.conftest import PASSWORD


def test_login_success_returns_token_and_user(client, seed):
    r = client.post("/api/v1/auth/login", json={"email": "BUYER@acme.io", "password": PASSWORD})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "CUSTOMER"


def test_login_accepts_reserved_tld_used_by_demo_seed(client, db, seed):
    # Regression: EmailStr rejected the seeded *.test demo accounts at login.
    from app.core.security import hash_password
    from app.models import Role, User

    db.add(User(email="staff@arrowdistrib.test", full_name="Demo", role=Role.STAFF,
                password_hash=hash_password(PASSWORD), email_verified_at=datetime.now(timezone.utc)))
    db.commit()
    r = client.post("/api/v1/auth/login", json={"email": "staff@arrowdistrib.test", "password": PASSWORD})
    assert r.status_code == 200


def test_login_rejects_malformed_email(client, seed):
    r = client.post("/api/v1/auth/login", json={"email": "not-an-email", "password": "x"})
    assert r.status_code == 422


def test_login_wrong_password_and_unknown_email_look_the_same(client, seed):
    a = client.post("/api/v1/auth/login", json={"email": "buyer@acme.io", "password": "nope"})
    b = client.post("/api/v1/auth/login", json={"email": "ghost@acme.io", "password": "nope"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()
    assert a.json()["error"]["code"] == "unauthorized"


def test_missing_and_invalid_and_expired_tokens(client, seed):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer junk"}).status_code == 401

    s = get_settings()
    expired = jwt.encode(
        {"sub": str(seed["users"]["admin"].id), "exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
        s.jwt_secret, algorithm=s.jwt_algorithm,
    )
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert r.status_code == 401
    assert r.json()["error"]["message"] == "Token expired"


def test_deactivated_user_is_locked_out(client, auth, seed):
    uid = seed["users"]["acme"].id
    r = client.patch(f"/api/v1/users/{uid}", json={"is_active": False}, headers=auth["admin"])
    assert r.status_code == 200
    assert client.get("/api/v1/auth/me", headers=auth["acme"]).status_code == 401


def test_role_based_access(client, auth):
    # admin-only
    assert client.get("/api/v1/users", headers=auth["admin"]).status_code == 200
    assert client.get("/api/v1/users", headers=auth["staff"]).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=auth["acme"]).status_code == 403
    # staff/admin
    assert client.get("/api/v1/dashboard", headers=auth["staff"]).status_code == 200
    assert client.get("/api/v1/dashboard", headers=auth["acme"]).status_code == 403
    # customer-only
    assert client.get("/api/v1/cart", headers=auth["acme"]).status_code == 200
    assert client.get("/api/v1/cart", headers=auth["staff"]).status_code == 403


def test_customer_user_requires_company(client, auth):
    r = client.post(
        "/api/v1/users",
        json={"email": "x@y.io", "full_name": "No Co", "password": "longenough1", "role": "CUSTOMER"},
        headers=auth["admin"],
    )
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "business_rule_violation"


def test_duplicate_email_conflict(client, auth):
    r = client.post(
        "/api/v1/users",
        json={"email": "STAFF@test.io", "full_name": "Dup", "password": "longenough1", "role": "STAFF"},
        headers=auth["admin"],
    )
    assert r.status_code == 409


def test_admin_cannot_deactivate_self(client, auth, seed):
    uid = seed["users"]["admin"].id
    r = client.patch(f"/api/v1/users/{uid}", json={"is_active": False}, headers=auth["admin"])
    assert r.status_code == 422
