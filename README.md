# B2B Order Management Platform

A multi-role ordering system for a simulated wholesale distributor (**ArrowDistrib**). Client businesses browse a live catalog and place orders. Distributor staff approve and ship them. Admins manage accounts, invoices and the audit trail.

Arrowstack Full Stack Development Internship · Project 1

**Stack:** FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL 16 · JWT · React 19 + TypeScript (Vite) · Docker Compose

| Customer catalog | Order with dispatch progress |
|---|---|
| ![Catalog](docs/screenshots/02-catalog.png) | ![Order](docs/screenshots/06-order-staff.png) |
| **Operations dashboard** | **Audit log** |
| ![Dashboard](docs/screenshots/05-dashboard.png) | ![Audit log](docs/screenshots/09-audit-log.png) |

## Features

| Area | What's implemented |
|---|---|
| Roles | `ADMIN`, `STAFF`, `CUSTOMER` enforced on every API route. The UI shows only what each role can use. |
| Catalog & stock | SKU, category, price, stock, low-stock threshold, computed `IN_STOCK / LOW_STOCK / OUT_OF_STOCK`. Stock adjustments need a reason. |
| Cart | Per-user, merges repeat adds, live stock warnings, 20% VAT |
| Checkout | One transaction with row locks. Stock is reserved, prices snapshotted, cart cleared. Concurrent checkouts can't oversell. |
| Orders | `PENDING → APPROVED → SHIPPED → DELIVERED`, cancellation with reason and restock. The API tells the UI which transitions the current user is allowed. |
| Invoices | Issued on approval (net-30), voided on cancel, marked paid by admin, overdue flag |
| Multi-tenant | Customers see only their own company's orders and invoices (404 for others) |
| Audit log | Every state change and login attempt, written in the same transaction as the change |
| Dashboard | Orders by status, low/out-of-stock counts, unpaid and overdue invoices |
| Errors | One JSON error shape with field-level validation details |
| Deployment | Dockerfiles for both services, Compose with Postgres healthcheck, migrations run on start |
| UI | Role-aware navigation, order progress rail, confirmation dialogs, toast feedback, loading skeletons, keyboard focus states, responsive down to phone width |

## Quick start

### Option A — Docker Compose

```bash
docker compose up --build
```

- App: http://localhost:8080
- API docs (Swagger): http://localhost:8000/docs

Demo data loads automatically (`SEED_DEMO_DATA=true`).

### Option B — Local development

Prerequisites: Python 3.12+, Node 20+, PostgreSQL 16.

```bash
# 1. Database
createuser -P b2b            # password: b2b
createdb -O b2b b2b_orders
createdb -O b2b b2b_test     # for tests

# 2. Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload          # http://localhost:8000/docs

# 3. Frontend (new terminal)
cd frontend
npm install
npm run dev                            # http://localhost:5173
```

### Demo accounts

All use the password `Password123!`. The login page also has one-click buttons for them.

| Role | Email |
|---|---|
| Admin | admin@arrowdistrib.test |
| Staff | staff@arrowdistrib.test |
| Customer — Cedar Street Cafe | buyer@cedarcafe.test |
| Customer — Northwind Hotels | buyer@northwind.test |

### Try this flow

1. Log in as **Cedar Cafe buyer**, add a few products, place an order.
2. Log in as **Staff**, open the order, approve it (this issues the invoice), then ship it.
3. Log in as **Admin**, mark the invoice paid, then open the **Audit Log**.
4. Log in as **Northwind buyer**. You won't see Cedar's order.

## Tests

```bash
cd backend
pytest            # 27 tests, needs the b2b_test database (or set TEST_DATABASE_URL)
```

The tests run against real PostgreSQL because row locking and CHECK constraints matter here. They include a concurrency test that races two checkouts for the last units of stock.

Frontend: `npm run build` runs a strict TypeScript check. For the browser smoke test, see `scripts/smoke_test.py`.

Results and coverage: [`docs/test-evidence.md`](docs/test-evidence.md).

## API overview

All routes are under `/api/v1`. Full interactive docs are at `/docs`.

| Method | Path | Roles |
|---|---|---|
| POST | `/auth/login` | public |
| GET | `/auth/me` | any |
| GET | `/products`, `/products/{id}`, `/products/categories` | any |
| POST, PATCH | `/products`, `/products/{id}` | staff, admin |
| POST | `/products/{id}/stock-adjustments` | staff, admin |
| GET, POST, PATCH, DELETE | `/cart`, `/cart/items[/{id}]` | customer |
| POST | `/orders` (checkout) | customer |
| GET | `/orders`, `/orders/{id}` | any (customers: own company) |
| POST | `/orders/{id}/status` | per transition rules |
| GET | `/invoices`, `/invoices/{id}` | any (customers: own company) |
| POST | `/invoices/{id}/pay` | admin |
| GET | `/dashboard` | staff, admin |
| GET, POST, PATCH | `/users`, `/companies` | admin (companies list: staff too) |
| GET | `/audit-logs` | admin |

## Configuration

Set via environment variables or `backend/.env`. See `.env.example`.

| Variable | Default |
|---|---|
| `DATABASE_URL` | `postgresql+psycopg://b2b:b2b@localhost:5432/b2b_orders` |
| `JWT_SECRET` | dev placeholder — **change it** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:8080` |
| `TAX_RATE` | `0.20` |
| `INVOICE_DUE_DAYS` | `30` |

## Project documentation

- [Requirements & acceptance criteria](docs/requirements.md)
- [Architecture, data model, state machine](docs/architecture.md)
- [Decision log](docs/decision-log.md)
- [Test & validation evidence](docs/test-evidence.md)
- [Work log](docs/work-log.md)

## Limitations and next steps

- No frontend unit tests (covered by the browser smoke test only).
- JWT in `localStorage`, no refresh tokens, no login rate limiting.
- Flat VAT rate. No customer-specific pricing, credit limits, partial shipments or returns.

Planned for Weeks 2–4: CI (GitHub Actions), frontend unit tests, CSV product import, PDF invoices, login rate limiting, and a before/after performance check on the order list.
