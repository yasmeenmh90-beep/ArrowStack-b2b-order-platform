import { api, fmtDate, money } from "../api";
import { Icon } from "./icons";
import { useLoad } from "./ui";

type Event = { at: string; action: string; actor: string; details: Record<string, unknown> | null };

const STATUS_TEXT: Record<string, string> = {
  APPROVED: "Approved the order", SHIPPED: "Marked as shipped", DELIVERED: "Marked as delivered", CANCELLED: "Cancelled the order",
};

const STATUS_ICON: Record<string, keyof typeof Icon> = { SHIPPED: "truck", DELIVERED: "box", CANCELLED: "x" };

function describe(e: Event): { text: string; note?: string; tone: string; icon: keyof typeof Icon } {
  const d = e.details ?? {};
  if (e.action === "order.placed") {
    const lines = Array.isArray(d.lines) ? d.lines.length : 0;
    return { text: "Placed the order", note: `${lines} line${lines === 1 ? "" : "s"} · ${money(String(d.total ?? 0))}`, tone: "neutral", icon: "orders" };
  }
  if (e.action === "order.status_changed") {
    const to = String(d.to);
    const note = to === "APPROVED" && d.invoice_number ? `Invoice ${d.invoice_number} issued`
      : to === "CANCELLED" ? `${d.reason ?? ""}${d.invoice_voided ? ` · invoice ${d.invoice_voided} voided` : ""}${d.refund_due ? ` · refund due on ${d.refund_due}` : ""}`
      : undefined;
    return { text: STATUS_TEXT[to] ?? `Changed status to ${to}`, note, tone: to === "CANCELLED" ? "bad" : "good", icon: STATUS_ICON[to] ?? "check" };
  }
  return { text: e.action, tone: "neutral", icon: "audit" };
}

/** Who did what to this order, and when, from the audit log. */
export default function OrderTimeline({ orderId, version }: { orderId: number; version: string }) {
  const history = useLoad(() => api.get<Event[]>(`/orders/${orderId}/history`), [orderId, version]);
  if (!history.data?.length) return null;
  return (
    <section className="card card-pad" style={{ marginTop: 16 }}>
      <h2 style={{ marginBottom: 16 }}>Activity</h2>
      <ol className="timeline">
        {history.data.map((e, i) => {
          const { text, note, tone, icon } = describe(e);
          const Glyph = Icon[icon];
          return (
            <li key={i} className={`tl-${tone}`}>
              <span className="tl-dot"><Glyph size={15} strokeWidth={2} /></span>
              <div>
                <div className="tl-text"><b>{e.actor}</b> {text.charAt(0).toLowerCase() + text.slice(1)}</div>
                {note && <div className="tl-note">{note}</div>}
                <time className="tl-time">{fmtDate(e.at)}</time>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
