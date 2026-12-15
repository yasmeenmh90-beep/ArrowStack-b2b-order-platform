import re

from app.services import email
from tests.conftest import PASSWORD

APPLY = {
    "company_name": "Harbour Bakery",
    "tax_id": "FR555",
    "billing_address": "9 Quai du Port",
    "full_name": "Hana Owner",
    "email": "Hana@HarbourBakery.io",
    "password": "Bakery2026",
}


def _register(client, verify=True, **overrides):
    r = client.post("/api/v1/auth/register", json={**APPLY, **overrides})
    if verify and r.status_code == 201:
        token = re.search(r"token=([\w.\-]+)", email.outbox[-1].body).group(1)
        assert client.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 200
    return r


def _login(client, email="hana@harbourbakery.io", password="Bakery2026"):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def test_register_creates_pending_customer_without_token(client, seed):
    r = _register(client)
    assert r.status_code == 201
    body = r.json()
    assert body["approval_status"] == "PENDING"
    assert "access_token" not in body


def test_pending_account_cannot_sign_in(client, seed):
    _register(client)
    r = _login(client)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "account_pending"


def test_wrong_password_on_pending_account_reveals_nothing(client, seed):
    _register(client)
    r = _login(client, password="WrongPass1")
    assert r.status_code == 401 and r.json()["error"]["code"] == "unauthorized"


def test_role_cannot_be_chosen_at_signup(client, auth, seed, db):
    _register(client, role="ADMIN", company_id=seed["companies"]["acme"].id)
    users = client.get("/api/v1/users", headers=auth["admin"]).json()
    hana = next(u for u in users if u["email"] == "hana@harbourbakery.io")
    assert hana["role"] == "CUSTOMER"
    assert hana["company_id"] != seed["companies"]["acme"].id


def test_duplicate_email_and_company_rejected(client, seed):
    assert _register(client, email="buyer@acme.io").status_code == 409
    r = _register(client, company_name="ACME retail")
    assert r.status_code == 409 and r.json()["error"]["details"]["field"] == "company_name"


def test_weak_password_and_bad_email_rejected(client, seed):
    r = _register(client, password="onlyletters")
    assert r.status_code == 422
    assert r.json()["error"]["details"][0]["field"] == "password"
    assert _register(client, email="not-an-email").status_code == 422


def test_admin_approves_then_buyer_can_order(client, auth, seed):
    cid = _register(client).json()["company_id"]
    pending = client.get("/api/v1/companies?approval_status=PENDING", headers=auth["admin"]).json()
    assert [c["id"] for c in pending] == [cid]
    assert client.get("/api/v1/dashboard", headers=auth["admin"]).json()["pending_applications"] == 1

    # staff can see applications but not decide on them
    assert client.post(f"/api/v1/companies/{cid}/approve", headers=auth["staff"]).status_code == 403

    r = client.post(f"/api/v1/companies/{cid}/approve", headers=auth["admin"])
    assert r.status_code == 200 and r.json()["approval_status"] == "APPROVED"
    assert r.json()["reviewed_at"] is not None

    r = _login(client)
    assert r.status_code == 200
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    beans = seed["products"]["beans"].id
    assert client.post("/api/v1/cart/items", json={"product_id": beans, "quantity": 1}, headers=headers).status_code == 201

    # can't be reviewed twice
    assert client.post(f"/api/v1/companies/{cid}/reject", json={"reason": "late"},
                       headers=auth["admin"]).status_code == 422

    actions = [e["action"] for e in client.get("/api/v1/audit-logs?entity_type=company",
                                                headers=auth["admin"]).json()["items"]]
    assert "company.registered" in actions and "company.approved" in actions


def test_rejected_application_shows_reason(client, auth, seed):
    cid = _register(client).json()["company_id"]
    assert client.post(f"/api/v1/companies/{cid}/reject", json={}, headers=auth["admin"]).status_code == 422
    r = client.post(f"/api/v1/companies/{cid}/reject", json={"reason": "Outside our delivery area"},
                    headers=auth["admin"])
    assert r.json()["approval_status"] == "REJECTED"
    r = _login(client)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "account_rejected"
    assert r.json()["error"]["details"]["reason"] == "Outside our delivery area"


def test_existing_customers_unaffected(client, seed):
    r = client.post("/api/v1/auth/login", json={"email": "buyer@acme.io", "password": PASSWORD})
    assert r.status_code == 200


def test_signup_sends_verification_email_and_blocks_sign_in_until_confirmed(client, seed):
    _register(client, verify=False)
    msg = email.outbox[-1]
    assert msg.to == "hana@harbourbakery.io" and "Confirm your email" in msg.subject
    r = _login(client)
    assert r.status_code == 403 and r.json()["error"]["code"] == "email_unverified"

    token = re.search(r"token=([\w.\-]+)", msg.body).group(1)
    v = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert v.status_code == 200 and v.json()["email_verified"] is True
    assert client.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 200  # idempotent
    assert _login(client).json()["error"]["code"] == "account_pending"
    # admins are told there's an application to review
    assert any(m.to == "admin@test.io" and "Harbour Bakery" in m.subject for m in email.outbox)


def test_verification_token_cannot_be_used_as_access_token_and_vice_versa(client, auth, seed):
    _register(client, verify=False)
    token = re.search(r"token=([\w.\-]+)", email.outbox[-1].body).group(1)
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    access = auth["acme"]["Authorization"].split()[1]
    assert client.post("/api/v1/auth/verify-email", json={"token": access}).status_code == 400
    assert client.post("/api/v1/auth/verify-email", json={"token": "garbage-token"}).status_code == 400


def test_admin_cannot_approve_before_email_is_confirmed(client, auth, seed):
    cid = _register(client, verify=False).json()["company_id"]
    r = client.post(f"/api/v1/companies/{cid}/approve", headers=auth["admin"])
    assert r.status_code == 422 and "confirmed their email" in r.json()["error"]["message"]


def test_resend_verification_does_not_reveal_accounts(client, seed):
    _register(client, verify=False)
    n = len(email.outbox)
    a = client.post("/api/v1/auth/resend-verification", json={"email": "hana@harbourbakery.io"})
    b = client.post("/api/v1/auth/resend-verification", json={"email": "nobody@nowhere.io"})
    assert a.status_code == b.status_code == 202 and a.json() == b.json()
    assert len(email.outbox) == n + 1  # only the real, unverified account got a new link


def test_approval_and_rejection_emails(client, auth, seed):
    cid = _register(client).json()["company_id"]
    client.post(f"/api/v1/companies/{cid}/approve", headers=auth["admin"])
    assert email.outbox[-1].to == "hana@harbourbakery.io" and "approved" in email.outbox[-1].subject

    cid2 = _register(client, company_name="Other Bakery", email="o@other.io").json()["company_id"]
    client.post(f"/api/v1/companies/{cid2}/reject", json={"reason": "Outside delivery area"}, headers=auth["admin"])
    assert email.outbox[-1].to == "o@other.io" and "Outside delivery area" in email.outbox[-1].body
