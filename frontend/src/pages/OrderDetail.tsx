import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fmtDate, money, pct, plural } from "../api";
import { Icon } from "../components/icons";
import OrderTimeline from "../components/OrderTimeline";
import { Badge, ErrorBox, Modal, PageHeader, Skeleton, useAction, useLoad, useToast } from "../components/ui";
import type { Order, OrderStatus } from "../types";

const ACTION: Record<OrderStatus, { label: string; done: string; confirm: string }> = {
  APPROVED: { label: "Approve", done: "approved and invoiced", confirm: "This confirms the order for dispatch and issues an invoice due in 30 days." },
  SHIPPED: { label: "Mark as shipped", done: "marked as shipped", confirm: "Confirm the goods have left the warehouse." },
  DELIVERED: { label: "Mark as delivered", done: "marked as delivered", confirm: "Confirm the customer has received the goods." },
  CANCELLED: { label: "Cancel order", done: "cancelled", confirm: "Reserved stock returns to inventory and any unpaid invoice is voided. This can't be undone." },
  PENDING: { label: "Reopen", done: "reopened", confirm: "" },
};

const STEPS: { status: OrderStatus; label: string; hint: string }[] = [
  { status: "PENDING", label: "Placed", hint: "Stock reserved" },
  { status: "APPROVED", label: "Approved", hint: "Invoice issued" },
  { status: "SHIPPED", label: "Shipped", hint: "In transit" },
  { status: "DELIVERED", label: "Delivered", hint: "Received" },
];

function Progress({ status }: { status: OrderStatus }) {
  const reached = STEPS.findIndex((s) => s.status === status);
  return (
    <ol className="stepper-bar" aria-label="Order progress" style={{ listStyle: "none", margin: 0 }}>
      {STEPS.map((s, i) => {
        const state = i < reached || (i === reached && i === STEPS.length - 1) ? "done" : i === reached ? "current" : "";
        return (
          <li key={s.status} className={`step ${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="step-dot">{state === "done" && <Icon.check size={12} strokeWidth={3} />}</span>
            <div><div className="step-label">{s.label}</div><div className="step-hint">{s.hint}</div></div>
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
  if (order.error) return <ErrorBox error={order.error} onRetry={order.reload} />;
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
      <PageHeader
        title={o.order_number}
        badge={<Badge value={o.status} />}
        subtitle={<>{o.company_name} · Placed {fmtDate(o.created_at)} by {o.placed_by_email}</>}
        actions={<>
          {canCancel && <button className="btn danger-outline" onClick={() => setPending("CANCELLED")}>Cancel order</button>}
          {primary.map((s) => (
            <button key={s} className="btn primary" onClick={() => setPending(s)}>
              {s === "SHIPPED" ? <Icon.truck size={16} /> : <Icon.check size={16} />}{ACTION[s].label}
            </button>
          ))}
        </>}
      />

      {o.status === "CANCELLED" ? (
        <div className="alert error"><Icon.alert size={16} /><span className="grow"><b>Order cancelled.</b> {o.cancel_reason}</span></div>
      ) : (
        <div className="card" style={{ marginBottom: 16 }}><Progress status={o.status} /></div>
      )}

      <div className="order-layout">
        <div className="table-card" style={{ marginBottom: 0 }}>
          <div className="section-head"><h2>Line items</h2><span className="muted small">{plural(o.items.length, "product")}</span></div>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr><th>Product</th><th className="num">Unit price</th><th className="num hide-sm">VAT</th><th className="num">Qty</th><th className="num">Amount</th></tr>
              </thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id}>
                    <td><div className="cell-main">{i.product_name}</div><div className="sku">{i.sku}</div></td>
                    <td className="num">
                      {money(i.unit_price)}
                      {Number(i.discount_percent) > 0 && <div className="cell-sub"><s>{money(i.list_price)}</s> −{pct(i.discount_percent, false)}</div>}
                    </td>
                    <td className="num muted hide-sm">{pct(i.vat_rate)}</td>
                    <td className="num">{i.quantity}</td>
                    <td className="num cell-main">{money(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td className="hide-sm" /><td colSpan={3} className="num muted">Subtotal</td><td className="num">{money(o.subtotal)}</td></tr>
                <tr><td className="hide-sm" /><td colSpan={3} className="num muted">VAT</td><td className="num">{money(o.tax_amount)}</td></tr>
                <tr className="grand"><td className="hide-sm" /><td colSpan={3} className="num">Total</td><td className="num">{money(o.total)}</td></tr>
              </tfoot>
            </table>
          </div>
        </div>

        <aside>
          <div className="card card-pad">
          <h2 style={{ marginBottom: 6 }}>Order details</h2>
          <div className="facts">
            <div className="fact"><span>Customer</span><span>{o.company_name}</span></div>
            <div className="fact"><span>Placed by</span><span>{o.placed_by_email}</span></div>
            <div className="fact"><span>Placed on</span><span>{fmtDate(o.created_at)}</span></div>
            <div className="fact"><span>Last updated</span><span>{fmtDate(o.updated_at)}</span></div>
            <div className="fact">
              <span>Invoice</span>
              <span>{o.invoice_id ? <Link to={`/invoices?highlight=${o.invoice_id}`}>View invoice</Link> : <span className="muted">Issued on approval</span>}</span>
            </div>
          </div>
          {o.notes && <div className="alert info" style={{ marginTop: 14, marginBottom: 0 }}><span className="grow"><b>Customer note:</b> {o.notes}</span></div>}
          </div>
          <OrderTimeline orderId={o.id} version={o.updated_at} />
        </aside>
      </div>

      {pending && (
        <Modal
          title={pending === "CANCELLED" ? `Cancel ${o.order_number}?` : `${ACTION[pending].label}: ${o.order_number}`}
          submitLabel={ACTION[pending].label}
          cancelLabel={pending === "CANCELLED" ? "Keep order" : "Cancel"}
          danger={pending === "CANCELLED"}
          busy={action.busy}
          error={action.error}
          onClose={close}
          onSubmit={confirm}
        >
          <p>{ACTION[pending].confirm}</p>
          {pending === "CANCELLED" && (
            <label>
              Reason <span className="hint">Visible to the customer and recorded in the audit log</span>
              <textarea required data-autofocus value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
        </Modal>
      )}
    </>
  );
}
