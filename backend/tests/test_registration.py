from tests.conftest import PASSWORD

APPLY = {
    "company_name": "Harbour Bakery",
    "tax_id": "FR555",
    "billing_address": "9 Quai du Port",
    "full_name": "Hana Owner",
    "email": "Hana@HarbourBakery.io",
    "password": "Bakery2026",
}


def _register(client, **overrides):
    return client.post("/api/v1/auth/register", json={**APPLY, **overrides})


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
