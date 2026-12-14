"""Load demo data for a simulated distributor. Safe to run more than once.

Usage:  python -m app.seed
"""

from decimal import Decimal

from sqlalchemy import select

from app.core.security import hash_password
from app.db import SessionLocal
from app.models import ApprovalStatus, Company, Product, Role, User

DEMO_PASSWORD = "Password123!"

COMPANIES = [
    {"name": "Cedar Street Cafe", "tax_id": "FR12345678901", "billing_address": "12 Rue du Cedre, Paris"},
    {"name": "Northwind Hotels", "tax_id": "FR98765432109", "billing_address": "4 Avenue Nord, Lyon"},
    # A self-service application waiting for admin review, so the approval flow can be demoed.
    {"name": "Harbour Bakery", "tax_id": "FR55512345678", "billing_address": "9 Quai du Port, Marseille",
     "approval_status": ApprovalStatus.PENDING},
]

USERS = [
    {"email": "admin@arrowdistrib.test", "full_name": "Alice Admin", "role": Role.ADMIN, "company": None},
    {"email": "staff@arrowdistrib.test", "full_name": "Sam Staff", "role": Role.STAFF, "company": None},
    {"email": "buyer@cedarcafe.test", "full_name": "Carla Buyer", "role": Role.CUSTOMER, "company": "Cedar Street Cafe"},
    {"email": "buyer@northwind.test", "full_name": "Noah Buyer", "role": Role.CUSTOMER, "company": "Northwind Hotels"},
    {"email": "owner@harbourbakery.test", "full_name": "Hana Owner", "role": Role.CUSTOMER, "company": "Harbour Bakery"},
]

PRODUCTS = [
    ("COF-ARB-1KG", "Arabica Coffee Beans 1kg", "Beverages", "18.50", 240, 40),
    ("COF-ESP-1KG", "Espresso Blend 1kg", "Beverages", "21.00", 25, 30),
    ("TEA-GRN-100", "Green Tea Bags (100)", "Beverages", "6.75", 180, 25),
    ("MLK-OAT-1L", "Oat Milk Barista 1L", "Dairy & Alternatives", "2.40", 600, 100),
    ("MLK-WHL-1L", "Whole Milk 1L", "Dairy & Alternatives", "1.10", 0, 100),
    ("CUP-PAP-12", "Paper Cups 12oz (1000)", "Packaging", "54.00", 60, 10),
    ("LID-PAP-12", "Cup Lids 12oz (1000)", "Packaging", "31.00", 8, 10),
    ("NAP-WHT-500", "White Napkins (500)", "Packaging", "9.90", 300, 50),
    ("SUG-STK-1000", "Sugar Sticks (1000)", "Pantry", "14.20", 120, 20),
    ("CLN-SAN-5L", "Surface Sanitiser 5L", "Cleaning", "23.80", 45, 10),
]


def run() -> None:
    db = SessionLocal()
    try:
        companies = {}
        for c in COMPANIES:
            obj = db.scalar(select(Company).where(Company.name == c["name"]))
            if obj is None:
                obj = Company(**c)
                db.add(obj)
                db.flush()
            companies[c["name"]] = obj

        for u in USERS:
            if db.scalar(select(User).where(User.email == u["email"])) is None:
                db.add(
                    User(
                        email=u["email"],
                        full_name=u["full_name"],
                        role=u["role"],
                        password_hash=hash_password(DEMO_PASSWORD),
                        company_id=companies[u["company"]].id if u["company"] else None,
                    )
                )

        for sku, name, cat, price, qty, threshold in PRODUCTS:
            if db.scalar(select(Product).where(Product.sku == sku)) is None:
                db.add(
                    Product(
                        sku=sku, name=name, category=cat, unit_price=Decimal(price),
                        stock_qty=qty, low_stock_threshold=threshold,
                        description=f"{name} — wholesale pack.",
                    )
                )
        db.commit()
        print(f"Seed complete. Demo password for all users: {DEMO_PASSWORD}")
    finally:
        db.close()


if __name__ == "__main__":
    run()
