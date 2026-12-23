import threading
from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import app
from app.models import Invoice, Product


def _fill_cart(client, headers, product_id, qty):
    r = client.post("/api/v1/cart/items", json={"product_id": product_id, "quantity": qty}, headers=headers)
    assert r.status_code == 201, r.text


def _place(client, headers, notes=None):
    return client.post("/api/v1/orders", json={"notes": notes}, headers=headers)


def _stock(db, product_id):
    db.expire_all()
    return db.get(Product, product_id).stock_qty


def test_empty_cart_cannot_checkout(client, auth):
    r = _place(client, auth["acme"])
    assert r.status_code == 422 and r.json()["error"]["message"] == "Cart is empty"


def test_checkout_snapshots_prices_reserves_stock_and_clears_cart(client, auth, seed, db):
    beans = seed["products"]["beans"].id
    _fill_cart(client, auth["acme"], beans, 3)
    r = _place(client, auth["acme"], "deliver before 9am")
    assert r.status_code == 201
    order = r.json()
    assert order["order_number"].startswith("ORD-")
    assert order["status"] == "PENDING"
    assert order["subtotal"] == "30.00" and order["tax_amount"] == "6.00" and order["total"] == "36.00"
    assert order["allowed_transitions"] == ["CANCELLED"]
    assert _stock(db, beans) == 97
    assert client.get("/api/v1/cart", headers=auth["acme"]).json()["items"] == []

    # Price change later must not alter the historical order.
    client.patch(f"/api/v1/products/{beans}", json={"unit_price": "99.00"}, headers=auth["staff"])
    again = client.get(f"/api/v1/orders/{order['id']}", headers=auth["acme"]).json()
    assert again["items"][0]["unit_price"] == "10.00"


def test_checkout_fails_cleanly_if_stock_dropped_after_adding_to_cart(client, auth, seed, db):
    cups = seed["products"]["cups"].id
    _fill_cart(client, auth["acme"], cups, 5)
    client.post(f"/api/v1/products/{cups}/stock-adjustments",
                json={"delta": -3, "reason": "breakage"}, headers=auth["staff"])

    cart = client.get("/api/v1/cart", headers=auth["acme"]).json()
    assert cart["warnings"]  # cart surfaces the problem before checkout

    r = _place(client, auth["acme"])
    assert r.status_code == 422
    assert r.json()["error"]["details"][0]["available"] == 2
    assert _stock(db, cups) == 2  # nothing was reserved


def test_full_lifecycle_with_invoice(client, auth, seed):
    _fill_cart(client, auth["acme"], seed["products"]["beans"].id, 2)
    oid = _place(client, auth["acme"]).json()["id"]

    # customer cannot approve
    r = client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"}, headers=auth["acme"])
    assert r.status_code == 403

    r = client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"}, headers=auth["staff"])
    assert r.status_code == 200 and r.json()["invoice_id"] is not None
    inv_id = r.json()["invoice_id"]

    inv = client.get(f"/api/v1/invoices/{inv_id}", headers=auth["acme"]).json()
    assert inv["amount"] == "24.00" and inv["status"] == "UNPAID"
    assert inv["due_on"] == str(date.today() + timedelta(days=30))

    # illegal jump
    r = client.post(f"/api/v1/orders/{oid}/status", json={"status": "DELIVERED"}, headers=auth["staff"])
    assert r.status_code == 422 and r.json()["error"]["details"]["allowed"] == ["SHIPPED", "CANCELLED"]

    for s in ("SHIPPED", "DELIVERED"):
        assert client.post(f"/api/v1/orders/{oid}/status", json={"status": s},
                           headers=auth["staff"]).json()["status"] == s

    # only admin marks paid, only once
    assert client.post(f"/api/v1/invoices/{inv_id}/pay", headers=auth["staff"]).status_code == 403
    assert client.post(f"/api/v1/invoices/{inv_id}/pay", headers=auth["admin"]).json()["status"] == "PAID"
    assert client.post(f"/api/v1/invoices/{inv_id}/pay", headers=auth["admin"]).status_code == 422

    actions = [e["action"] for e in client.get("/api/v1/audit-logs?page_size=200",
                                                headers=auth["admin"]).json()["items"]]
    for a in ("order.placed", "order.status_changed", "invoice.issued", "invoice.paid"):
        assert a in actions


def test_cancel_requires_reason_restocks_and_voids_invoice(client, auth, seed, db):
    beans = seed["products"]["beans"].id
    _fill_cart(client, auth["acme"], beans, 10)
    oid = _place(client, auth["acme"]).json()["id"]
    client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"}, headers=auth["staff"])
    assert _stock(db, beans) == 90

    # customer can no longer cancel once approved
    r = client.post(f"/api/v1/orders/{oid}/status", json={"status": "CANCELLED", "reason": "x"},
                    headers=auth["acme"])
    assert r.status_code == 403

    r = client.post(f"/api/v1/orders/{oid}/status", json={"status": "CANCELLED"}, headers=auth["staff"])
    assert r.status_code == 422  # reason required

    r = client.post(f"/api/v1/orders/{oid}/status",
                    json={"status": "CANCELLED", "reason": "customer called"}, headers=auth["staff"])
    assert r.status_code == 200 and r.json()["allowed_transitions"] == []
    assert _stock(db, beans) == 100
    db.expire_all()
    assert db.get(Invoice, r.json()["invoice_id"]).status.value == "VOID"


def test_customer_can_cancel_own_pending_order(client, auth, seed):
    _fill_cart(client, auth["acme"], seed["products"]["beans"].id, 1)
    oid = _place(client, auth["acme"]).json()["id"]
    r = client.post(f"/api/v1/orders/{oid}/status", json={"status": "CANCELLED", "reason": "ordered twice"},
                    headers=auth["acme"])
    assert r.status_code == 200 and r.json()["status"] == "CANCELLED"


def test_tenant_isolation_between_companies(client, auth, seed):
    _fill_cart(client, auth["acme"], seed["products"]["beans"].id, 1)
    oid = _place(client, auth["acme"]).json()["id"]
    inv_id = client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"},
                         headers=auth["staff"]).json()["invoice_id"]

    assert client.get(f"/api/v1/orders/{oid}", headers=auth["beta"]).status_code == 404
    assert client.get(f"/api/v1/invoices/{inv_id}", headers=auth["beta"]).status_code == 404
    assert client.get("/api/v1/orders", headers=auth["beta"]).json()["total"] == 0
    assert client.get("/api/v1/invoices", headers=auth["beta"]).json()["total"] == 0
    assert client.get("/api/v1/invoices/summary", headers=auth["beta"]).json()["total"] == 0
    r = client.post(f"/api/v1/orders/{oid}/status", json={"status": "CANCELLED", "reason": "x"},
                    headers=auth["beta"])
    assert r.status_code == 404
    assert client.get("/api/v1/orders", headers=auth["staff"]).json()["total"] == 1


def test_concurrent_checkouts_never_oversell(auth, seed, db):
    """Two companies race for the last 5 cups; row locks must let only one win."""
    cups = seed["products"]["cups"].id
    c = TestClient(app)
    _fill_cart(c, auth["acme"], cups, 5)
    _fill_cart(c, auth["beta"], cups, 5)

    results, barrier = {}, threading.Barrier(2)

    def go(name):
        tc = TestClient(app)
        barrier.wait()
        results[name] = _place(tc, auth[name]).status_code

    threads = [threading.Thread(target=go, args=(n,)) for n in ("acme", "beta")]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert sorted(results.values()) == [201, 422]
    assert _stock(db, cups) == 0


def test_dashboard_counts(client, auth, seed):
    _fill_cart(client, auth["acme"], seed["products"]["beans"].id, 1)
    _place(client, auth["acme"])
    stats = client.get("/api/v1/dashboard", headers=auth["admin"]).json()
    assert stats["orders_by_status"]["PENDING"] == 1
    assert stats["low_stock_products"] == 1  # CUPS (5 <= 10)


def test_invoice_list_is_paginated_and_summary_matches(client, auth, seed):
    beans = seed["products"]["beans"].id
    for _ in range(3):
        _fill_cart(client, auth["acme"], beans, 1)
        oid = _place(client, auth["acme"]).json()["id"]
        client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"}, headers=auth["staff"])
    page = client.get("/api/v1/invoices?page_size=2", headers=auth["acme"]).json()
    assert page["total"] == 3 and len(page["items"]) == 2
    first_id = page["items"][0]["id"]
    client.post(f"/api/v1/invoices/{first_id}/pay", headers=auth["admin"])
    s = client.get("/api/v1/invoices/summary", headers=auth["acme"]).json()
    assert (s["total"], s["unpaid"], s["paid"], s["overdue"]) == (3, 2, 1, 0)
    assert s["outstanding_amount"] == "24.00"
    assert client.get("/api/v1/invoices?status=PAID", headers=auth["acme"]).json()["total"] == 1


def test_dashboard_daily_series_is_zero_filled_and_excludes_cancelled_revenue(client, auth, seed):
    beans = seed["products"]["beans"].id
    for cancel in (False, True):
        _fill_cart(client, auth["acme"], beans, 1)
        oid = _place(client, auth["acme"]).json()["id"]
        if cancel:
            client.post(f"/api/v1/orders/{oid}/status", json={"status": "CANCELLED", "reason": "dup"}, headers=auth["acme"])
    daily = client.get("/api/v1/dashboard", headers=auth["staff"]).json()["daily"]
    assert len(daily) == 14
    assert daily[-1]["day"] == str(datetime.now(timezone.utc).date())
    assert daily[-1]["orders"] == 2 and daily[-1]["revenue"] == "12.00"
    assert sum(d["orders"] for d in daily[:-1]) == 0


def test_order_history_hides_staff_identity_from_customers(client, auth, seed):
    _fill_cart(client, auth["acme"], seed["products"]["beans"].id, 1)
    oid = _place(client, auth["acme"]).json()["id"]
    client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"}, headers=auth["staff"])

    staff_view = client.get(f"/api/v1/orders/{oid}/history", headers=auth["admin"]).json()
    assert [e["action"] for e in staff_view] == ["order.placed", "order.status_changed"]
    assert [e["actor"] for e in staff_view] == ["Acme Buyer", "Staff"]

    customer_view = client.get(f"/api/v1/orders/{oid}/history", headers=auth["acme"]).json()
    assert [e["actor"] for e in customer_view] == ["Acme Buyer", "ArrowDistrib team"]
    assert client.get(f"/api/v1/orders/{oid}/history", headers=auth["beta"]).status_code == 404


def _race(n, call):
    """Run `call` n times at the same moment and return the sorted status codes."""
    barrier, codes = threading.Barrier(n), []

    def go():
        tc = TestClient(app, raise_server_exceptions=False)
        barrier.wait()
        codes.append(call(tc).status_code)

    threads = [threading.Thread(target=go) for _ in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return sorted(codes)


def test_double_checkout_of_one_cart_creates_one_order(client, auth, seed, db):
    beans = seed["products"]["beans"].id
    for _ in range(3):  # a race may not show on the first try
        before = _stock(db, beans)
        _fill_cart(client, auth["acme"], beans, 1)
        assert _race(4, lambda tc: _place(tc, auth["acme"])) == [201, 422, 422, 422]
        assert _stock(db, beans) == before - 1


def test_simultaneous_cancels_restock_only_once(client, auth, seed, db):
    beans = seed["products"]["beans"].id
    for _ in range(3):
        _fill_cart(client, auth["acme"], beans, 2)
        oid = _place(client, auth["acme"]).json()["id"]
        body = {"status": "CANCELLED", "reason": "duplicate"}
        codes = _race(4, lambda tc: tc.post(f"/api/v1/orders/{oid}/status", json=body, headers=auth["staff"]))
        assert codes == [200, 422, 422, 422]
        assert _stock(db, beans) == 100


def test_simultaneous_approvals_issue_one_invoice(client, auth, seed):
    _fill_cart(client, auth["acme"], seed["products"]["beans"].id, 1)
    oid = _place(client, auth["acme"]).json()["id"]
    codes = _race(4, lambda tc: tc.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"},
                                        headers=auth["staff"]))
    assert codes == [200, 422, 422, 422]


def test_cancelling_a_paid_order_makes_a_refund_due(client, auth, seed):
    _fill_cart(client, auth["acme"], seed["products"]["beans"].id, 1)
    oid = _place(client, auth["acme"]).json()["id"]
    inv = client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"},
                      headers=auth["staff"]).json()["invoice_id"]
    refund = f"/api/v1/invoices/{inv}/refund"
    client.post(f"/api/v1/invoices/{inv}/pay", headers=auth["admin"])
    assert client.post(refund, headers=auth["admin"]).status_code == 422  # order still stands

    client.post(f"/api/v1/orders/{oid}/status", json={"status": "CANCELLED", "reason": "customer called"},
                headers=auth["staff"])
    assert client.get(f"/api/v1/invoices/{inv}", headers=auth["acme"]).json()["status"] == "REFUND_DUE"
    assert client.get("/api/v1/invoices/summary", headers=auth["acme"]).json()["refund_due"] == 1

    assert client.post(refund, headers=auth["staff"]).status_code == 403
    assert client.post(refund, headers=auth["admin"]).json()["status"] == "REFUNDED"
    assert client.post(refund, headers=auth["admin"]).status_code == 422
    actions = [e["action"] for e in client.get("/api/v1/audit-logs?entity_type=invoice",
                                               headers=auth["admin"]).json()["items"]]
    assert actions == ["invoice.refunded", "invoice.refund_due", "invoice.paid", "invoice.issued"]
