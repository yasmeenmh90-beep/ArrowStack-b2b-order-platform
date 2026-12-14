import { Link, useNavigate } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, PageHeader, Skeleton, useLoad } from "../components/ui";
import type { DashboardStats, OrderStatus, OrderSummary, Page, Product } from "../types";

const PIPE: { status: OrderStatus; label: string; color: string; hint: string }[] = [
  { status: "PENDING", label: "Awaiting approval", color: "#E3A12F", hint: "Review and approve" },
  { status: "APPROVED", label: "Ready to ship", color: "#2A5585", hint: "Pick and pack" },
  { status: "SHIPPED", label: "On the way", color: "#5B3F97", hint: "Confirm delivery" },
  { status: "DELIVERED", label: "Delivered", color: "#2B7A4B", hint: "Complete" },
  { status: "CANCELLED", label: "Cancelled", color: "#8A948F", hint: "Stock returned" },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const stats = useLoad(() => api.get<DashboardStats>("/dashboard"), []);
  const recent = useLoad(() => api.get<Page<OrderSummary>>("/orders?page_size=6"), []);
  const low = useLoad(async () => {
    const [l, o] = await Promise.all([
      api.get<Page<Product>>("/products?stock_status=OUT_OF_STOCK&page_size=10"),
      api.get<Page<Product>>("/products?stock_status=LOW_STOCK&page_size=10"),
    ]);
    return [...l.items, ...o.items];
  }, []);
  const s = stats.data;
  const waiting = s?.orders_by_status.PENDING ?? 0;

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user?.full_name.split(" ")[0]}`}
        subtitle={s ? (waiting > 0 ? `${waiting} order${waiting > 1 ? "s" : ""} waiting for approval.` : "No orders waiting for approval.") : undefined}
      />
      <ErrorBox error={stats.error} />
      {!s && <Skeleton rows={3} />}
      {s && (
        <>
          <div className="pipeline" aria-label="Orders by status">
            {PIPE.map((p) => {
              const n = s.orders_by_status[p.status] ?? 0;
              return (
                <Link key={p.status} to={`/orders?status=${p.status}`}
                  className={`pipe ${p.status === "PENDING" && n > 0 ? "needs-you" : ""}`}>
                  <div className="pipe-count">{n}</div>
                  <div className="pipe-label"><span className="dot" style={{ background: p.color }} />{p.label}</div>
                  <div className="pipe-hint">{p.hint}</div>
                </Link>
              );
            })}
          </div>

          <div className="kpis" style={{ marginTop: 16 }}>
            <Link to="/invoices?status=UNPAID" className="kpi">
              <div className="kpi-icon"><Icon.invoice /></div>
              <div><div className="kpi-value">{money(s.unpaid_invoice_total)}</div><div className="kpi-label">Awaiting payment</div></div>
            </Link>
            <div className={`kpi ${s.overdue_invoices ? "bad" : ""}`}>
              <div className="kpi-icon"><Icon.audit /></div>
              <div><div className="kpi-value">{s.overdue_invoices}</div><div className="kpi-label">Overdue invoices</div></div>
            </div>
            <Link to="/admin/products" className={`kpi ${s.low_stock_products ? "warn" : ""}`}>
              <div className="kpi-icon"><Icon.stock /></div>
              <div><div className="kpi-value">{s.low_stock_products}</div><div className="kpi-label">Running low</div></div>
            </Link>
            <Link to="/admin/products" className={`kpi ${s.out_of_stock_products ? "bad" : ""}`}>
              <div className="kpi-icon"><Icon.alert /></div>
              <div><div className="kpi-value">{s.out_of_stock_products}</div><div className="kpi-label">Out of stock</div></div>
            </Link>
          </div>
        </>
      )}

      <div className="dash-cols">
        <section>
          <div className="section-title"><h2>Latest orders</h2><Link to="/orders">All orders</Link></div>
          {recent.data?.items.length === 0 && <Empty icon={<Icon.orders />} title="No orders yet">Customer orders will show up here.</Empty>}
          {!!recent.data?.items.length && (
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {recent.data.items.map((o) => (
                    <tr key={o.id} className="clickable" onClick={() => navigate(`/orders/${o.id}`)}>
                      <td><div className="cell-main">{o.order_number}</div><div className="cell-sub">{o.company_name}</div></td>
                      <td><Badge value={o.status} /></td>
                      <td className="muted small hide-sm">{fmtDate(o.created_at)}</td>
                      <td className="num cell-main">{money(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <div className="section-title"><h2>Reorder soon</h2><Link to="/admin/products">Stock</Link></div>
          {low.data?.length === 0 && <Empty icon={<Icon.check />} title="Stock looks healthy" />}
          {!!low.data?.length && (
            <div className="panel">
              {low.data.map((p) => {
                const pct = Math.min(100, Math.round((p.stock_qty / Math.max(1, p.low_stock_threshold)) * 100));
                return (
                  <div className="stock-row" key={p.id}>
                    <div className="grow">
                      <div className="cell-main">{p.name}</div>
                      <div className={`meter ${p.stock_qty === 0 ? "out" : ""}`}><i style={{ width: `${Math.max(pct, 3)}%` }} /></div>
                    </div>
                    <div className="num small" style={{ textAlign: "right" }}>
                      <strong>{p.stock_qty}</strong><div className="muted">min {p.low_stock_threshold}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
