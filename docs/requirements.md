# Requirements — B2B Order Management Platform

Arrowstack Full Stack Development Internship · Project 1 (Foundation / Core Industry Task)

## 1. Scenario

**ArrowDistrib** is a simulated wholesale distributor of café and hospitality supplies (coffee, dairy alternatives, packaging, cleaning). Its client businesses — cafés, hotels, small restaurants — currently order by phone and email. Orders get lost, stock levels are checked by hand, and invoices are typed up after the fact.

The platform replaces that with a self-service ordering portal for clients and an operations back office for the distributor.

All data is simulated. No real companies, customers or payment systems are involved.

## 2. Stakeholders and roles

| Role | Who | What they need |
|---|---|---|
| `CUSTOMER` | Buyer at a client business (e.g. café manager) | Browse the live catalog, see stock, place orders, track status, see their company's invoices |
| `STAFF` | Distributor operations / warehouse | Approve, ship and deliver orders; manage products and stock; see low-stock alerts |
| `ADMIN` | Distributor owner / finance | Everything staff can do, plus user and company accounts, marking invoices paid, and the audit log |

**Primary stakeholder:** the distributor's operations lead.
**Decision enabled:** which orders to approve and ship today, and which products to reorder.
**Measurable benefit (target, simulated):** zero orders accepted for stock that doesn't exist; every order and invoice change traceable to a named user.

## 3. Scope

### In scope (v1)
- JWT login, three roles, role-based API and UI access
- Self-service trade-account application with email verification and admin approval (added Week 2)
- Per-product VAT, per-customer discount and credit limit; CSV product import; invoice PDFs; refresh-token sessions and rate limiting (added Week 3)
- Client companies with one or more customer users; data isolated per company
- Product catalog with SKU, category, price, stock quantity, low-stock threshold
- Per-user cart with live stock checks
- Checkout that reserves stock atomically
- Order lifecycle: `PENDING → APPROVED → SHIPPED → DELIVERED`, with cancellation
- Invoice issued automatically on approval (net-30), voided on cancellation (or marked refund due if already paid), payments and refunds recorded by an admin
- Audit log of every state change and login attempt
- Operations dashboard (orders by status, low/out-of-stock, unpaid and overdue invoices)
- PostgreSQL with Alembic migrations, Docker Compose deployment

### Out of scope (v1)
- Real payments and refunds (both are recorded, no money moves)
- Order-status emails (only account emails are sent: confirmation, new application, approval, rejection)
- Customer-specific price lists per product (a single discount % per customer is supported)
- Partial shipments, back-orders, returns
- Multi-warehouse stock
- Password reset and MFA

## 4. Inputs and outputs

| Input | Output |
|---|---|
| Login credentials | 15-minute JWT access token and a rotating refresh cookie |
| Cart lines (product, quantity) | Priced cart with customer discount, VAT per product and stock warnings |
| Checkout request | `PENDING` order with price snapshot; stock reserved |
| Status change (+ reason for cancellations) | Updated order; invoice issued/voided; stock restored on cancel |
| Stock adjustment (delta + reason) | New stock level; audit entry |

## 5. Business rules

| ID | Rule |
|---|---|
| BR-1 | A customer user must belong to an active company; staff and admin must not. |
| BR-2 | Customers only ever see their own company's orders and invoices. Requests for another company's records return 404, not 403. |
| BR-3 | Stock can never go negative (database CHECK constraint + application check). |
| BR-4 | Checkout locks product rows and reserves stock in one transaction; if any line can't be fulfilled, nothing is reserved. |
| BR-5 | Order lines snapshot SKU, name and unit price; later catalog changes do not alter past orders. |
| BR-6 | Allowed transitions: `PENDING→APPROVED` (staff/admin), `PENDING→CANCELLED` (customer/staff/admin), `APPROVED→SHIPPED` (staff/admin), `APPROVED→CANCELLED` (staff/admin), `SHIPPED→DELIVERED` (staff/admin). Anything else is rejected. |
| BR-7 | Cancelling requires a reason, returns the reserved stock and voids an unpaid invoice. If the invoice was already paid it becomes `REFUND_DUE`, and an admin records the refund (`REFUNDED`). |
| BR-8 | Approving issues exactly one invoice for the order total, due in 30 days. |
| BR-9 | Only admins mark invoices paid; only `UNPAID` invoices can be paid. |
| BR-10 | Every state change writes an audit entry in the same transaction as the change. |
| BR-11 | Money is stored as `NUMERIC(12,2)` and calculated with `Decimal`, rounded half-up to cents. |
| BR-12 | Self-service signup creates a `PENDING` company and one `CUSTOMER` user who must confirm their email before an admin can approve; the role is never taken from the request. Pending or rejected companies' users cannot sign in or use existing tokens. Only admins approve or reject, only once, and a rejection needs a reason. Companies created by an admin are approved immediately. |
| BR-13 | Each product has a VAT rate (0–100%); tax is calculated per line and summed. Each customer may have a discount (0–50%) off list price. Order lines snapshot list price, discount, net price, VAT rate and tax. |
| BR-14 | If a customer has a credit limit, checkout is refused when unpaid invoices + pending orders + the new order would exceed it. The company row is locked during checkout so concurrent orders can't both pass. |
| BR-15 | CSV import is all-or-nothing and never changes the stock of existing products (stock changes need a reason via a stock adjustment). |
| BR-16 | Sessions: 15-minute access tokens; refresh tokens rotate on use, and reusing an old one revokes the session. Login, signup and verification emails are rate limited. |

## 6. Acceptance criteria

Each criterion maps to automated evidence in `backend/tests/` (see `docs/test-evidence.md`).

| ID | Criterion | Evidence |
|---|---|---|
| AC-1 | Valid credentials return a token; wrong password and unknown email return the same 401 | `test_login_*` |
| AC-2 | Missing, invalid and expired tokens are rejected; deactivated users are locked out | `test_missing_and_invalid_and_expired_tokens`, `test_deactivated_user_is_locked_out` |
| AC-3 | Each endpoint group enforces its roles | `test_role_based_access` |
| AC-4 | Invalid input returns 422 with field-level details in one error format | `test_product_validation_errors_are_structured` |
| AC-5 | Customers can't see inactive products | `test_customer_sees_only_active_products_with_stock_status` |
| AC-6 | Cart refuses quantities above available stock | `test_cart_add_merges_lines_and_enforces_stock` |
| AC-7 | Checkout reserves stock, snapshots prices and clears the cart | `test_checkout_snapshots_prices_reserves_stock_and_clears_cart` |
| AC-8 | Checkout fails without side effects if stock dropped after carting | `test_checkout_fails_cleanly_if_stock_dropped_after_adding_to_cart` |
| AC-9 | Two simultaneous checkouts for the last units never oversell | `test_concurrent_checkouts_never_oversell` |
| AC-10 | Full lifecycle works; illegal jumps are rejected; invoice issued and paid once | `test_full_lifecycle_with_invoice` |
| AC-11 | Cancellation needs a reason, restocks and voids the invoice | `test_cancel_requires_reason_restocks_and_voids_invoice` |
| AC-12 | Company A cannot read or change company B's orders or invoices | `test_tenant_isolation_between_companies` |
| AC-13 | Stock adjustments can't go negative and are audited with actor and before/after | `test_stock_adjustment_cannot_go_negative_and_is_audited` |
| AC-14 | Migrations apply and roll back cleanly on PostgreSQL | `alembic upgrade head` / `downgrade base` / `check` (see test evidence) |
| AC-15 | The UI supports the full customer → staff → admin flow | Browser smoke test + screenshots in `docs/screenshots/` |
| AC-16 | A business can apply for an account; it cannot sign in until approved; duplicate email/company and weak passwords are rejected with field-level errors | `test_registration.py` |
| AC-18 | Discount and per-product VAT are applied in catalog, cart, order and invoice; credit limit blocks checkout and frees up when invoices are paid | `test_pricing.py` |
| AC-19 | Refresh tokens rotate, reuse revokes the session, logout revokes; failed logins and signups are rate limited | `test_sessions_and_limits.py` |
| AC-20 | Applicants must confirm their email before approval; approval/rejection emails are sent | `test_registration.py` |
| AC-21 | CSV import validates every row and writes nothing on error; invoice PDF downloads for the owning company only | `test_import_and_pdf.py` |
| AC-22 | Invoice list stays fast at 10,000 orders | `docs/performance.md` (325 ms → 7.5 ms) |
| AC-23 | Parallel checkouts of one cart create one order; parallel cancels restock once; cancelling a paid order makes a refund due | `test_double_checkout_of_one_cart_creates_one_order`, `test_simultaneous_cancels_restock_only_once`, `test_cancelling_a_paid_order_makes_a_refund_due` |
| AC-17 | Admin approval lets the buyer sign in and order; rejection blocks sign-in and shows the reason; staff cannot decide | `test_admin_approves_then_buyer_can_order`, `test_rejected_application_shows_reason` |

## 7. Success metrics

- All acceptance criteria above pass on a clean PostgreSQL database.
- A mentor can run the project from the README in under 10 minutes.
- No order in the system references more stock than was available when it was placed.

## 8. Handbook requirements and delivery checklist

| Handbook requirement (section 5) | Evidence |
|---|---|
| Role-based access | AC-3, AC-12; `test_auth_and_roles.py` |
| REST API integration | Every screen uses `/api/v1`; OpenAPI at `/docs`; browser smoke test |
| Relational database with migrations | AC-14; `evidence/migration-check.txt` |
| Validation and error handling | AC-4, AC-8; `test_hardening.py` |
| Audit-friendly activity records | AC-10, AC-13; audit log screenshot 09 |
| Deployment-ready configuration | `docker-compose.yml`, health checks, `.env.example`, CI workflow |

| Deliverable (section 11) | Where |
|---|---|
| Source files | `backend/`, `frontend/` |
| Requirements and implementation documents | This file, `architecture.md`, `decision-log.md` |
| Test and validation evidence | `test-evidence.md`, `evidence/`, `screenshots/` |
| README | `README.md` |
| Presentation or demo | `presentation.md` (demo script and viva answers) |
| Version-controlled repository | Git history on GitHub |
