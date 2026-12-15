from app.models import Product

HEADER = "sku,name,category,unit_price,vat_rate,stock_qty,low_stock_threshold\n"


def _upload(client, headers, csv_text, dry_run=True):
    return client.post(f"/api/v1/products/import?dry_run={str(dry_run).lower()}", headers=headers,
                       files={"file": ("products.csv", csv_text.encode(), "text/csv")})


def test_dry_run_reports_without_writing(client, auth, seed, db):
    csv_text = HEADER + "NEW-1,New Thing,Pantry,4.50,0.055,30,5\nBEANS,Coffee Beans Premium,,12.00,,,\n"
    r = _upload(client, auth["staff"], csv_text, dry_run=True)
    body = r.json()
    assert r.status_code == 200 and body["dry_run"] is True
    assert body["created"] == ["NEW-1"] and body["updated"] == ["BEANS"] and body["errors"] == []
    db.expire_all()
    assert db.query(Product).filter_by(sku="NEW-1").first() is None
    assert str(db.query(Product).filter_by(sku="BEANS").one().unit_price) == "10.00"


def test_import_creates_and_updates_but_never_changes_existing_stock(client, auth, seed, db):
    csv_text = HEADER + "new-1,New Thing,Pantry,4.50,0.055,30,5\nBEANS,Coffee Beans Premium,Beverages,12.00,0.055,999,15\n"
    body = _upload(client, auth["staff"], csv_text, dry_run=False).json()
    assert body["created"] == ["NEW-1"] and body["updated"] == ["BEANS"] and body["stock_ignored"] == ["BEANS"]
    db.expire_all()
    new = db.query(Product).filter_by(sku="NEW-1").one()
    assert (new.stock_qty, str(new.vat_rate)) == (30, "0.0550")
    beans = db.query(Product).filter_by(sku="BEANS").one()
    assert (beans.name, str(beans.unit_price), beans.stock_qty) == ("Coffee Beans Premium", "12.00", 100)
    log = client.get("/api/v1/audit-logs?action=product.imported", headers=auth["admin"]).json()["items"]
    assert log[0]["details"]["created"] == 1 and log[0]["details"]["updated"] == 1


def test_any_invalid_row_means_nothing_is_written(client, auth, seed, db):
    csv_text = (HEADER + "GOOD-1,Fine,Pantry,1.00,0.2,1,1\n"
                "BAD 2,Bad sku,Pantry,1.00,0.2,1,1\n"
                "NEG-3,Negative,Pantry,-5,0.2,1,1\n"
                "GOOD-1,Duplicate,Pantry,1.00,0.2,1,1\n")
    body = _upload(client, auth["staff"], csv_text, dry_run=False).json()
    rows = sorted((e["row"], e["field"]) for e in body["errors"])
    assert rows == [(3, "sku"), (4, "unit_price"), (5, "sku")]
    assert body["created"] == []
    db.expire_all()
    assert db.query(Product).filter_by(sku="GOOD-1").first() is None


def test_bad_header_bom_and_permissions(client, auth, seed):
    r = _upload(client, auth["staff"], "sku,title\nX,Y\n").json()
    assert any("Missing column(s): name, unit_price" in e["message"] for e in r["errors"])
    assert any("Unknown column(s): title" in e["message"] for e in r["errors"])
    bom = "﻿" + HEADER + "BOM-1,Excel export,Pantry,2.00,0.2,1,1\n"
    assert _upload(client, auth["staff"], bom).json()["created"] == ["BOM-1"]
    assert _upload(client, auth["acme"], HEADER).status_code == 403
    t = client.get("/api/v1/products/import/template", headers=auth["staff"])
    assert t.status_code == 200 and t.text.startswith("sku,name,category")


def test_invoice_pdf_download_and_isolation(client, auth, seed):
    client.post("/api/v1/cart/items", json={"product_id": seed["products"]["beans"].id, "quantity": 2},
                headers=auth["acme"])
    oid = client.post("/api/v1/orders", json={}, headers=auth["acme"]).json()["id"]
    inv = client.post(f"/api/v1/orders/{oid}/status", json={"status": "APPROVED"}, headers=auth["staff"]).json()["invoice_id"]

    r = client.get(f"/api/v1/invoices/{inv}/pdf", headers=auth["acme"])
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF") and len(r.content) > 1000
    assert 'filename="INV-' in r.headers["content-disposition"]
    assert client.get(f"/api/v1/invoices/{inv}/pdf", headers=auth["beta"]).status_code == 404
    assert client.get(f"/api/v1/invoices/{inv}/pdf", headers=auth["staff"]).status_code == 200
