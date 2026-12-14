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

## Week 3 — Advanced work, testing, refinement
_To fill in._

## Week 4 — Finalisation, documentation, presentation
_To fill in._
