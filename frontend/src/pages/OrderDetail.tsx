import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { Icon } from "../components/icons";
import { Badge, ErrorBox, Modal, PageHeader, Skeleton, useAction, useLoad, useToast } from "../components/ui";
import type { Order, OrderStatus } from "../types";

const ACTION: Record<OrderStatus, { label: string; done: string; confirm: string }> = {
  APPROVED: { label: "Approve order", done: "approved and invoiced", confirm: "Approving reserves this order for dispatch and issues an invoice due in 30 days." },
  SHIPPED: { label: "Mark as shipped", done: "marked as shipped", confirm: "Confirm the goods have left the warehouse." },
  DELIVERED: { label: "Mark as delivered", done: "marked as delivered", confirm: "Confirm the customer has received the goods." },
  CANCELLED: { label: "Cancel order", done: "cancelled", confirm: "Reserved stock goes back on the shelf and any unpaid invoice is voided." },
  PENDING: { label: "Reopen", done: "reopened", confirm: "" },
};

const STEPS: { status: OrderStatus; label: string; hint: string }[] = [
  { status: "PENDING", label: "Placed", hint: "Stock reserved" },
  { status: "APPROVED", label: "Approved", hint: "Invoice issued" },
  { status: "SHIPPED", label: "Shipped", hint: "On the way" },
  { status: "DELIVERED", label: "Delivered", hint: "Received" },
];

function DispatchRail({ status }: { status: OrderStatus }) {
  const reached = STEPS.findIndex((s) => s.status === status);
  return (
    <ol className={`rail ${status === "CANCELLED" ? "cancelled" : ""}`} aria-label="Order progress" style={{ listStyle: "none", padding: 0 }}>
      {STEPS.map((s, i) => {
        const state = status === "CANCELLED" ? "" : i < reached ? "done" : i === reached ? (i === STEPS.length - 1 ? "done" : "current") : "";
        return (
          <li key={s.status} className={`rail-step ${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="rail-dot">{state === "done" && <Icon.check size={11} strokeWidth={3} />}</span>
            <div className="rail-label">{s.label}</div>
            <div className="rail-hint">{s.hint}</div>
          </li>
        );
      })}
    </ol>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const toast = useToast();
  const order = useLoad(() => api.get<Order>(`/orders/${id}`), [id]);
  const [pending, setPending] = useState<OrderStatus | null>(null);
  const [reason, setReason] = useState("");
  const action = useAction();

  const o = order.data;
  if (order.error) return <><Link to="/orders" className="back-link"><Icon.back size={16} /> Orders</Link><ErrorBox error={order.error} /></>;
  if (!o) return <Skeleton rows={6} />;

  const close = () => { setPending(null); setReason(""); action.reset(); };
  const confirm = () =>
    action.run(async () => {
      const next = await api.post<Order>(`/orders/${id}/status`, { status: pending, reason: reason || null });
      order.setData(next);
      toast(`${next.order_number} ${ACTION[pending!].done}`);
    }, close);

  const primary = o.allowed_transitions.filter((s) => s !== "CANCELLED");
  const canCancel = o.allowed_transitions.includes("CANCELLED");

  return (
    <>
      <Link to="/orders" className="back-link"><Icon.back size={16} /> Orders</Link>
      <PageHeader
        title={o.order_number}
        subtitle={<>{o.company_name} · placed {fmtDate(o.created_at)}</>}
        actions={<>
          {canCancel && <button className="btn" onClick={() => setPending("CANCELLED")}>Cancel order</button>}
          {primary.map((s) => (
            <button key={s} className="btn primary" onClick={() => setPending(s)}>
              {s === "SHIPPED" && <Icon.truck size={16} />}{ACTION[s].label}
            </button>
          ))}
        </>}
      />

      {o.status === "CANCELLED"
        ? <div className="alert warn"><Icon.alert size={16} /><span><strong>Cancelled.</strong> {o.cancel_reason}</span></div>
        : <DispatchRail status={o.status} />}

      <div className="order-layout">
        <div className="table-wrap" style={{ marginBottom: 0 }}>
          <table className="table">
            <thead>
              <tr><th>Product</th><th className="num">Unit price</th><th className="num">Qty</th><th className="num">Line total</th></tr>
            </thead>
            <tbody>
              {o.items.map((i) => (
                <tr key={i.id}>
                  <td><div className="cell-main">{i.product_name}</div><div className="sku">{i.sku}</div></td>
                  <td className="num">{money(i.unit_price)}</td>
                  <td className="num">{i.quantity}</td>
                  <td className="num cell-main">{money(i.line_total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td colSpan={3} className="num muted">Subtotal</td><td className="num">{money(o.subtotal)}</td></tr>
              <tr><td colSpan={3} className="num muted">VAT</td><td className="num">{money(o.tax_amount)}</td></tr>
              <tr className="grand"><td colSpan={3} className="num">Total</td><td className="num">{money(o.total)}</td></tr>
            </tfoot>
          </table>
        </div>

        <aside className="panel panel-pad">
          <h2 style={{ marginBottom: 6 }}>Details</h2>
          <div className="facts">
            <div className="fact"><span>Status</span><span><Badge value={o.status} /></span></div>
            <div className="fact"><span>Customer</span><span>{o.company_name}</span></div>
            <div className="fact"><span>Placed by</span><span>{o.placed_by_email}</span></div>
            <div className="fact"><span>Last update</span><span>{fmtDate(o.updated_at)}</span></div>
            <div className="fact">
              <span>Invoice</span>
              <span>{o.invoice_id ? <Link to={`/invoices?highlight=${o.invoice_id}`}>View invoice</Link> : <span className="muted">After approval</span>}</span>
            </div>
          </div>
          {o.notes && <div className="alert info" style={{ marginTop: 14, marginBottom: 0 }}><span><strong>Notes:</strong> {o.notes}</span></div>}
        </aside>
      </div>

      {pending && (
        <Modal
          title={`${ACTION[pending].label}?`}
          submitLabel={ACTION[pending].label}
          danger={pending === "CANCELLED"}
          busy={action.busy}
          error={action.error}
          onClose={close}
          onSubmit={confirm}
        >
          <p>{ACTION[pending].confirm}</p>
          {pending === "CANCELLED" && (
            <label>
              Reason <span className="hint">Shown to the customer and kept in the audit log</span>
              <textarea required autoFocus value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
        </Modal>
      )}
    </>
  );
}
