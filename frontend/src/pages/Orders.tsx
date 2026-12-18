import { Link, useNavigate } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, PageHeader, Pager, SearchInput, Segmented, Skeleton, useLoad } from "../components/ui";
import { ORDER_STATUSES } from "../constants";
import type { OrderSummary, Page } from "../types";
import { useFilters } from "../useFilters";

const STATUS_OPTIONS: [string, string][] = [["", "All"], ...ORDER_STATUSES.map((s): [string, string] => [s.status, s.label])];

export default function Orders() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const { get, set, page, setPage } = useFilters();
  const status = get("status", STATUS_OPTIONS.map(([v]) => v));
  const q = get("q"); // also set by the global search in the top bar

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
        subtitle={internal ? "All customer orders, newest first." : "Orders placed by your company."}
        actions={!internal && <Link className="btn primary" to="/catalog"><Icon.plus size={16} /> New order</Link>}
      />
      <div className="toolbar">
        <Segmented label="Status" value={status} options={STATUS_OPTIONS} onChange={(v) => set({ status: v })} />
        <span className="spacer" />
        <SearchInput value={q} placeholder="Order number" onChange={(v) => set({ q: v }, { replace: true })} />
      </div>
      <ErrorBox error={orders.error} onRetry={orders.reload} />
      {orders.loading && !data && <Skeleton />}
      {data && (
        <div className="table-card">
          {data.items.length === 0 ? (
            <Empty standalone={false} icon={<Icon.orders />} title={status || q ? "No matching orders" : "No orders yet"}
              action={status || q ? <button type="button" className="btn" onClick={() => set({ status: "", q: "" })}>Clear filters</button>
                : !internal && <Link className="btn primary" to="/catalog">Browse catalog</Link>}>
              {status || q ? "Try clearing the filters." : internal ? "New customer orders will appear here." : "Place your first order from the catalog."}
            </Empty>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr><th>Order</th>{internal && <th>Customer</th>}<th>Status</th><th className="hide-sm">Placed</th><th className="num">Total</th><th /></tr>
                </thead>
                <tbody>
                  {data.items.map((o) => (
                    <tr key={o.id} className="clickable" onClick={() => navigate(`/orders/${o.id}`)}>
                      <td className="nowrap"><Link to={`/orders/${o.id}`} onClick={(e) => e.stopPropagation()}>{o.order_number}</Link></td>
                      {internal && <td>{o.company_name}</td>}
                      <td><Badge value={o.status} /></td>
                      <td className="muted hide-sm">{fmtDate(o.created_at)}</td>
                      <td className="num cell-main">{money(o.total)}</td>
                      <td className="num muted"><Icon.chevronRight size={16} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={page} total={data.total} pageSize={data.page_size} onPage={setPage} noun="orders" />
        </div>
      )}
    </>
  );
}
