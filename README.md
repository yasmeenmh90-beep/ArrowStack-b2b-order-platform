<div align="center">

# B2B Order Management Platform

**Wholesale ordering for cafés, hotels and restaurants: from trade-account signup to invoice.**

[![CI](https://github.com/yasmeenmh90-beep/ArrowStack-b2b-order-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/yasmeenmh90-beep/ArrowStack-b2b-order-platform/actions/workflows/ci.yml)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker_Compose-2496ED?logo=docker&logoColor=white)

<sub>Arrowstack Full Stack Development Internship · Project 1 · All companies, products and orders are simulated</sub>

[Run it](#run-it) · [Screenshots](#screenshots) · [Slides (PDF)](docs/presentation.pdf) · [Demo script](docs/presentation.md) · [Documentation](#documentation)

<img src="docs/screenshots/05-dashboard.png" alt="Operations overview" width="900">

</div>

## What it does

**ArrowDistrib** is a simulated distributor of café supplies. Before, its customers ordered by phone and email, stock was checked by hand, and invoices were typed up afterwards. This platform replaces that with three connected workspaces:

| Who | What they can do |
|---|---|
| **Customer (buyer)** | Apply for a trade account, browse the catalog at their negotiated prices, order within their credit limit, track orders, download invoice PDFs |
| **Staff (operations)** | Approve, ship and deliver orders, manage stock (every change needs a reason), bulk-import products from CSV |
| **Admin** | Review trade-account applications, set each customer's discount and credit limit, record payments and refunds, read the full audit log |

## Highlights

- **Never oversells.** Checkout locks the product rows and reserves stock in one transaction. Tests race two customers for the last 5 units, and one customer submitting the same cart several times: exactly one order succeeds.
- **Refunds are not forgotten.** Cancelling a paid order returns the stock and marks the invoice *Refund due* until an admin records the refund.
- **Real pricing rules.** VAT per product (5.5% food, 20% standard), a discount per customer, and a credit limit checked at checkout. Order lines keep a snapshot of the price, so later catalog changes never alter past orders or invoices.
- **Secure sign-in.** A 15-minute access token held in memory only, plus a rotating refresh token in an httpOnly cookie with reuse detection. Rate limits on login and signup, and no default signing key. Other companies' data returns 404. → [security notes](docs/security.md)
- **Measured performance.** At 10,000 orders the invoice list took **325 ms and returned 1.9 MB**. After pagination and query-matching indexes: **7.5 ms and 6.5 KB**. → [before/after report](docs/performance.md)
- **Full audit trail.** Every state change and failed sign-in is logged in the same database transaction as the change itself.
- **Tested end to end.** 80 backend tests on real PostgreSQL, 67 frontend tests, and a Playwright browser test of the whole journey, all running in CI on every push.

## Screenshots

| Customer catalog (discounted prices) | Cart with VAT per line and credit check |
|---|---|
| ![Catalog](docs/screenshots/02-catalog.png) | ![Cart](docs/screenshots/03-cart.png) |
| **Order progress** | **Trade-account application review** |
| ![Order](docs/screenshots/06-order-staff.png) | ![Applications](docs/screenshots/14-applications.png) |
| **CSV import with row-level errors** | **Audit log** |
| ![Import](docs/screenshots/15-import-errors.png) | ![Audit log](docs/screenshots/09-audit-log.png) |
| **Refund due after cancelling a paid order** | **Stock adjustment with a reason** |
| ![Refund due](docs/screenshots/16-refund-due.png) | ![Stock adjustment](docs/screenshots/07a-stock-modal.png) |

## How it works

```mermaid
flowchart LR
    B[Browser<br/>React + TypeScript] -->|/api/v1, JWT| N[nginx]
    N --> A[FastAPI<br/>routers → services]
    A --> P[(PostgreSQL 16<br/>Alembic migrations)]
    A -->|SMTP| M[Mailpit<br/>local inbox]
```

```mermaid
stateDiagram-v2
    [*] --> PENDING: customer places order<br/>(stock reserved)
    PENDING --> APPROVED: staff approves<br/>(invoice issued, net 30)
    APPROVED --> SHIPPED
    SHIPPED --> DELIVERED
    PENDING --> CANCELLED: customer or staff
    APPROVED --> CANCELLED: staff<br/>(stock returned, invoice voided<br/>or refund due if already paid)
```

New businesses follow their own path: **apply → confirm email → admin approves or rejects (with a reason) → sign in**. They're emailed at each step.

More detail: [architecture and data model](docs/architecture.md) · [decision log](docs/decision-log.md) (27 decisions with trade-offs)

## Run it

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
git clone https://github.com/yasmeenmh90-beep/ArrowStack-b2b-order-platform.git
cd ArrowStack-b2b-order-platform
```

Create a `.env` file with a signing key (required; the app won't start without it):

```bash
echo "JWT_SECRET=$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')" > .env
```

```bash
docker compose up -d --build
```

| Open | For |
|---|---|
| http://localhost:8080 | The app |
| http://localhost:8025 | Emails the app sends (Mailpit) |
| http://localhost:8000/docs | Interactive API docs |

Migrations and demo data run automatically, and the services restart by themselves whenever Docker starts. Stop with `docker compose down`, or reset all data with `docker compose down -v`.

### Demo accounts

Password for all: `Password123!`. The login page also has one-click buttons for them.

| Role | Email | Notes |
|---|---|---|
| Admin | admin@arrowdistrib.test | |
| Staff | staff@arrowdistrib.test | |
| Customer | buyer@cedarcafe.test | Cedar Street Cafe: 5% discount, €5,000 credit limit |
| Customer | buyer@northwind.test | Northwind Hotels: 10% discount, no limit |
| Applicant | owner@harbourbakery.test | Harbour Bakery: waiting for approval |

### Configuration

| Variable | Default | Effect |
|---|---|---|
| `JWT_SECRET` | none (required) | Signs access tokens. In Docker the API refuses to start with a placeholder or anything under 32 characters. |
| `API_PORT` | `8000` | Port for the API docs on your machine. Change it in `.env` if 8000 is already in use. The app itself stays on 8080. |
| `VITE_SHOW_DEMO_ACCOUNTS` | `true` | Shows the one-click demo accounts on the sign-in page. Set to `false` to leave them out of the frontend. It is read at build time, so rebuild after changing it: `VITE_SHOW_DEMO_ACCOUNTS=false docker compose up --build`. |

### Try this

1. **Apply for a trade account** from the login page, then open Mailpit and click the confirmation link.
2. Sign in as **Admin** → *Customers & users → Applications* → approve it and set a discount and credit limit.
3. Sign in as your new account, order something, and try going over the credit limit.
4. Sign in as **Staff** → approve and ship the order → download the invoice PDF.
5. Sign in as **Admin** → record the payment. Then place, approve and pay for a second order and cancel it: its invoice becomes *Refund due*.
6. Sign in as **Northwind** and paste the URL of another company's order: *Order not found*.

<details>
<summary><b>Run without Docker (local development)</b></summary>

Needs Python 3.12+, Node 20+ and PostgreSQL 16.

```bash
# Database
createuser -P b2b                 # password: b2b
createdb -O b2b b2b_orders
createdb -O b2b b2b_test          # for tests

# Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head && python -m app.seed
uvicorn app.main:app --reload     # http://localhost:8000/docs

# Frontend (second terminal)
cd frontend
npm install && npm run dev        # http://localhost:5173
```

In local mode, emails are printed in the backend terminal instead of being sent.
</details>

## Testing

```bash
cd backend && pytest        # 80 tests against PostgreSQL
cd frontend && npm test     # 67 unit tests (Vitest + Testing Library)
```

CI ([`ci.yml`](.github/workflows/ci.yml)) runs three jobs on every push:

| Job | Checks |
|---|---|
| Backend | Migrations apply, match the models and roll back cleanly; seed is repeatable; 80 tests |
| Frontend | Unit tests, strict TypeScript check, production build |
| End-to-end | Real browser: signup → email confirmation → approval → discounted order and credit check → ship → CSV import → payment → PDF → data isolation. Fails on any console error. |

Highlights from the test suite: concurrent-checkout, double-submit and parallel-cancel races, refresh-token reuse detection, the credit limit freeing up after payment, all-or-nothing CSV import, and company isolation on every endpoint. The tests also caught real bugs along the way; they're listed in [test evidence](docs/test-evidence.md).

## Tech stack

| Layer | Choices |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, PyJWT, bcrypt, fpdf2 |
| Frontend | React 19, TypeScript (strict), Vite, React Router; no UI library, hand-written CSS |
| Data | PostgreSQL 16 (row locks, CHECK constraints, trigram index) |
| Infra | Docker Compose (Postgres, API, nginx, Mailpit), GitHub Actions |
| Testing | pytest, Vitest, Testing Library, Playwright |

<details>
<summary><b>Project structure</b></summary>

```
backend/
  app/
    core/        config, security (JWT, bcrypt), errors, rate limiter
    routers/     auth, admin, products, cart, orders + invoices, audit
    services/    orders (checkout, state machine), pricing, sessions,
                 email, product_import, invoice_pdf, audit
    models.py    SQLAlchemy models    schemas.py   Pydantic schemas
  alembic/       6 migrations (with data backfills)
  tests/         80 tests
frontend/
  src/pages/     one file per screen
  src/components/ layout, UI primitives, icons
  src/__tests__/ 67 unit tests
scripts/         smoke_test.py (Playwright), perf_benchmark.py
docs/            requirements, architecture, decisions, security,
                 performance, test evidence, work log, screenshots
```
</details>

## Documentation

| Document | Contents |
|---|---|
| [Requirements](docs/requirements.md) | Stakeholders, scope, 16 business rules, 23 acceptance criteria mapped to tests |
| [Architecture](docs/architecture.md) | Components, data model, order state machine, concurrency |
| [Decision log](docs/decision-log.md) | Why FastAPI over NestJS, why reserve stock at checkout, why tokens in memory, and more |
| [Security](docs/security.md) | Sessions, rate limits, onboarding, what's deliberately out of scope |
| [Performance](docs/performance.md) | 10,000-order benchmark, query plans, honest reading of the numbers |
| [Test evidence](docs/test-evidence.md) | What each test covers, raw outputs, bugs found |
| [Work log](docs/work-log.md) | Dated progress |
| [Slides (PDF)](docs/presentation.pdf) | Project presentation |
| [Presentation guide](docs/presentation.md) | Demo script and viva answers |

## Limitations

Being upfront about what isn't built yet:

- **Partial shipments and returns:** an order ships and is invoiced as a whole.
- **Refunds are recorded, not paid out:** no real money moves, and there is no credit-note document.
- **Password reset and MFA:** the email infrastructure is ready for reset; it isn't built yet.
- **Rate limiting is per process:** correct for this single-process setup, but would need Redis with several servers.
- **No HTTPS locally:** set `COOKIE_SECURE=true` when deploying behind TLS.

## Author

Built by **Yasmeen Azmat Ali** as Project 1 of the Arrowstack Full Stack Development Internship · [GitHub](https://github.com/yasmeenmh90-beep)
