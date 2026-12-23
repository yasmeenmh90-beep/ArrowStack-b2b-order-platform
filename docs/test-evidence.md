# Test and validation evidence

## Summary (updated 2026-12-23)

| Check | Result | Raw output |
|---|---|---|
| Backend tests (pytest, PostgreSQL 16, clean virtualenv from `requirements-dev.txt`) | **80 passed** | `evidence/pytest-output.txt` |
| Migrations 0001–0006: upgrade → `alembic check` → downgrade → upgrade | Clean, no model/schema drift. Backfills tested on legacy rows: 0002 (companies → approved), 0004 (order lines → list price + 20% VAT), 0006 (existing users → email verified). | `evidence/migration-check.txt` |
| Frontend unit tests (Vitest + Testing Library) | **67 passed** | `evidence/vitest-output.txt` |
| Frontend: `tsc --noEmit` (strict) + `vite build` | Passes | — |
| Performance at 10,000 orders | Invoice list 325 ms → 7.5 ms | `performance.md`, `evidence/perf-results.json` |
| Browser smoke test (Playwright, Chromium) | Full flow passes, no console errors | `evidence/e2e-smoke.txt`, `screenshots/` |
| `docker compose config` | Valid | — |
| GitHub Actions CI (`.github/workflows/ci.yml`) | Three jobs: backend, frontend and end-to-end, on every push. | CI badge in the README, Actions tab |
| `docker compose up` | Runs on macOS with Docker Desktop (first verified 2026-12-14, rebuilt 2026-12-23): all containers start, app served on :8080 | — |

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

**Orders & invoices** (`test_orders_and_invoices.py`, 16 tests)
Empty cart rejected; checkout totals (subtotal + 20% VAT), stock reservation, cart cleared, price snapshot survives a later price change; checkout fails with no side effects if stock fell after carting; full lifecycle with invoice issue, illegal jump rejected, admin-only payment, double payment rejected, audit trail present; cancellation needs a reason, restocks and voids the invoice; customer can cancel own pending order but not an approved one; tenant isolation for orders, invoices and status changes; **two concurrent checkouts for the last 5 units → exactly one succeeds, stock ends at 0**; one cart submitted four times at once → one order; parallel cancels restock once; parallel approvals issue one invoice; cancelling a paid order makes a refund due, which an admin records once; dashboard counts.

**Hardening** (`test_hardening.py`, 12 cases)
`null` for a required field is a 422 on products, companies and users; optional fields can still be cleared; production refuses a guessable signing key and accepts a random one.

## Browser smoke test

Script: `scripts/smoke_test.py` (updated 2026-12-14 for signup and the enterprise UI). Steps and observed results:

0. A new business applies via the signup page; signing in shows "Application under review". Admin sees "2 trade account applications" on the overview, approves the new one and rejects Harbour Bakery with a reason. The approved buyer can then sign in and lands on the catalog; the rejected applicant sees the reason.

1. Customer (Cedar Street Cafe) logs in, sees 10 products with stock badges, uses the quantity stepper to add 4 × Arabica and 1 × Green Tea, sidebar cart count shows 5, adds an order note, places order → `ORD-000001`, €80.95 incl. VAT after the 5% discount.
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

## Bugs found by frontend review

Review of `frontend/src` on 2026-12-18. Numbers are the review's finding numbers. "Browser" means the fix was checked in Chrome against the real API.

| # | Symptom | Fix | Checked by |
|---|---|---|---|
| 1 | Typing 25 over a cart quantity of 4 could save 45; the box couldn't be cleared | Local draft, saved on blur or Enter | `cart.test.tsx`, browser |
| 2 | An order could be placed while a quantity change was still saving, with the old quantity | Checkout is blocked until the cart is saved; changes run one at a time | `cart.test.tsx`, browser |
| 3 | Two tabs refreshing at once signed the user out (seen as refresh-token reuse) | Refreshes share a cross-tab lock (`navigator.locks`) | `api.test.ts`, browser |
| 4 | A slow reply to an earlier search replaced newer results | `useLoad` ignores stale replies | `useLoad.test.tsx` |
| 5 | A 429, 503 or network error during refresh signed the user out | Only a 401 signs out; other failures show a retryable error | `api.test.ts`, `guards.test.tsx` |
| 6 | If sign-out failed, a reload signed the user back in | Session is kept, with an error and a Retry button | `layout.test.tsx`, browser |
| 7 | The status filter stuck after clicking "Orders" or using global search; repeating a search did nothing | Filters live in the URL | `filters.test.tsx`, browser |
| 8, 20, 21 | On phones: filters cut off, order totals out of line, squashed chart labels | Scrollable filters, corrected columns, chart drawn at its real width | Browser (390 px) |
| 9 | Valid credit terms such as €2,750 or 7.25% were rejected by the form | Step of 0.01 | Browser |
| 10, 11, 16, 17 | Some signup, resend, dashboard and download errors were hidden or misleading | Every error is shown, with a retry where it helps | `auth-pages.test.tsx`, `dashboard.test.tsx`, `api.test.ts` |
| 12, 13 | Dialogs had no name, lost keyboard focus, and closed when a text selection was dragged outside | Named by title; focus managed; closes only if the press began on the backdrop | `modal.test.tsx`, browser |
| 14, 22 | The hidden mobile menu took keyboard focus; Escape didn't close menus | Hidden when closed; Escape closes both menus | `layout.test.tsx`, browser |
| 15 | "View invoice" didn't find invoices beyond the first page | The linked invoice is fetched and shown first | `invoices.test.tsx` |
| 18 | Invoice dates were a day early west of UTC | Dates formatted in UTC | `api.test.ts`, browser |
| 19 | The applications badge stayed after a review | Refreshed after each decision | `accounts.test.tsx`, browser |

## Known limitations

- Rate limiting is per process (see `security.md`).
- Partial shipments and returns are not implemented.
- A refund is recorded as a status change only; no money moves and there is no credit-note document.

## Bugs found by the pre-submission review (2026-12-22)

| Symptom | Cause | Fix | Test |
|---|---|---|---|
| The same cart submitted several times at once created several orders | The cart was read before the company row was locked | Lock first, then read the cart | `test_double_checkout_of_one_cart_creates_one_order` |
| Simultaneous cancels returned the stock more than once; simultaneous approvals gave a 500 | The order row wasn't locked before its status was checked | Lock and re-read the order | `test_simultaneous_cancels_restock_only_once`, `test_simultaneous_approvals_issue_one_invoice` |
| Cancelling a paid order left its invoice as paid | Only unpaid invoices were handled | New `REFUND_DUE` and `REFUNDED` states | `test_cancelling_a_paid_order_makes_a_refund_due` |
| `null` for a required field in a PATCH gave a 500 | Update schemas accepted `null` | Rejected with a 422 | `test_hardening.py` |
| The signing key had a public default | Fallback value in `docker-compose.yml` | Required, and checked at start-up | `test_hardening.py` |
| Per-IP limits could be dodged with a fake `X-Forwarded-For` | nginx appended to the client's header | nginx overwrites it | Manual check through nginx |
