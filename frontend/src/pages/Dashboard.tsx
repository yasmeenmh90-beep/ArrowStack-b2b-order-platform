import { Link, useNavigate } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import OrdersChart from "../components/OrdersChart";
import { Badge, Empty, ErrorBox, PageHeader, Skeleton, Stat, useLoad } from "../components/ui";
import { ORDER_STATUSES } from "../constants";
import type { DashboardStats, OrderSummary, Page, Product } from "../types";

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
            <Stat to="/orders?status=PENDING" tone="amber" icon={<Icon.orders size={20} />} label="Awaiting approval"
              value={pending} note={pending ? "Needs review" : "All caught up"} attn={pending > 0} />
            <Stat to="/invoices?status=UNPAID" tone="blue" icon={<Icon.invoice size={20} />} label="Receivables"
              value={money(s.unpaid_invoice_total)} note={s.overdue_invoices ? `${s.overdue_invoices} overdue` : "None overdue"} attn={s.overdue_invoices > 0} />
            <Stat to="/admin/products?stock_status=LOW_STOCK" tone="orange" icon={<Icon.stock size={20} />} label="Low stock"
              value={s.low_stock_products} note="At or below reorder level" attn={s.low_stock_products > 0} />
            <Stat to="/admin/products?stock_status=OUT_OF_STOCK" tone="red" icon={<Icon.alert size={20} />} label="Out of stock"
              value={s.out_of_stock_products} note="Can't be ordered" attn={s.out_of_stock_products > 0} />
          </div>

          <div className="dash-cols">
          <div className="card">
            <div className="section-head">
              <h2>Orders, last 14 days</h2>
              <span className="muted small">
                {(() => { const n = s.daily.reduce((a, d) => a + d.orders, 0); return `${n} ${n === 1 ? "order" : "orders"}`; })()} · {money(s.daily.reduce((n, d) => n + Number(d.revenue), 0))} revenue
              </span>
            </div>
            <div className="chart-wrap"><OrdersChart data={s.daily} /></div>
          </div>
          <div className="card">
            <div className="section-head"><h2>Order pipeline</h2><span className="muted small">{totalOrders} {totalOrders === 1 ? "order" : "orders"} in total</span></div>
            <div className="pipeline">
              <div className="statusbar" role="img" aria-label="Orders by status">
                {totalOrders > 0 && ORDER_STATUSES.map((st) => {
                  const n = s.orders_by_status[st.status] ?? 0;
                  return n ? <i key={st.status} style={{ width: `${(n / totalOrders) * 100}%`, background: st.color }} /> : null;
                })}
              </div>
              <div className="legend">
                {ORDER_STATUSES.map((st) => (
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
        <section className="table-card">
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
                      <td className="nowrap"><Link to={`/orders/${o.id}`} onClick={(e) => e.stopPropagation()}>{o.order_number}</Link></td>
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

        <section className="table-card">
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
                      <td className="num"><span className="cell-main">{p.stock_qty}</span><div className="cell-sub nowrap">min {p.low_stock_threshold}</div></td>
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
