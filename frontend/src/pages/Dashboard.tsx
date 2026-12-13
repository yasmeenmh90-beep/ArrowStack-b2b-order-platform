import { Link } from "react-router-dom";
import { api, money } from "../api";
import { ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { DashboardStats, OrderStatus } from "../types";

const ORDER: OrderStatus[] = ["PENDING", "APPROVED", "SHIPPED", "DELIVERED", "CANCELLED"];

export default function Dashboard() {
  const stats = useLoad(() => api.get<DashboardStats>("/dashboard"), []);
  const s = stats.data;
  return (
    <>
      <PageHeader title="Operations dashboard" />
      <ErrorBox error={stats.error} />
      {s && (
        <>
          <h2>Orders by status</h2>
          <div className="stats">
            {ORDER.map((st) => (
              <Link key={st} to={`/orders?status=${st}`} className="stat">
                <div className="stat-value">{s.orders_by_status[st] ?? 0}</div>
                <div className="stat-label">{st}</div>
              </Link>
            ))}
          </div>
          <h2>Stock & billing</h2>
          <div className="stats">
            <Link to="/admin/products?stock_status=LOW_STOCK" className="stat warn">
              <div className="stat-value">{s.low_stock_products}</div>
              <div className="stat-label">Low-stock products</div>
            </Link>
            <Link to="/admin/products?stock_status=OUT_OF_STOCK" className="stat danger">
              <div className="stat-value">{s.out_of_stock_products}</div>
              <div className="stat-label">Out of stock</div>
            </Link>
            <Link to="/invoices?status=UNPAID" className="stat">
              <div className="stat-value">{money(s.unpaid_invoice_total)}</div>
              <div className="stat-label">Unpaid invoices</div>
            </Link>
            <div className={`stat ${s.overdue_invoices ? "danger" : ""}`}>
              <div className="stat-value">{s.overdue_invoices}</div>
              <div className="stat-label">Overdue invoices</div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
