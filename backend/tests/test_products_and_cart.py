def test_customer_sees_only_active_products_with_stock_status(client, auth):
    r = client.get("/api/v1/products?include_inactive=true", headers=auth["acme"])
    assert r.status_code == 200
    by_sku = {p["sku"]: p for p in r.json()["items"]}
    assert set(by_sku) == {"BEANS", "CUPS"}
    assert by_sku["BEANS"]["stock_status"] == "IN_STOCK"
    assert by_sku["CUPS"]["stock_status"] == "LOW_STOCK"


def test_staff_can_include_inactive(client, auth):
    r = client.get("/api/v1/products?include_inactive=true", headers=auth["staff"])
    assert r.json()["total"] == 3


def test_product_validation_errors_are_structured(client, auth):
    r = client.post(
        "/api/v1/products",
        json={"sku": "bad sku!", "name": "X", "unit_price": -1},
        headers=auth["staff"],
    )
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "validation_error"
    fields = {d["field"] for d in err["details"]}
    assert {"sku", "name", "unit_price"} <= fields


def test_create_product_uppercases_sku_and_rejects_duplicate(client, auth):
    body = {"sku": "new-1", "name": "New thing", "unit_price": "3.99", "stock_qty": 4}
    r = client.post("/api/v1/products", json=body, headers=auth["staff"])
    assert r.status_code == 201
    assert r.json()["sku"] == "NEW-1"
    assert client.post("/api/v1/products", json=body, headers=auth["staff"]).status_code == 409
    assert client.post("/api/v1/products", json=body, headers=auth["acme"]).status_code == 403


def test_stock_adjustment_cannot_go_negative_and_is_audited(client, auth, seed):
    pid = seed["products"]["cups"].id
    r = client.post(f"/api/v1/products/{pid}/stock-adjustments",
                    json={"delta": -6, "reason": "damaged"}, headers=auth["staff"])
    assert r.status_code == 422
    r = client.post(f"/api/v1/products/{pid}/stock-adjustments",
                    json={"delta": 20, "reason": "delivery from supplier"}, headers=auth["staff"])
    assert r.status_code == 200 and r.json()["stock_qty"] == 25

    logs = client.get(f"/api/v1/audit-logs?entity_type=product&entity_id={pid}", headers=auth["admin"]).json()
    entry = logs["items"][0]
    assert entry["action"] == "product.stock_adjusted"
    assert entry["actor_email"] == "staff@test.io"
    assert entry["details"]["from"] == 5 and entry["details"]["to"] == 25


def test_cart_add_merges_lines_and_enforces_stock(client, auth, seed):
    cups = seed["products"]["cups"].id
    r = client.post("/api/v1/cart/items", json={"product_id": cups, "quantity": 3}, headers=auth["acme"])
    assert r.status_code == 201
    r = client.post("/api/v1/cart/items", json={"product_id": cups, "quantity": 2}, headers=auth["acme"])
    cart = r.json()
    assert len(cart["items"]) == 1 and cart["items"][0]["quantity"] == 5
    assert cart["subtotal"] == "12.50" and cart["tax_amount"] == "2.50" and cart["total"] == "15.00"

    r = client.post("/api/v1/cart/items", json={"product_id": cups, "quantity": 1}, headers=auth["acme"])
    assert r.status_code == 422
    assert r.json()["error"]["details"]["available"] == 5


def test_cart_rejects_inactive_product_and_bad_quantity(client, auth, seed):
    gone = seed["products"]["gone"].id
    assert client.post("/api/v1/cart/items", json={"product_id": gone, "quantity": 1},
                       headers=auth["acme"]).status_code == 404
    beans = seed["products"]["beans"].id
    assert client.post("/api/v1/cart/items", json={"product_id": beans, "quantity": 0},
                       headers=auth["acme"]).status_code == 422


def test_customer_cannot_touch_another_users_cart_item(client, auth, seed):
    beans = seed["products"]["beans"].id
    item_id = client.post("/api/v1/cart/items", json={"product_id": beans, "quantity": 1},
                          headers=auth["acme"]).json()["items"][0]["id"]
    assert client.delete(f"/api/v1/cart/items/{item_id}", headers=auth["beta"]).status_code == 404
    assert client.delete(f"/api/v1/cart/items/{item_id}", headers=auth["acme"]).status_code == 204
