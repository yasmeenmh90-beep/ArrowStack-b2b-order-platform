# Performance: before / after at 10,000 orders

Extension challenge: *"Add monitoring/measurement or a stronger evaluation framework and compare results before vs. after."*

## Method

- `scripts/perf_benchmark.py load` adds 20 customer companies, **10,000 orders** (30,014 order lines) spread over a year, and **7,523 invoices** to a freshly migrated and seeded PostgreSQL 16 database.
- `scripts/perf_benchmark.py measure` signs in as staff and as one customer, warms each endpoint once, then times **30 requests** per endpoint against a single uvicorn worker on the same machine. It reports median and 95th-percentile latency and response size. Raw results: `evidence/perf-results.json`.
- Query plans were captured with `EXPLAIN ANALYZE` before and after.
- Same data, same machine, same script for both runs. Only migration `0003` and the invoice endpoint changed in between.

## Results (API, end to end)

| Endpoint | Before median | After median | Before size | After size |
|---|---:|---:|---:|---:|
| **Staff: invoice list** | **324.5 ms** (p95 426.8) | **7.5 ms** (p95 8.3) | **1,951 KB** | **6.5 KB** |
| Customer: invoice list | 15.9 ms | 7.0 ms | 92 KB | 6.5 KB |
| Staff: order list, page 200 | 8.6 ms | 6.7 ms | 3.5 KB | 3.5 KB |
| Staff: filter by status | 7.4 ms | 5.4 ms | 3.4 KB | 3.4 KB |
| Staff: search order number | 11.7 ms | 7.6 ms | 3.5 KB | 3.5 KB |
| Staff: order list, page 1 | 5.9 ms | 5.9 ms | 3.5 KB | 3.5 KB |
| Customer: own orders | 5.9 ms | 7.3 ms | 3.5 KB | 3.5 KB |
| Order detail | 6.7 ms | 6.5 ms | 1.1 KB | 1.1 KB |
| Dashboard | 8.6 ms | 7.3 ms | 0.2 KB | 0.2 KB |
| Invoice summary (new) | — | 4.8 ms | — | 0.1 KB |

## Results (database queries)

| Query | Before plan | Before time | After plan | After time |
|---|---|---:|---|---:|
| Order list, page 200 (`ORDER BY created_at DESC, id DESC OFFSET 3980`) | Seq scan + sort of all 10,000 rows | 3.44 ms | Index scan `ix_orders_recent` | 1.24 ms |
| Lines of one order (`order_items WHERE order_id = …`) | Seq scan of 30,014 rows | 1.56 ms | Index scan `ix_order_items_order_id` | 0.05 ms |
| Order-number search (`ILIKE '%ORD-0042%'`) | Seq scan + sort | 3.05 ms | Index scan `ix_orders_recent`, stops after 20 matches | 1.05 ms |

## What changed

1. **Invoice list paginated** (`GET /invoices?page=&page_size=`, max 100). Before, it returned every invoice in one response. That was the only real bottleneck, and it grew linearly with the data.
2. **`GET /invoices/summary`**: counts and the outstanding amount in one aggregate query (`COUNT … FILTER`), so the UI no longer downloads every invoice to compute totals.
3. **Migration `0003`** adds indexes that match each list query's filter and sort order:
   `orders(created_at DESC, id DESC)`, `orders(company_id, created_at DESC, id DESC)`, `orders(status, created_at DESC, id DESC)`, `order_items(order_id)`, `invoices(status, due_on)`, `invoices(company_id, id DESC)`, and a trigram GIN index on `orders.order_number`.

## Honest reading of the numbers

- The **invoice list fix is the meaningful win**: about 43× faster and about 300× smaller per request.
- For the order endpoints, the API timings barely move. At 10,000 rows each query takes 1–4 ms, and the rest of the roughly 5–7 ms is FastAPI, serialisation, authentication and HTTP. The indexes matter for growth: without them, every list request sorts the whole table, so cost grows with total orders. With them, the first page reads about 20 index entries whatever the table size.
- The **trigram index is not used yet**. At this size the planner prefers walking `ix_orders_recent` until it finds 20 matches. It is there for larger tables and rarer search terms; this is noted rather than claimed as a win.
- Differences of 1–2 ms between runs (for example "Customer: own orders") are within run-to-run noise on a shared machine.
- **Not measured:** concurrent load (many users at once), deep `OFFSET` paging beyond about page 500 (keyset pagination would be the next step), or write throughput.

## What would come next at 10× scale

- Keyset ("load more") pagination instead of `OFFSET` for very deep pages.
- Cache the dashboard counts for a few seconds.
- Run uvicorn with several workers behind nginx, and use connection pooling (PgBouncer).
- A load test with concurrent users (for example Locust) to find the next bottleneck.
