import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { Badge, ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { Order, OrderStatus } from "../types";

const ACTION_LABEL: Record<OrderStatus, string> = {
  APPROVED: "Approve & invoice",
  SHIPPED: "Mark shipped",
  DELIVERED: "Mark delivered",
  CANCELLED: "Cancel order",
  PENDING: "Reopen",
};

export default function OrderDetail() {
  const { id } = useParams();
  const order = useLoad(() => api.get<Order>(`/orders/${id}`), [id]);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const transition = async (status: OrderStatus) => {
    let reason: string | null = null;
    if (status === "CANCELLED") {
      reason = window.prompt("Reason for cancelling this order?");
      if (!reason) return;
    }
    setBusy(true);
    setError(null);
    try {
      order.setData(await api.post<Order>(`/orders/${id}/status`, { status, reason }));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const o = order.data;
  if (order.error) return <ErrorBox error={order.error} />;
  if (!o) return <div className="muted">Loading…</div>;

  return (
    <>
      <PageHeader
        title={o.order_number}
        actions={o.allowed_transitions.map((s) => (
          <button key={s} className={`btn ${s === "CANCELLED" ? "danger" : "primary"}`} disabled={busy}
            onClick={() => transition(s)}>
            {ACTION_LABEL[s]}
          </button>
        ))}
      />
      <ErrorBox error={error} />
      <div className="meta">
        <div><span className="muted">Status</span><Badge value={o.status} /></div>
        <div><span className="muted">Company</span>{o.company_name}</div>
        <div><span className="muted">Placed by</span>{o.placed_by_email}</div>
        <div><span className="muted">Placed</span>{fmtDate(o.created_at)}</div>
        <div><span className="muted">Last update</span>{fmtDate(o.updated_at)}</div>
        {o.invoice_id && (
          <div><span className="muted">Invoice</span><Link to={`/invoices?highlight=${o.invoice_id}`}>View invoice</Link></div>
        )}
      </div>
      {o.notes && <div className="alert info"><strong>Notes:</strong> {o.notes}</div>}
      {o.cancel_reason && <div className="alert warn"><strong>Cancelled:</strong> {o.cancel_reason}</div>}
      <table className="table">
        <thead>
          <tr><th>SKU</th><th>Product</th><th className="num">Unit price</th><th className="num">Qty</th><th className="num">Line total</th></tr>
        </thead>
        <tbody>
          {o.items.map((i) => (
            <tr key={i.id}>
              <td className="sku">{i.sku}</td>
              <td>{i.product_name}</td>
              <td className="num">{money(i.unit_price)}</td>
              <td className="num">{i.quantity}</td>
              <td className="num">{money(i.line_total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={4} className="num">Subtotal</td><td className="num">{money(o.subtotal)}</td></tr>
          <tr><td colSpan={4} className="num">VAT</td><td className="num">{money(o.tax_amount)}</td></tr>
          <tr className="total"><td colSpan={4} className="num">Total</td><td className="num">{money(o.total)}</td></tr>
        </tfoot>
      </table>
      <p><Link to="/orders">← Back to orders</Link></p>
    </>
  );
}
