from decimal import Decimal

from app.models import Company, Product


def _cart_add(client, headers, pid, qty):
    r = client.post("/api/v1/cart/items", json={"product_id": pid, "quantity": qty}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_vat_is_per_product_and_summed_per_line(client, auth, seed, db):
    food = Product(sku="FOOD", name="Sugar", unit_price=Decimal("10.00"), stock_qty=50, vat_rate=Decimal("0.055"))
    db.add(food)
    db.commit()
    _cart_add(client, auth["acme"], food.id, 3)                      # 30.00 net, 1.65 VAT
    cart = _cart_add(client, auth["acme"], seed["products"]["cups"].id, 2)  # 5.00 net, 1.00 VAT
    assert (cart["subtotal"], cart["tax_amount"], cart["total"]) == ("35.00", "2.65", "37.65")
    order = client.post("/api/v1/orders", json={}, headers=auth["acme"]).json()
    lines = {i["sku"]: i for i in order["items"]}
    assert lines["FOOD"]["vat_rate"] == "0.0550" and lines["FOOD"]["tax_amount"] == "1.65"
    assert order["tax_amount"] == "2.65"


def test_company_discount_applies_to_catalog_cart_and_order(client, auth, seed, db):
    acme = db.get(Company, seed["companies"]["acme"].id)
    acme.discount_percent = Decimal("10")
    db.commit()
    beans = seed["products"]["beans"].id

    catalog = client.get("/api/v1/products", headers=auth["acme"]).json()["items"]
    item = next(p for p in catalog if p["id"] == beans)
    assert item["unit_price"] == "10.00" and item["your_price"] == "9.00"
    # staff see list prices only
    staff_view = client.get("/api/v1/products", headers=auth["staff"]).json()["items"]
    assert next(p for p in staff_view if p["id"] == beans)["your_price"] is None

    cart = _cart_add(client, auth["acme"], beans, 3)
    assert cart["discount_percent"] == "10.00"
    assert cart["items"][0]["unit_price"] == "9.00" and cart["subtotal"] == "27.00"

    order = client.post("/api/v1/orders", json={}, headers=auth["acme"]).json()
    line = order["items"][0]
    assert (line["list_price"], line["discount_percent"], line["unit_price"]) == ("10.00", "10.00", "9.00")
    assert order["total"] == "32.40"

    # other companies still pay list price
    beta_cart = _cart_add(client, auth["beta"], beans, 1)
    assert beta_cart["items"][0]["unit_price"] == "10.00"


def test_credit_limit_blocks_checkout_and_counts_unpaid_and_pending(client, auth, seed, db):
    acme = db.get(Company, seed["companies"]["acme"].id)
    acme.credit_limit = Decimal("50.00")
    db.commit()
    beans = seed["products"]["beans"].id

    _cart_add(client, auth["acme"], beans, 3)  # 36.00 incl. VAT
    first = client.post("/api/v1/orders", json={}, headers=auth["acme"])
    assert first.status_code == 201

    cart = _cart_add(client, auth["acme"], beans, 2)  # 24.00 > 14.00 available
    assert cart["credit"] == {"limit": "50.00", "used": "36.00", "available": "14.00"}
    assert any("available credit" in w for w in cart["warnings"])

    r = client.post("/api/v1/orders", json={}, headers=auth["acme"])
    assert r.status_code == 422
    d = r.json()["error"]["details"]
    assert (d["available"], d["order_total"]) == ("14.00", "24.00")

    # approving the first order moves it from "pending" to "unpaid invoice": still counted
    client.post(f"/api/v1/orders/{first.json()['id']}/status", json={"status": "APPROVED"}, headers=auth["staff"])
    assert client.post("/api/v1/orders", json={}, headers=auth["acme"]).status_code == 422

    # paying the invoice frees the credit
    inv = client.get("/api/v1/invoices", headers=auth["admin"]).json()["items"][0]["id"]
    client.post(f"/api/v1/invoices/{inv}/pay", headers=auth["admin"])
    assert client.post("/api/v1/orders", json={}, headers=auth["acme"]).status_code == 201


def test_admin_sets_terms_with_validation(client, auth, seed):
    cid = seed["companies"]["acme"].id
    r = client.patch(f"/api/v1/companies/{cid}", json={"discount_percent": "60"}, headers=auth["admin"])
    assert r.status_code == 422
    r = client.patch(f"/api/v1/companies/{cid}", json={"discount_percent": "7.5", "credit_limit": "1000"},
                     headers=auth["admin"])
    assert r.json()["discount_percent"] == "7.50" and r.json()["credit_limit"] == "1000.00"
    r = client.patch(f"/api/v1/companies/{cid}", json={"credit_limit": None}, headers=auth["admin"])
    assert r.json()["credit_limit"] is None
    assert client.patch(f"/api/v1/companies/{cid}", json={"discount_percent": "5"},
                        headers=auth["staff"]).status_code == 403


def test_product_vat_validation(client, auth):
    body = {"sku": "VATX", "name": "Thing", "unit_price": "1.00", "vat_rate": "1.5"}
    assert client.post("/api/v1/products", json=body, headers=auth["staff"]).status_code == 422
    body["vat_rate"] = "0.055"
    assert client.post("/api/v1/products", json=body, headers=auth["staff"]).json()["vat_rate"] == "0.0550"
