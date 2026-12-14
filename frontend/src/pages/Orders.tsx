import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, PageHeader, Pager, SearchInput, Skeleton, useLoad } from "../components/ui";
import type { OrderStatus, OrderSummary, Page } from "../types";

const STATUSES: OrderStatus[] = ["PENDING", "APPROVED", "SHIPPED", "DELIVERED", "CANCELLED"];
const LABEL: Record<OrderStatus, string> = {
  PENDING: "Awaiting approval", APPROVED: "Approved", SHIPPED: "Shipped", DELIVERED: "Delivered", CANCELLED: "Cancelled",
};

export default function Orders() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [status, setStatus] = useState(search.get("status") ?? "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), page_size: "20" });
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  const orders = useLoad(() => api.get<Page<OrderSummary>>(`/orders?${params}`), [status, q, page]);
  const data = orders.data;
  const internal = hasRole("ADMIN", "STAFF");

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle={internal ? "Every customer order, newest first." : "Orders placed by your company."}
        actions={!internal && <Link className="btn primary" to="/catalog"><Icon.plus size={16} /> New order</Link>}
      />
      <div className="toolbar">
        <SearchInput value={q} placeholder="Find an order number" onChange={(v) => { setQ(v); setPage(1); }} />
        <div className="chips" role="group" aria-label="Status">
          <button className="chip" aria-pressed={status === ""} onClick={() => { setStatus(""); setPage(1); }}>All</button>
          {STATUSES.map((s) => (
            <button key={s} className="chip" aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }}>{LABEL[s]}</button>
          ))}
        </div>
      </div>
      <ErrorBox error={orders.error} />
      {orders.loading && !data && <Skeleton />}
      {data && data.items.length === 0 && (
        <Empty icon={<Icon.orders />} title={status || q ? "No orders match" : "No orders yet"}>
          {internal ? "New orders from customers will appear here." : "Place your first order from the catalog."}
        </Empty>
      )}
      {data && data.items.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Order</th>{internal && <th>Customer</th>}<th>Status</th><th className="hide-sm">Placed</th><th className="num">Total</th></tr>
            </thead>
            <tbody>
              {data.items.map((o) => (
                <tr key={o.id} className="clickable" onClick={() => navigate(`/orders/${o.id}`)}>
                  <td><Link to={`/orders/${o.id}`} className="cell-main" onClick={(e) => e.stopPropagation()}>{o.order_number}</Link></td>
                  {internal && <td>{o.company_name}</td>}
                  <td><Badge value={o.status} /></td>
                  <td className="muted hide-sm">{fmtDate(o.created_at)}</td>
                  <td className="num cell-main">{money(o.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={page} total={data.total} pageSize={data.page_size} onPage={setPage} />}
    </>
  );
}
