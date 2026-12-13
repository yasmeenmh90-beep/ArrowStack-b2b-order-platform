import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { OrderStatus, OrderSummary, Page } from "../types";

const STATUSES: OrderStatus[] = ["PENDING", "APPROVED", "SHIPPED", "DELIVERED", "CANCELLED"];

export default function Orders() {
  const { hasRole } = useAuth();
  const [search] = useSearchParams();
  const [status, setStatus] = useState(search.get("status") ?? "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), page_size: "20" });
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  const orders = useLoad(() => api.get<Page<OrderSummary>>(`/orders?${params}`), [status, q, page]);
  const data = orders.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const internal = hasRole("ADMIN", "STAFF");

  return (
    <>
      <PageHeader title={internal ? "All orders" : "Your company's orders"} />
      <div className="filters">
        <input placeholder="Order number…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <ErrorBox error={orders.error} />
      {data && data.items.length === 0 && <Empty>No orders yet.</Empty>}
      {data && data.items.length > 0 && (
        <table className="table">
          <thead>
            <tr><th>Order</th>{internal && <th>Company</th>}<th>Status</th><th>Placed</th><th className="num">Total</th></tr>
          </thead>
          <tbody>
            {data.items.map((o) => (
              <tr key={o.id}>
                <td><Link to={`/orders/${o.id}`}>{o.order_number}</Link></td>
                {internal && <td>{o.company_name}</td>}
                <td><Badge value={o.status} /></td>
                <td>{fmtDate(o.created_at)}</td>
                <td className="num">{money(o.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <div className="pager">
          <button className="btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
          <span>Page {page} of {pages}</span>
          <button className="btn small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}
