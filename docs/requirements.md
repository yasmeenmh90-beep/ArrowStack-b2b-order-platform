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
- Self-service trade-account application with admin approval (added Week 2)
- Client companies with one or more customer users; data isolated per company
- Product catalog with SKU, category, price, stock quantity, low-stock threshold
- Per-user cart with live stock checks
- Checkout that reserves stock atomically
- Order lifecycle: `PENDING → APPROVED → SHIPPED → DELIVERED`, with cancellation
- Invoice issued automatically on approval (net-30), voided on cancellation, marked paid by admin
- Append-only audit log of every state change and login attempt
- Operations dashboard (orders by status, low/out-of-stock, unpaid and overdue invoices)
- PostgreSQL with Alembic migrations, Docker Compose deployment

### Out of scope (v1)
- Real payments, PDF invoices, emails/notifications
- Customer-specific price lists, discounts, credit limits
- Partial shipments, back-orders, returns
- Multi-warehouse stock
- Password reset and email verification

## 4. Inputs and outputs

| Input | Output |
|---|---|
| Login credentials | JWT access token (60 min) |
| Cart lines (product, quantity) | Priced cart with 20% VAT and stock warnings |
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
| BR-7 | Cancelling requires a reason, returns the reserved stock and voids an unpaid invoice. |
| BR-8 | Approving issues exactly one invoice for the order total, due in 30 days. |
| BR-9 | Only admins mark invoices paid; only `UNPAID` invoices can be paid. |
| BR-10 | Every state change writes an audit entry in the same transaction as the change. |
| BR-11 | Money is stored as `NUMERIC(12,2)` and calculated with `Decimal`, rounded half-up to cents. |
| BR-12 | Self-service signup creates a `PENDING` company and one `CUSTOMER` user; the role is never taken from the request. Pending or rejected companies' users cannot sign in or use existing tokens. Only admins approve or reject, only once, and a rejection needs a reason. Companies created by an admin are approved immediately. |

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
| AC-17 | Admin approval lets the buyer sign in and order; rejection blocks sign-in and shows the reason; staff cannot decide | `test_admin_approves_then_buyer_can_order`, `test_rejected_application_shows_reason` |

## 7. Success metrics

- All acceptance criteria above pass on a clean PostgreSQL database.
- A mentor can run the project from the README in under 10 minutes.
- No order in the system references more stock than was available when it was placed.
