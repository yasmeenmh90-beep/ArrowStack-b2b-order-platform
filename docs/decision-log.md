# Decision log

| # | Date | Decision | Alternatives | Why |
|---|---|---|---|---|
| D-1 | 2026-12-13 | **FastAPI (Python) backend** instead of the suggested Node.js/NestJS | NestJS | The handbook allows documented alternatives. FastAPI gives typed request validation (Pydantic), automatic OpenAPI docs at `/docs`, and matches my existing Python experience, so more of the month goes into domain logic and testing. The rest of the recommended stack (React, PostgreSQL, JWT, Docker) is kept. |
| D-2 | 2026-12-13 | React + TypeScript with **Vite**, not Next.js | Next.js | The app is an authenticated back-office SPA; server rendering and SEO add nothing. Vite keeps the build simple and the nginx deploy static. |
| D-3 | 2026-12-13 | **Reserve stock at checkout**, not at approval | Reserve on approval | Customers see stock that is actually available, and two companies can't both order the last units. Cancellation returns the stock. |
| D-4 | 2026-12-13 | **Pessimistic row locks** (`SELECT … FOR UPDATE`, ordered by id) for checkout | Optimistic version column; atomic `UPDATE … WHERE stock_qty >= n` | Simple to reason about and test for multi-line orders; ordering the locks prevents deadlocks. The DB CHECK constraint backs it up. |
| D-5 | 2026-12-13 | **Snapshot** SKU, name and price on order lines | Join to live product | Historical orders and invoices must not change when the catalog changes. |
| D-6 | 2026-12-13 | Invoice **issued on approval**, voided on cancellation | Issue on delivery; issue on placement | Approval is when the distributor commits to supply. Issuing on placement would create invoices for orders that may be rejected. |
| D-7 | 2026-12-13 | Audit entries written **in the same transaction** as the change | Background/async logging; DB triggers | An action can't be logged without happening or happen without being logged. Application-level logging also captures the actor and business context (reason, before/after), which triggers can't see. |
| D-8 | 2026-12-13 | Cross-company access returns **404**, not 403 | 403 | Avoids confirming that another company's order ID exists. |
| D-9 | 2026-12-13 | Enums stored as **VARCHAR + CHECK** | PostgreSQL native ENUM | Adding a status later is a normal migration. |
| D-10 | 2026-12-13 | Tests run against **real PostgreSQL**, not SQLite | SQLite in-memory | Row locking and CHECK constraints are central to correctness and behave differently on SQLite. |
| D-11 | 2026-12-13 | Login accepts a **plain email string**, not `EmailStr` | `EmailStr` everywhere | Found in the browser smoke test: `EmailStr` rejects reserved TLDs such as `.test`, so the seeded demo accounts couldn't log in. Login only looks the address up, so deliverability validation isn't needed there. User creation still uses `EmailStr`. Regression test added. |
| D-12 | 2026-12-13 | Flat 20% VAT from config | Per-product tax classes | Enough for the simulated scenario; documented as a limitation. |
