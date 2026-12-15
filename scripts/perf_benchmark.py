"""Before/after performance benchmark for the order, invoice and dashboard endpoints.

1. `python scripts/perf_benchmark.py load`   — fills an EMPTY database (already migrated + seeded)
   with 20 extra customer companies and 10,000 orders (~3 lines each), plus invoices.
2. Start the API against that database, then
   `python scripts/perf_benchmark.py measure --label before` (or after).
   Results are appended to docs/evidence/perf-results.json.

Uses DATABASE_URL for loading and API_URL (default http://localhost:8000) for measuring.
"""

import argparse
import json
import os
import random
import statistics
import sys
import time
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

N_ORDERS = 10_000
N_COMPANIES = 20
RESULTS = os.path.join(os.path.dirname(__file__), "..", "docs", "evidence", "perf-results.json")


def load() -> None:
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
    from sqlalchemy import insert, select, text

    from app.core.security import hash_password
    from app.db import SessionLocal
    from app.models import Company, Invoice, Order, OrderItem, Product, Role, User

    rng = random.Random(42)
    db = SessionLocal()
    if db.scalar(select(Order.id).limit(1)):
        sys.exit("Database already has orders; use an empty, freshly seeded database.")

    pw = hash_password("Password123!")
    companies = []
    for i in range(N_COMPANIES):
        c = Company(name=f"Perf Customer {i:02d}")
        db.add(c)
        db.flush()
        db.add(User(email=f"buyer{i:02d}@perf.test", full_name=f"Perf Buyer {i:02d}",
                    role=Role.CUSTOMER, company_id=c.id, password_hash=pw,
                    email_verified_at=datetime.now(timezone.utc)))
        companies.append(c)
    db.flush()
    buyers = {u.company_id: u.id for u in db.scalars(select(User).where(User.email.like("%@perf.test")))}
    products = db.scalars(select(Product)).all()

    statuses = ["PENDING"] * 15 + ["APPROVED"] * 15 + ["SHIPPED"] * 15 + ["DELIVERED"] * 45 + ["CANCELLED"] * 10
    now = datetime.now(timezone.utc)
    orders, items, invoices = [], [], []
    for n in range(1, N_ORDERS + 1):
        c = rng.choice(companies)
        created = now - timedelta(minutes=rng.randint(0, 60 * 24 * 365))
        lines = rng.sample(products, rng.randint(1, 5))
        subtotal = Decimal("0")
        for p in lines:
            qty = rng.randint(1, 20)
            lt = (p.unit_price * qty).quantize(Decimal("0.01"))
            subtotal += lt
            items.append(dict(order_id=n, product_id=p.id, sku=p.sku, product_name=p.name,
                              list_price=p.unit_price, discount_percent=Decimal("0"), unit_price=p.unit_price,
                              quantity=qty, line_total=lt, vat_rate=Decimal("0.20"),
                              tax_amount=(lt * Decimal("0.20")).quantize(Decimal("0.01"))))
        tax = (subtotal * Decimal("0.20")).quantize(Decimal("0.01"))
        status = rng.choice(statuses)
        orders.append(dict(id=n, order_number=f"ORD-{n:06d}", company_id=c.id, placed_by_id=buyers[c.id],
                           status=status, subtotal=subtotal, tax_amount=tax, total=subtotal + tax,
                           created_at=created, updated_at=created))
        if status in ("APPROVED", "SHIPPED", "DELIVERED"):
            issued = created.date()
            paid = status == "DELIVERED" and rng.random() < 0.8
            invoices.append(dict(invoice_number=f"INV-{len(invoices) + 1:06d}", order_id=n, company_id=c.id,
                                 amount=subtotal + tax, status="PAID" if paid else "UNPAID",
                                 issued_on=issued, due_on=issued + timedelta(days=30),
                                 paid_at=now if paid else None, created_at=created, updated_at=created))

    t = time.perf_counter()
    db.execute(insert(Order), orders)
    db.execute(insert(OrderItem), items)
    db.execute(insert(Invoice), invoices)
    db.execute(text("SELECT setval('orders_id_seq', (SELECT max(id) FROM orders))"))
    db.execute(text("SELECT setval('invoices_id_seq', (SELECT max(id) FROM invoices))"))
    db.commit()
    db.execute(text("ANALYZE"))
    db.commit()
    print(f"Loaded {len(orders)} orders, {len(items)} lines, {len(invoices)} invoices in {time.perf_counter() - t:.1f}s")


def measure(label: str, runs: int) -> None:
    import httpx

    api = os.environ.get("API_URL", "http://localhost:8000") + "/api/v1"
    c = httpx.Client(timeout=60)

    def token(email: str) -> dict:
        r = c.post(f"{api}/auth/login", json={"email": email, "password": "Password123!"})
        r.raise_for_status()
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    staff, buyer = token("staff@arrowdistrib.test"), token("buyer07@perf.test")
    cases = [
        ("Staff: order list, page 1", "/orders?page=1&page_size=20", staff),
        ("Staff: order list, page 200", "/orders?page=200&page_size=20", staff),
        ("Staff: filter by status", "/orders?status=PENDING&page_size=20", staff),
        ("Staff: search order number", "/orders?q=ORD-0042&page_size=20", staff),
        ("Customer: own orders", "/orders?page_size=20", buyer),
        ("Order detail", "/orders/5000", staff),
        ("Staff: invoice list", "/invoices", staff),
        ("Customer: invoice list", "/invoices", buyer),
        ("Dashboard", "/dashboard", staff),
    ]
    if label != "before":  # endpoint added by the optimisation
        cases.append(("Staff: invoice summary", "/invoices/summary", staff))
    out = {"label": label, "runs": runs, "at": datetime.now(timezone.utc).isoformat(), "results": []}
    print(f"\n{label}: median / p95 over {runs} requests")
    for name, path, headers in cases:
        c.get(api + path, headers=headers).raise_for_status()  # warm-up
        times = []
        for _ in range(runs):
            t = time.perf_counter()
            r = c.get(api + path, headers=headers)
            times.append((time.perf_counter() - t) * 1000)
            r.raise_for_status()
        times.sort()
        med, p95 = statistics.median(times), times[int(len(times) * 0.95) - 1]
        size = len(r.content)
        out["results"].append({"case": name, "path": path, "median_ms": round(med, 1), "p95_ms": round(p95, 1), "bytes": size})
        print(f"  {name:32s} {med:8.1f} ms  {p95:8.1f} ms  {size / 1024:8.1f} KB")

    data = json.load(open(RESULTS)) if os.path.exists(RESULTS) else []
    data = [d for d in data if d["label"] != label] + [out]
    json.dump(data, open(RESULTS, "w"), indent=2)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["load", "measure"])
    ap.add_argument("--label", default="run")
    ap.add_argument("--runs", type=int, default=30)
    a = ap.parse_args()
    load() if a.cmd == "load" else measure(a.label, a.runs)
