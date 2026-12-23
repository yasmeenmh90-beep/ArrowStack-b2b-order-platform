# Presentation and viva guide

## 1. Demo script (about 6 minutes)

Start from fresh data: `docker compose down -v && docker compose up -d --build`, then open http://localhost:8080. This deletes the existing demo data.

| Step | Who | Action | What to point out |
|---|---|---|---|
| 1 | Carla Buyer | Open the catalog and add two products | Negotiated prices, live stock, VAT per product |
| 2 | Carla Buyer | Open the cart and place the order | Credit limit; stock is reserved at checkout |
| 3 | Sam Staff | Approve the order, then ship it | The invoice is issued automatically; only valid next steps are shown |
| 4 | Sam Staff | Adjust a product's stock | A reason is required |
| 5 | Alice Admin | Record the payment and download the PDF | Only admins can record payments |
| 6 | Alice Admin | Open the audit log | Every step has a person and a time |
| 7 | Noah Buyer | Open Carla's order link | "Order not found": companies cannot see each other's data |
| 8 | Optional | Place, approve and pay for a second order, then cancel it before shipping | The invoice becomes "Refund due" |

## 2. Viva answers (handbook section 16)

**What problem does it solve, and how did you define success?**
A wholesale distributor takes orders by phone and email, so orders get lost and stock is promised twice. Success meant three things: no order for stock that does not exist, every order and invoice change traceable to a named person, and a project a mentor can run from the README in under 10 minutes.

**Which decision had the biggest impact?**
Reserving stock at checkout with database row locks (D-3 and D-4). Two customers can never both buy the last units. The rows are locked in a fixed order, so two checkouts cannot block each other forever, and a database rule stops stock going below zero.

**How did you validate the quality of your work?**
With 80 backend tests on real PostgreSQL, 67 frontend tests and a browser run of the full journey. Migrations are tested up and down. I also measured performance with 10,000 orders before and after a change.

**What edge cases, limitations or risks did you identify?**
Edge cases include parallel checkouts, the same cart submitted several times, stock that drops after it was added to the cart, cancelling a paid order, and opening another company's order. The main limits are no partial shipments, no password reset, and rate limits kept in memory by a single process.

**What would you change for 10 times the load?**
First a load test with many users, because I only measured one client. Then several API processes with connection pooling, rate limits in Redis, short caching for dashboard counts, and a different paging method for very long lists.

**How would you explain it to a non-technical stakeholder?**
"Your customers order online and see what is really in stock. Your team approves and ships with one click, invoices are created automatically, and you can always see who did what."

**Which part needed the most independent problem-solving?**
Problems that only appear when requests arrive at the same moment. All tests passed, but sending one cart four times in parallel created several orders. The cart was read before the lock was taken. I moved the lock first, applied the same idea to order status changes, and added tests that fire parallel requests.

## 3. Questions a mentor may ask about the code

| Question | Short answer |
|---|---|
| Why FastAPI instead of NestJS? | The handbook allows documented alternatives. It gives typed validation and automatic API docs, and I know Python (D-1). |
| Why return 404 for another company's order? | A 403 would confirm that the order exists (D-8). |
| Why store the price on the order line? | A later price change must not alter past orders (D-5). |
| Where is the token kept? | The 15-minute access token stays in memory. The refresh token is in a cookie that JavaScript cannot read (D-19). |
| Does a refund move money? | No. The system records that a refund is due and that it was paid. |
