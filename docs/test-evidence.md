# Test and validation evidence

## Summary (updated 2026-12-15)

| Check | Result | Raw output |
|---|---|---|
| Backend tests (pytest, PostgreSQL 16, clean virtualenv from `requirements-dev.txt`) | **64 passed** | `evidence/pytest-output.txt` |
| Migrations 0001–0006: upgrade → `alembic check` → downgrade → upgrade | Clean, no model/schema drift. Backfills tested on legacy rows: 0002 (companies → approved), 0004 (order lines → list price + 20% VAT), 0006 (existing users → email verified). | `evidence/migration-check.txt` |
| Frontend unit tests (Vitest + Testing Library) | **17 passed** | `evidence/vitest-output.txt` |
| Frontend: `tsc --noEmit` (strict) + `vite build` | Passes | — |
| Performance at 10,000 orders | Invoice list 325 ms → 7.5 ms | `performance.md`, `evidence/perf-results.json` |
| Browser smoke test (Playwright, Chromium) | Full flow passes, no console errors | `screenshots/` |
| `docker compose config` | Valid | — |
| GitHub Actions CI (`.github/workflows/ci.yml`) | All three jobs (backend, frontend, end-to-end) run locally with the exact CI commands on 2026-12-15: pass. First run on GitHub pending the initial push. | Actions tab once pushed |
| `docker compose up` | Runs on macOS with Docker Desktop (verified 2026-12-14): all three containers start, app served on :8080 | Screen recording |

## What the tests cover

**Auth & roles** (`test_auth_and_roles.py`, 10 tests)
Login success; identical response for wrong password vs unknown email; malformed email rejected; `.test` demo accounts accepted (regression); missing / invalid / expired token; deactivated user locked out immediately; role matrix across admin-only, staff/admin and customer-only endpoints; customer must have a company; duplicate email → 409; admin can't deactivate themself.

**Products & cart** (`test_products_and_cart.py`, 8 tests)
Customers see only active products, with computed stock status; staff can include inactive; structured field-level validation errors; SKU uppercased and unique; stock adjustment can't go negative and is audited with actor and before/after; cart merges repeat adds and enforces stock; inactive product and zero quantity rejected; users can't touch each other's cart lines.

**Signup, email verification & approval** (`test_registration.py`, 14 tests)
Application creates a pending buyer and returns no token; pending account can't sign in (`account_pending`); wrong password on a pending account still gives the generic 401; `role`/`company_id` in the request are ignored; duplicate email and duplicate company (case-insensitive) → 409 with the field; weak password and invalid email → 422; admin approval lets the buyer sign in and add to cart; staff can't approve; an application can't be reviewed twice; rejection requires a reason, blocks sign-in and returns the reason; existing customers unaffected.

**Pricing & credit** (`test_pricing.py`, 5 tests)
Per-product VAT summed per line; customer discount shown in catalog (`your_price`), cart and order snapshot, while other customers still pay list price; credit limit blocks checkout with amounts in the error, counts pending orders and unpaid invoices, and frees up after payment; discount and VAT validation; staff can't change terms.

**Sessions & rate limits** (`test_sessions_and_limits.py`, 10 tests)
httpOnly + SameSite=Strict cookie scoped to `/api/v1/auth`; 15-minute access token; refresh rotates; reusing a rotated token revokes the whole session; logout revokes; deactivated user can't refresh; expired access token recovers via refresh; 5 failed logins lock that account (429 + Retry-After) without affecting others; success resets the counter; signups limited per IP.

**CSV import & PDF** (`test_import_and_pdf.py`, 5 tests)
Dry run writes nothing; import creates and updates but never changes existing stock; any invalid row (bad SKU, negative price, duplicate) means nothing is written, with row numbers; header checks; Excel BOM tolerated; customers can't import; PDF is a real PDF, downloadable by the owning company and staff, 404 for other companies.

**Orders & invoices** (`test_orders_and_invoices.py`, 10 tests)
Empty cart rejected; checkout totals (subtotal + 20% VAT), stock reservation, cart cleared, price snapshot survives a later price change; checkout fails with no side effects if stock fell after carting; full lifecycle with invoice issue, illegal jump rejected, admin-only payment, double payment rejected, audit trail present; cancellation needs a reason, restocks and voids the invoice; customer can cancel own pending order but not an approved one; tenant isolation for orders, invoices and status changes; **two concurrent checkouts for the last 5 units → exactly one succeeds, stock ends at 0**; dashboard counts.

## Browser smoke test

Script: `scripts/smoke_test.py` (updated 2026-12-14 for signup and the enterprise UI). Steps and observed results:

0. A new business applies via the signup page; signing in shows "Application under review". Admin sees "2 trade account applications" on the overview, approves the new one and rejects Harbour Bakery with a reason. The approved buyer can then sign in and lands on the catalog; the rejected applicant sees the reason.

1. Customer (Cedar Street Cafe) logs in, sees 10 products with stock badges, uses the quantity stepper to add 4 × Arabica and 1 × Green Tea, sidebar cart count shows 5, adds an order note, places order → `ORD-000001`, €96.90 incl. VAT.
2. Staff logs in, approves via confirmation dialog (invoice `INV-000001` issued), ships, sees "Mark as delivered" as the only next action. Adjusts Cup Lids stock +20 with a reason via the stock dialog.
3. Admin records the payment; audit log shows sign-ins, order placed, invoice issued, two status changes, stock adjustment and payment, each with actor and readable details.
4. Customer from another company opens `/admin/audit` → redirected to catalog; opens Cedar's order URL → "Order not found".
5. Mobile (390 px wide): dashboard renders with collapsible menu.
6. Browser console: no errors.

## Bugs found during validation

| Found by | Symptom | Cause | Fix |
|---|---|---|---|
| `test_orders_and_invoices.py` | Today's orders missing from the 14-day chart in the evening (UTC+4) | Server's local date compared with UTC order dates | Both sides use the UTC date |
| `test_pricing.py` | Credit-limit error returned 500 instead of 422 | Error details containing `Decimal` amounts weren't JSON-serialisable | Error handler encodes details with `jsonable_encoder` (Decimals as strings, matching the rest of the API) |
| `test_pricing.py` | PATCH responses echoed `7.5` instead of the stored `7.50` | Response built from the request values before reload | `db.refresh()` after commit in product and company updates |
| Benchmark | Invoice list took 325 ms and returned 1.9 MB at 10k orders | No pagination | Paginated + summary endpoint (D-17) |
| Browser smoke test | Seeded demo users couldn't log in: "value is not a valid email address… special-use or reserved name" | `EmailStr` on the login request rejects reserved TLDs like `.test`. API tests used `.io` addresses so didn't catch it. | Login now accepts a plain, pattern-checked string (D-11). Regression test `test_login_accepts_reserved_tld_used_by_demo_seed`. |

## Known limitations

- Rate limiting is per process (see `security.md`).
- Partial shipments and returns are not implemented.
- Single flat VAT rate; no per-customer pricing or credit limits.
