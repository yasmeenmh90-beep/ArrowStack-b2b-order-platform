import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, money } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, Modal, PageHeader, Skeleton, useAction, useLoad, useToast } from "../components/ui";
import type { Invoice } from "../types";

const fmtDay = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function Invoices() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const highlight = Number(params.get("highlight"));
  const [status, setStatus] = useState(params.get("status") ?? "");
  const invoices = useLoad(() => api.get<Invoice[]>(`/invoices${status ? `?status=${status}` : ""}`), [status]);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const action = useAction();
  const isAdmin = hasRole("ADMIN");
  const internal = hasRole("ADMIN", "STAFF");

  const outstanding = invoices.data?.filter((i) => i.status === "UNPAID").reduce((s, i) => s + Number(i.amount), 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle={invoices.data ? <>Outstanding: <strong>{money(outstanding)}</strong>. Payment terms are 30 days.</> : undefined}
      />
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Status">
          {[["", "All"], ["UNPAID", "Unpaid"], ["PAID", "Paid"], ["VOID", "Void"]].map(([v, l]) => (
            <button key={v} className="chip" aria-pressed={status === v} onClick={() => setStatus(v)}>{l}</button>
          ))}
        </div>
      </div>
      <ErrorBox error={invoices.error} />
      {invoices.loading && !invoices.data && <Skeleton />}
      {invoices.data?.length === 0 && (
        <Empty icon={<Icon.invoice />} title="No invoices yet">
          An invoice is issued automatically when an order is approved.
        </Empty>
      )}
      {!!invoices.data?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice</th>{internal && <th>Customer</th>}<th>Issued</th><th>Due</th>
                <th>Status</th><th className="num">Amount</th>{isAdmin && <th />}
              </tr>
            </thead>
            <tbody>
              {invoices.data.map((inv) => (
                <tr key={inv.id} className={inv.id === highlight ? "highlight" : undefined}>
                  <td>
                    <div className="cell-main">{inv.invoice_number}</div>
                    <div className="cell-sub">for <Link to={`/orders/${inv.order_id}`}>{inv.order_number}</Link></div>
                  </td>
                  {internal && <td>{inv.company_name}</td>}
                  <td className="muted">{fmtDay(inv.issued_on)}</td>
                  <td className={inv.is_overdue ? "" : "muted"}>{fmtDay(inv.due_on)}</td>
                  <td><Badge value={inv.is_overdue ? "OVERDUE" : inv.status} /></td>
                  <td className="num cell-main">{money(inv.amount)}</td>
                  {isAdmin && (
                    <td className="num">
                      {inv.status === "UNPAID" && <button className="btn small" onClick={() => setPaying(inv)}>Record payment</button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {paying && (
        <Modal
          title={`Record payment for ${paying.invoice_number}?`}
          submitLabel="Record payment"
          busy={action.busy}
          error={action.error}
          onClose={() => { setPaying(null); action.reset(); }}
          onSubmit={() => action.run(async () => {
            await api.post(`/invoices/${paying.id}/pay`);
            toast(`Payment recorded for ${paying.invoice_number}`);
            invoices.reload();
          }, () => setPaying(null))}
        >
          <p>{paying.company_name} paid <strong>{money(paying.amount)}</strong>. This can't be undone from the app.</p>
        </Modal>
      )}
    </>
  );
}
