import { Link, useNavigate } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import OrdersChart from "../components/OrdersChart";
import { Badge, Empty, ErrorBox, PageHeader, Skeleton, useLoad } from "../components/ui";
import type { DashboardStats, OrderStatus, OrderSummary, Page, Product } from "../types";

const STATUS: { status: OrderStatus; label: string; color: string }[] = [
  { status: "PENDING", label: "Pending", color: "#f79009" },
  { status: "APPROVED", label: "Approved", color: "#2e90fa" },
  { status: "SHIPPED", label: "Shipped", color: "#7a5af8" },
  { status: "DELIVERED", label: "Delivered", color: "#17b26a" },
  { status: "CANCELLED", label: "Cancelled", color: "#98a2b3" },
];

export default function Dashboard() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const stats = useLoad(() => api.get<DashboardStats>("/dashboard"), []);
  const recent = useLoad(() => api.get<Page<OrderSummary>>("/orders?page_size=8"), []);
  const reorder = useLoad(async () => {
    const [out, low] = await Promise.all([
      api.get<Page<Product>>("/products?stock_status=OUT_OF_STOCK&page_size=10"),
      api.get<Page<Product>>("/products?stock_status=LOW_STOCK&page_size=10"),
    ]);
    return [...out.items, ...low.items];
  }, []);
  const s = stats.data;
  const totalOrders = s ? Object.values(s.orders_by_status).reduce((a, b) => a + b, 0) : 0;
  const pending = s?.orders_by_status.PENDING ?? 0;

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="Orders, stock and receivables at a glance."
        actions={<Link className="btn" to="/orders?status=PENDING">Review pending orders</Link>}
      />
      <ErrorBox error={stats.error} onRetry={stats.reload} />

      {s && hasRole("ADMIN") && s.pending_applications > 0 && (
        <div className="alert warn">
          <Icon.building size={16} />
          <span className="grow"><b>{s.pending_applications} trade account application{s.pending_applications > 1 ? "s" : ""}</b> waiting for review.</span>
          <Link to="/admin/accounts?tab=applications">Review</Link>
        </div>
      )}

      {!s ? (stats.loading && <Skeleton rows={3} />) : (
        <>
          <div className="stats">
            <Link to="/orders?status=PENDING" className={`stat ${pending ? "warn" : ""}`}>
              <div className="stat-label">Awaiting approval <Icon.orders size={16} /></div>
              <div className="stat-value">{pending}</div>
              <div className="stat-foot">{pending ? "Needs review" : "All caught up"}</div>
            </Link>
            <Link to="/invoices?status=UNPAID" className="stat">
              <div className="stat-label">Receivables <Icon.invoice size={16} /></div>
              <div className="stat-value">{money(s.unpaid_invoice_total)}</div>
              <div className="stat-foot">{s.overdue_invoices ? `${s.overdue_invoices} overdue` : "None overdue"}</div>
            </Link>
            <Link to="/admin/products?stock_status=LOW_STOCK" className={`stat ${s.low_stock_products ? "warn" : ""}`}>
              <div className="stat-label">Low stock <Icon.stock size={16} /></div>
              <div className="stat-value">{s.low_stock_products}</div>
              <div className="stat-foot">At or below reorder level</div>
            </Link>
            <Link to="/admin/products?stock_status=OUT_OF_STOCK" className={`stat ${s.out_of_stock_products ? "bad" : ""}`}>
              <div className="stat-label">Out of stock <Icon.alert size={16} /></div>
              <div className="stat-value">{s.out_of_stock_products}</div>
              <div className="stat-foot">Can't be ordered</div>
            </Link>
          </div>

          <div className="dash-cols" style={{ marginTop: 0, marginBottom: 16 }}>
          <div className="card">
            <div className="section-head">
              <h2>Orders, last 14 days</h2>
              <span className="muted small">
                {(() => { const n = s.daily.reduce((a, d) => a + d.orders, 0); return `${n} ${n === 1 ? "order" : "orders"}`; })()} · {money(s.daily.reduce((n, d) => n + Number(d.revenue), 0))} revenue
              </span>
            </div>
            <div style={{ padding: "12px 16px 8px" }}><OrdersChart data={s.daily} /></div>
          </div>
          <div className="card">
            <div className="section-head"><h2>Order pipeline</h2><span className="muted small">{totalOrders} {totalOrders === 1 ? "order" : "orders"} in total</span></div>
            <div style={{ paddingTop: 14 }}>
              <div className="statusbar" role="img" aria-label="Orders by status">
                {totalOrders > 0 && STATUS.map((st) => {
                  const n = s.orders_by_status[st.status] ?? 0;
                  return n ? <i key={st.status} style={{ width: `${(n / totalOrders) * 100}%`, background: st.color }} /> : null;
                })}
              </div>
              <div className="legend stacked">
                {STATUS.map((st) => (
                  <Link key={st.status} to={`/orders?status=${st.status}`}>
                    <div className="lg-label"><i style={{ background: st.color }} />{st.label}</div>
                    <div className="lg-value">{s.orders_by_status[st.status] ?? 0}</div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
          </div>
        </>
      )}

      <div className="dash-cols">
        <section className="table-card" style={{ marginBottom: 0 }}>
          <div className="section-head"><h2>Recent orders</h2><Link to="/orders">View all</Link></div>
          {recent.error ? <div className="card-pad"><ErrorBox error={recent.error} onRetry={recent.reload} /></div> : null}
          {recent.data?.items.length === 0 && <Empty standalone={false} icon={<Icon.orders />} title="No orders yet">Customer orders will appear here.</Empty>}
          {!!recent.data?.items.length && (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Order</th><th className="hide-sm">Customer</th><th>Status</th><th className="hide-sm">Placed</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {recent.data.items.map((o) => (
                    <tr key={o.id} className="clickable" onClick={() => navigate(`/orders/${o.id}`)}>
                      <td><Link to={`/orders/${o.id}`} onClick={(e) => e.stopPropagation()}>{o.order_number}</Link></td>
                      <td className="hide-sm">{o.company_name}</td>
                      <td><Badge value={o.status} /></td>
                      <td className="muted hide-sm nowrap">{fmtDate(o.created_at)}</td>
                      <td className="num cell-main">{money(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="table-card" style={{ marginBottom: 0 }}>
          <div className="section-head"><h2>Reorder list</h2><Link to="/admin/products">Inventory</Link></div>
          {reorder.error ? <div className="card-pad"><ErrorBox error={reorder.error} onRetry={reorder.reload} /></div> : null}
          {reorder.data?.length === 0 && <Empty standalone={false} icon={<Icon.check />} title="Stock levels are healthy" />}
          {!!reorder.data?.length && (
            <table className="table">
              <thead><tr><th>Product</th><th>Level</th><th className="num">On hand</th></tr></thead>
              <tbody>
                {reorder.data.map((p) => {
                  const pct = Math.min(100, Math.round((p.stock_qty / Math.max(1, p.low_stock_threshold)) * 100));
                  return (
                    <tr key={p.id}>
                      <td><div className="cell-main">{p.name}</div><div className="sku">{p.sku}</div></td>
                      <td style={{ width: "34%" }}><div className={`meter ${p.stock_qty === 0 ? "out" : ""}`}><i style={{ width: `${Math.max(pct, 3)}%` }} /></div></td>
                      <td className="num"><span className="cell-main">{p.stock_qty}</span><div className="cell-sub">min {p.low_stock_threshold}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
