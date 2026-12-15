"""Tests run against a real PostgreSQL database (row locks and CHECK constraints
behave differently on SQLite). Point TEST_DATABASE_URL at an empty database."""

import os
from datetime import datetime, timezone
from decimal import Decimal

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://b2b:b2b@localhost:5432/b2b_test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Company, Product, Role, User  # noqa: E402

PASSWORD = "Password123!"


@pytest.fixture(scope="session", autouse=True)
def schema():
    Base.metadata.drop_all(engine)
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture(autouse=True)
def reset_rate_limits():
    from app.core.ratelimit import limiter
    from app.services import email

    limiter.reset()
    email.outbox.clear()
    yield


@pytest.fixture(autouse=True)
def clean_db():
    tables = ", ".join(t.name for t in reversed(Base.metadata.sorted_tables))
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    yield


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def seed(db):
    """Two companies, one user per role (+ a second customer), three products."""
    acme = Company(name="Acme Retail")
    beta = Company(name="Beta Foods")
    db.add_all([acme, beta])
    db.flush()
    users = {
        "admin": User(email="admin@test.io", full_name="Admin", role=Role.ADMIN),
        "staff": User(email="staff@test.io", full_name="Staff", role=Role.STAFF),
        "acme": User(email="buyer@acme.io", full_name="Acme Buyer", role=Role.CUSTOMER, company_id=acme.id),
        "beta": User(email="buyer@beta.io", full_name="Beta Buyer", role=Role.CUSTOMER, company_id=beta.id),
    }
    for u in users.values():
        u.password_hash = hash_password(PASSWORD)
        u.email_verified_at = datetime.now(timezone.utc)
    products = {
        "beans": Product(sku="BEANS", name="Coffee Beans", unit_price=Decimal("10.00"), stock_qty=100, low_stock_threshold=10),
        "cups": Product(sku="CUPS", name="Paper Cups", unit_price=Decimal("2.50"), stock_qty=5, low_stock_threshold=10),
        "gone": Product(sku="GONE", name="Discontinued", unit_price=Decimal("1.00"), stock_qty=50, is_active=False),
    }
    db.add_all([*users.values(), *products.values()])
    db.commit()
    return {"companies": {"acme": acme, "beta": beta}, "users": users, "products": products}


def login(client: TestClient, email: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def auth(client, seed):
    return {k: login(client, u.email) for k, u in seed["users"].items()}
