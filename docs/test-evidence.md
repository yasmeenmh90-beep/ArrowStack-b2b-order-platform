# Test and validation evidence

## Summary (2026-12-13)

| Check | Result | Raw output |
|---|---|---|
| Backend tests (pytest, PostgreSQL 16, clean virtualenv from `requirements-dev.txt`) | **27 passed** | `evidence/pytest-output.txt` |
| Migrations: upgrade → downgrade → upgrade → `alembic check` | Clean, no model/schema drift | `evidence/migration-check.txt` |
| Frontend: `tsc --noEmit` (strict) + `vite build` | Passes | — |
| Browser smoke test (Playwright, Chromium) | Full flow passes, no console errors | `screenshots/` |
| `docker compose config` | Valid | — |
| `docker compose up` | **Not yet run** — no Docker daemon in the environment used | — |

## What the tests cover

**Auth & roles** (`test_auth_and_roles.py`, 10 tests)
Login success; identical response for wrong password vs unknown email; malformed email rejected; `.test` demo accounts accepted (regression); missing / invalid / expired token; deactivated user locked out immediately; role matrix across admin-only, staff/admin and customer-only endpoints; customer must have a company; duplicate email → 409; admin can't deactivate themself.

**Products & cart** (`test_products_and_cart.py`, 8 tests)
Customers see only active products, with computed stock status; staff can include inactive; structured field-level validation errors; SKU uppercased and unique; stock adjustment can't go negative and is audited with actor and before/after; cart merges repeat adds and enforces stock; inactive product and zero quantity rejected; users can't touch each other's cart lines.

**Orders & invoices** (`test_orders_and_invoices.py`, 9 tests)
Empty cart rejected; checkout totals (subtotal + 20% VAT), stock reservation, cart cleared, price snapshot survives a later price change; checkout fails with no side effects if stock fell after carting; full lifecycle with invoice issue, illegal jump rejected, admin-only payment, double payment rejected, audit trail present; cancellation needs a reason, restocks and voids the invoice; customer can cancel own pending order but not an approved one; tenant isolation for orders, invoices and status changes; **two concurrent checkouts for the last 5 units → exactly one succeeds, stock ends at 0**; dashboard counts.

## Browser smoke test

Script: `scripts/smoke_test.py`. Steps and observed results:

1. Customer (Cedar Street Cafe) logs in, sees 10 products with stock badges, adds 4 × Arabica and 1 × Espresso Blend, adds an order note, places order → `ORD-000001`, €114.00 incl. VAT.
2. Staff logs in, approves (invoice `INV-000001` issued), ships, sees "Mark delivered" as the only next action.
3. Admin marks the invoice paid; audit log shows login, order.placed, invoice.issued, two status changes and invoice.paid with actors.
4. Customer from another company opens `/admin/audit` → redirected to catalog; opens Cedar's order URL → "Order not found".
5. Browser console: no errors.

## Bug found during validation

| Found by | Symptom | Cause | Fix |
|---|---|---|---|
| Browser smoke test | Seeded demo users couldn't log in: "value is not a valid email address… special-use or reserved name" | `EmailStr` on the login request rejects reserved TLDs like `.test`. API tests used `.io` addresses so didn't catch it. | Login now accepts a plain, pattern-checked string (D-11). Regression test `test_login_accepts_reserved_tld_used_by_demo_seed`. |

## Known limitations

- Docker images not yet built and run end-to-end (see table above).
- No frontend unit tests yet; frontend is covered by the browser smoke test only.
- Stock adjustment, price edit and cancellation reason use browser `prompt()` dialogs — functional but basic UX.
- JWT is stored in `localStorage`; no refresh tokens. Acceptable for a demo, but an httpOnly cookie would be safer in production.
- No rate limiting on login.
- Single flat VAT rate; no per-customer pricing or credit limits.
