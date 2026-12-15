# B2B Order Management Platform

[![CI](https://github.com/yasmeenmh90-beep/ArrowStack-b2b-order-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/yasmeenmh90-beep/ArrowStack-b2b-order-platform/actions/workflows/ci.yml)

A multi-role ordering system for a simulated wholesale distributor (**ArrowDistrib**). Businesses apply for a trade account, and once approved they browse a live catalog and place orders. Distributor staff approve and ship orders. Admins review applications and manage accounts, invoices and the audit trail.

Arrowstack Full Stack Development Internship · Project 1

**Stack:** FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL 16 · JWT · React 19 + TypeScript (Vite) · Docker Compose

| Operations overview | Order detail |
|---|---|
| ![Overview](docs/screenshots/05-dashboard.png) | ![Order](docs/screenshots/06-order-staff.png) |
| **Trade account signup** | **Application review** |
| ![Signup](docs/screenshots/12-signup.png) | ![Applications](docs/screenshots/14-applications.png) |

## Features

| Area | What's implemented |
|---|---|
| Roles | `ADMIN`, `STAFF`, `CUSTOMER` enforced on every API route. The UI shows only what each role can use. |
| Signup & approval | Businesses apply for a trade account (always as `CUSTOMER`, role can't be chosen), confirm their email, then wait for an admin to approve or reject with a reason. Applicants are emailed at each step; admins are emailed when an application is ready. |
| Pricing & credit | VAT rate per product (e.g. 5.5% food, 20% standard), negotiated discount per customer, optional credit limit enforced at checkout (unpaid invoices + pending orders). Order lines snapshot list price, discount, VAT rate and tax. |
| Sessions & limits | 15-minute access token kept in memory; rotating refresh token in an httpOnly cookie with reuse detection; rate limits on login, signup and verification emails. See [`docs/security.md`](docs/security.md). |
| Bulk import & PDFs | CSV product import with a dry-run validation report (all-or-nothing); invoice PDF download with VAT broken down by rate. |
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
| UI | Enterprise-style layout: sidebar, top bar with breadcrumbs, order search (press `/`) and user menu; dense tables with paging; order progress stepper; confirmation dialogs; toasts; loading skeletons; keyboard focus states; responsive down to phone width |

## Quick start

### Option A — Docker Compose

```bash
docker compose up --build
```

- App: http://localhost:8080
- API docs (Swagger): http://localhost:8000/docs
- Emails sent by the app (Mailpit): http://localhost:8025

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
| Applicant — Harbour Bakery (email confirmed, pending approval) | owner@harbourbakery.test |

Cedar Street Cafe has a 5% discount and a €5,000 credit limit; Northwind Hotels has 10% and no limit.

### Try this flow

1. Click **Apply for a trade account** on the login page and submit an application. Open **Mailpit** (http://localhost:8025) and click the confirmation link.
2. Log in as **Admin**. The overview shows the pending applications. Approve yours (the applicant gets an email) and reject Harbour Bakery with a reason.
3. Sign in as your new account, or as **Cedar Cafe buyer**, add a few products and place an order.
4. Log in as **Staff**, open the order, approve it (this issues the invoice), then ship it.
5. Log in as **Admin**, record the payment, then open the **Audit log**.
6. Log in as **Northwind buyer**. You won't see Cedar's order.

## Tests

```bash
cd backend
pytest            # 62 tests, needs the b2b_test database (or set TEST_DATABASE_URL)
```

The tests run against real PostgreSQL because row locking and CHECK constraints matter here. They include a concurrency test that races two checkouts for the last units of stock.

Frontend: `npm test` runs 17 unit tests (Vitest + Testing Library); `npm run build` runs a strict TypeScript check. For the browser smoke test, see `scripts/smoke_test.py`.

Performance: `scripts/perf_benchmark.py` loads 10,000 orders and times the main endpoints. Results: [`docs/performance.md`](docs/performance.md).

### Continuous integration

Every push to `main` and every pull request runs `.github/workflows/ci.yml`:

| Job | What it checks |
|---|---|
| Backend | Migrations upgrade, match the models (`alembic check`), roll back and re-apply; seed runs twice without errors; all 62 pytest tests against PostgreSQL 16 |
| Frontend | `npm ci`, 17 unit tests, strict TypeScript check, production build |
| End-to-end | Starts the API and frontend, then runs the Playwright browser flow: signup → email confirmation → approve/reject → discounted order with credit check → approve → ship → CSV import → payment → invoice PDF → tenant isolation. Fails on any browser console error. Screenshots are uploaded as a build artifact. |

Results and coverage: [`docs/test-evidence.md`](docs/test-evidence.md).

## API overview

All routes are under `/api/v1`. Full interactive docs are at `/docs`.

| Method | Path | Roles |
|---|---|---|
| POST | `/auth/register` | public (creates a pending trade account, sends confirmation email) |
| POST | `/auth/verify-email`, `/auth/resend-verification` | public |
| POST | `/auth/login` | public (sets refresh cookie) |
| POST | `/auth/refresh`, `/auth/logout` | refresh cookie |
| GET | `/auth/me` | any |
| GET | `/products`, `/products/{id}`, `/products/categories` | any |
| POST, PATCH | `/products`, `/products/{id}` | staff, admin |
| POST | `/products/{id}/stock-adjustments` | staff, admin |
| POST, GET | `/products/import?dry_run=`, `/products/import/template` | staff, admin |
| GET, POST, PATCH, DELETE | `/cart`, `/cart/items[/{id}]` | customer |
| POST | `/orders` (checkout) | customer |
| GET | `/orders`, `/orders/{id}` | any (customers: own company) |
| POST | `/orders/{id}/status` | per transition rules |
| GET | `/invoices` (paginated), `/invoices/summary`, `/invoices/{id}`, `/invoices/{id}/pdf` | any (customers: own company) |
| POST | `/invoices/{id}/pay` | admin |
| GET | `/dashboard` | staff, admin |
| GET, POST, PATCH | `/users`, `/companies` | admin (companies list: staff too) |
| POST | `/companies/{id}/approve`, `/companies/{id}/reject` | admin |
| GET | `/audit-logs` | admin |

## Configuration

Set via environment variables or `backend/.env`. See `.env.example`.

| Variable | Default |
|---|---|
| `DATABASE_URL` | `postgresql+psycopg://b2b:b2b@localhost:5432/b2b_orders` |
| `JWT_SECRET` | dev placeholder — **change it** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `15` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `7` |
| `COOKIE_SECURE` | `false` (set `true` behind HTTPS) |
| `EMAIL_BACKEND` | `console` (Docker: `smtp` to Mailpit) |
| `APP_URL` | used in email links |
| `RATE_LIMIT_ENABLED` | `true` |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:8080` |
| `INVOICE_DUE_DAYS` | `30` |

## Project documentation

- [Requirements & acceptance criteria](docs/requirements.md)
- [Architecture, data model, state machine](docs/architecture.md)
- [Decision log](docs/decision-log.md)
- [Test & validation evidence](docs/test-evidence.md)
- [Work log](docs/work-log.md)

## Limitations and next steps

- **Partial shipments and returns** are not supported: an order ships and is invoiced as a whole.
- Rate limiting is in-memory per API process (correct for the single-process Docker setup; would need Redis with several workers).
- No password reset or MFA yet. The email and purpose-token infrastructure is in place for reset.
- No HTTPS in the local setup; set `COOKIE_SECURE=true` when deploying behind TLS.
- Deep paging uses `OFFSET`; keyset pagination would be needed beyond a few hundred thousand orders (see `docs/performance.md`).

Possible next steps: partial shipments and returns (credit notes), password reset, keyset pagination, deployment to a public URL.
