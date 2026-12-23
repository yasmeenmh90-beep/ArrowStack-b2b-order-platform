# Architecture

## Overview

```
 Browser (React + TypeScript SPA)
        │  /api/v1/*  (JSON, Bearer JWT)
        ▼
 nginx ── serves SPA, proxies /api ──►  FastAPI (uvicorn)
                                          │  routers → services → SQLAlchemy ORM
                                          ▼
                                     PostgreSQL 16
                                     (schema via Alembic)
```

In development, Vite's dev server proxies `/api` to `localhost:8000`, so the browser always talks to one origin — same as production behind nginx.

## Backend layout

```
backend/app/
├── main.py            app factory, CORS, router registration, /health
├── core/
│   ├── config.py      settings from env (.env) via pydantic-settings
│   ├── security.py    bcrypt password hashing, JWT encode/decode
│   ├── errors.py      AppError hierarchy + one JSON error format
│   └── ratelimit.py   In-memory sliding-window rate limiter
├── db.py              engine, session factory, get_db dependency
├── models.py          SQLAlchemy 2.0 models and enums
├── schemas.py         Pydantic request/response models (validation lives here)
├── deps.py            get_current_user, require_roles(...)
├── services/
│   ├── orders.py      checkout, status machine, invoicing, restocking
│   ├── pricing.py     Per-line VAT, customer discount, credit position
│   ├── sessions.py    Refresh tokens: issue, rotate with reuse detection, revoke
│   ├── email.py       Console/SMTP email backends + templates
│   ├── product_import.py  CSV validation and all-or-nothing import
│   ├── invoice_pdf.py PDF rendering (fpdf2)
│   └── audit.py       audit.record(...) — joins the caller's transaction
├── routers/           auth, admin (users/companies), products, cart, orders (+invoices, dashboard), audit
└── seed.py            idempotent demo data
```

Routers stay thin: they authorise, load, and delegate. Business rules that touch several tables (checkout, status changes) live in `services/orders.py` so they can be tested and reasoned about in one place.

## Data model

```
companies 1───* users (CUSTOMER only; CHECK constraint)
companies 1───* orders 1───* order_items *───1 products
orders    1───0..1 invoices
users     1───* cart_items *───1 products
users     1───* audit_logs
```

| Table | Notes |
|---|---|
| `companies` | `approval_status` `PENDING / APPROVED / REJECTED` (default `APPROVED`), `reviewed_at`, `rejection_reason` |
| `products` | `sku` unique; `vat_rate` 0–1; CHECK `stock_qty >= 0`, `unit_price >= 0` |
| `refresh_tokens` | SHA-256 hash, family id, expiry, revoked time |
| `cart_items` | unique `(user_id, product_id)` — adding again merges the line |
| `orders` | `order_number` = `ORD-{id:06d}`; status indexed |
| `order_items` | snapshot of sku, name, list price, discount, net unit price, VAT rate, tax, line total |
| `invoices` | one per order (unique `order_id`); `INV-{id:06d}`; `UNPAID / PAID / VOID / REFUND_DUE / REFUNDED` |
| `audit_logs` | actor id + email copy, action, entity, JSON details, timestamp |

Enums are stored as `VARCHAR` (`native_enum=False`, validated by the application), so adding a status needs no `ALTER TYPE`.

## Order state machine

```
            approve (staff/admin) → invoice issued
 PENDING ───────────────────────────────► APPROVED ──ship──► SHIPPED ──deliver──► DELIVERED
    │                                         │
    │ cancel (customer/staff/admin)           │ cancel (staff/admin) → invoice voided, or refund due if paid
    ▼                                         ▼
 CANCELLED ◄──────────────────────────────────┘   (stock returned in both cases)
```

The transition table is a single dict (`TRANSITIONS` in `services/orders.py`) mapping each status to its allowed next statuses and the roles allowed to make each move. The API also returns `allowed_transitions` for the current user, so the UI shows exactly the buttons the backend will accept.

## Concurrency: preventing overselling

Checkout runs in one transaction:

1. Lock the company row, then load the cart. A repeated submit waits here and then finds an empty cart. The lock also protects the credit limit.
2. `SELECT … FROM products WHERE id IN (…) ORDER BY id FOR UPDATE` — row locks in a fixed order so two checkouts can't deadlock.
3. Re-check every line against locked stock. If any line fails, raise before writing anything.
4. Create the order and items, decrement stock, delete the cart, write the audit entry, commit.

A second checkout for the same products waits at step 2, then sees the reduced stock. The database CHECK `stock_qty >= 0` is a second line of defence. `test_concurrent_checkouts_never_oversell` races two threads for the last 5 units and asserts exactly one 201 and one 422.

Status changes lock and re-read the order row before checking the transition, so parallel cancels return stock once and parallel approvals issue one invoice.

## Security

Full details: [`security.md`](security.md). Summary:

- 15-minute access token in memory; rotating refresh token (httpOnly, SameSite=Strict cookie) with reuse detection.
- Rate limits on login, signup and verification emails.

- Passwords hashed with bcrypt; never returned by the API.
- JWT (HS256) with `sub`, `role`, `exp`; secret from env. Every request re-loads the user, so deactivating a user or company takes effect immediately, not when the token expires.
- Same error for unknown email and wrong password (no account enumeration); failed logins are audited.
- Customer data scoped by `company_id` in every query; cross-company access returns 404.
- Signup always creates a `CUSTOMER` in a new `PENDING` company; extra fields such as `role` or `company_id` are ignored. Approval status is checked at login and on every authenticated request.
- Role checks happen on the server (`require_roles`); the React route guards only hide UI.
- CORS restricted to configured origins.

## Error format

All errors share one shape:

```json
{ "error": { "code": "business_rule_violation", "message": "Some cart items cannot be fulfilled",
             "details": [{ "sku": "CUP-PAP-12", "issue": "insufficient stock", "requested": 5, "available": 2 }] } }
```

Codes: `validation_error` (422), `business_rule_violation` (422), `unauthorized` (401), `forbidden` (403), `not_found` (404), `conflict` (409).

## Frontend layout

```
frontend/src/
├── main.tsx           routes + role guards
├── auth.tsx           AuthContext (token, current user, login/logout)
├── api.ts             fetch wrapper, ApiError, error → readable text, money/date formatting
├── types.ts           TypeScript mirrors of API schemas
├── components/        Layout (role-aware sidebar), ui (Badge, ErrorBox, useLoad hook)
└── pages/             Login, Catalog, Cart, Orders, OrderDetail, Invoices, Dashboard,
                       AdminProducts, AdminAccounts, AuditLog
```

No state library: each page loads what it needs with a small `useLoad` hook and reloads after mutations. That's enough at this size and keeps data flow easy to follow.
