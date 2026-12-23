# Work log

Dated record of progress, as required by the submission rules. Add an entry each working day.

## Week 1 — Research, requirements, setup, design

### 2026-12-13
- Read the Project 1 brief and turned it into `docs/requirements.md`: stakeholders, scope, 11 business rules, 15 acceptance criteria.
- Chose the stack and recorded why (`docs/decision-log.md`, D-1 to D-10).
- Designed the data model and order state machine (`docs/architecture.md`).
- Set up the repo: FastAPI backend, React + TypeScript (Vite) frontend, PostgreSQL, Alembic, Docker Compose.
- Implemented the core workflow (ahead of the Week 2 plan): auth and roles, companies and users, products and stock, cart, checkout with stock reservation, order lifecycle, invoices, audit log, dashboard.
- Wrote 27 backend tests against PostgreSQL, including a concurrency test for overselling. All pass.
- Ran a browser smoke test of the full customer → staff → admin flow. It found a login bug with the `.test` demo emails (D-11); fixed with a regression test. Screenshots saved in `docs/screenshots/`.
- Not yet verified: `docker compose up` (no Docker daemon in the environment used today). Compose file passes `docker compose config`.

## Week 2 — Core execution

### 2026-12-14
- Ran `docker compose up` on macOS: all three containers start and the app works on :8080. Closes the open item from day 1.
- Walked through the full flow manually (customer order → staff approve/ship → admin payment → audit log). All working.
- Redesigned the frontend (D-13): new visual identity, order progress rail, dashboard with order pipeline and reorder list, catalog cards with quantity steppers, cart count in sidebar, toast notifications, readable audit log, mobile menu.
- Replaced all browser `prompt()` / `confirm()` dialogs with proper modal dialogs (stock adjustment with before/after preview, price change, hide/show product, cancel with reason, record payment).
- Updated and re-ran the browser smoke test against the new UI: passes, no console errors. Backend unchanged; 27 tests still pass.
- Added self-service trade-account signup with admin approval (D-14, D-15): migration 0002, `POST /auth/register`, approve/reject endpoints, sign-in blocked while pending or rejected, pending count on the overview. 9 new tests (36 total).
- Reworked the UI into an enterprise SaaS layout on request (D-16): top bar with breadcrumbs, order search and user menu; catalog as a quick-order table; signup page; applications review tab.
- Browser smoke test extended to cover signup → pending → approve/reject → sign in. Found and fixed during review: mobile menu button visible on desktop, a CSS class clash on the sidebar badge, and audit-log copy that over-claimed "tamper-evident".

## Week 3 — Advanced work, testing, refinement

### 2026-12-15
- Added GitHub Actions CI with three jobs: backend (migrations up/check/down/up, seed idempotency, 36 tests on PostgreSQL), frontend (typecheck + build), and end-to-end (Playwright browser flow against running servers, screenshots uploaded as an artifact).
- The smoke test now exits with an error on any browser console error, so CI fails on it instead of only printing it.
- Ran every CI step locally from a clean database and a clean `npm ci`: all pass.
- **Performance** (extension challenge): loaded 10,000 orders, measured, found the unpaginated invoice list was the bottleneck (325 ms, 1.9 MB). Paginated it, added a summary endpoint and query-matching indexes (migration 0003): 7.5 ms, 6.5 KB. Write-up in `docs/performance.md`.
- **Pricing**: per-product VAT, per-customer discount and credit limit, enforced at checkout with a company row lock (migration 0004, backfills existing order lines).
- **Security**: 15-minute in-memory access token, rotating refresh token in an httpOnly cookie with reuse detection, logout revocation, rate limits on login, signup and resend (migration 0005). `docs/security.md`.
- **Email**: confirmation link on signup, approval/rejection emails to applicants, new-application emails to admins; Mailpit added to Docker (migration 0006 marks existing users as verified).
- **CSV product import** (dry run, all-or-nothing, row-level report) and **invoice PDFs** (VAT by rate).
- **Frontend unit tests**: 17 Vitest + Testing Library tests, including token refresh-and-retry and the signup/login error states; added to CI.
- Tests caught three real bugs (Decimal in error details → 500, stale PATCH responses, the invoice-list bottleneck); all fixed. Backend 62 tests, frontend 17, browser flow extended to cover every new feature: all pass.

## Week 4 — Finalisation, documentation, presentation

### 2026-12-17
- UI enhancements from a stakeholder review: branded sign-in panel with a product preview; 14-day orders chart on the overview (hover tooltip, screen-reader table); order activity timeline built from the audit log (customers see "ArrowDistrib team" rather than staff names); category thumbnails; sticky cart bar with running total; colour-coded avatars.
- New endpoints: `GET /orders/{id}/history` and a `daily` series on `/dashboard`, with 2 new tests (64 total).
- Found and fixed a timezone bug: the chart compared the server's local date with UTC order dates, so today's orders disappeared for part of the day.

### 2026-12-18
- Reviewed the frontend and fixed the findings in ten steps: cart quantities, stale search results, sessions shared across tabs, hidden errors, accessible dialogs and menus, phone layouts, filters in the URL, date handling, linked invoices, page titles and an error boundary. Details in `docs/test-evidence.md`.
- Redesigned all pages for a richer look and updated the README and test evidence.

### 2026-12-19
- Premium visual refresh of the interface (styles only, no change in behaviour).

### 2026-12-23
- Fixed duplicate orders and repeated restocking when requests arrive at the same moment (D-25).
- Added refund tracking for orders cancelled after payment (D-26).
- Hardened the configuration: required signing key (D-27), safer client IP handling, `null` values rejected with a clear error.
- Tests now: 80 backend, 67 frontend, browser flow passing. Rebuilt and ran the stack with Docker.
- Retook the screenshots, corrected outdated documentation and prepared the presentation.
