import { useState } from "react";
import { Link } from "react-router-dom";
import { api, describeError, download, fmtDay, money, plural } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, Modal, PageHeader, Pager, Segmented, Skeleton, Stat, useAction, useLoad, useToast } from "../components/ui";
import type { Invoice, InvoiceSummary, Page } from "../types";
import { useFilters } from "../useFilters";

export default function Invoices() {
  const { hasRole } = useAuth();
  const toast = useToast();
  const { get, set, page, setPage } = useFilters();
  const highlight = Number(get("highlight"));
  const status = get("status", ["UNPAID", "OVERDUE", "PAID", "VOID", "REFUND_DUE", "REFUNDED"]);
  const query = new URLSearchParams({ page: String(page), page_size: "25" });
  if (status === "OVERDUE") query.set("overdue", "true");
  else if (status) query.set("status", status);
  const invoices = useLoad(() => api.get<Page<Invoice>>(`/invoices?${query}`), [status, page]);
  const summary = useLoad(() => api.get<InvoiceSummary>("/invoices/summary"), []);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const action = useAction();
  const isAdmin = hasRole("ADMIN");
  const refunding = paying?.status === "REFUND_DUE";
  const internal = hasRole("ADMIN", "STAFF");

  const rows = invoices.data?.items ?? [];
  const sm = summary.data;

  // "View invoice" on an order links here; older invoices aren't on the first page.
  const fetchLinked = highlight > 0 && !!invoices.data && !rows.some((i) => i.id === highlight);
  const linked = useLoad(async () => (fetchLinked ? api.get<Invoice>(`/invoices/${highlight}`) : null), [highlight, fetchLinked]);
  const shown = fetchLinked && linked.data?.id === highlight ? [linked.data, ...rows] : rows;

  return (
    <>
      <PageHeader title="Invoices" subtitle="Invoices are issued automatically when an order is approved. Payment terms: 30 days." />
      {sm && (
        <div className="stats three">
          <Stat tone="blue" icon={<Icon.invoice size={20} />} label="Outstanding" value={money(sm.outstanding_amount)} note={plural(sm.unpaid, "unpaid invoice")} />
          <Stat tone="red" icon={<Icon.audit size={20} />} label="Overdue" value={sm.overdue} note="Past the due date" attn={sm.overdue > 0} />
          <Stat tone="green" icon={<Icon.check size={20} />} label="Paid" value={sm.paid} note="All time" />
        </div>
      )}
      <div className="toolbar">
        <Segmented label="Status" value={status} onChange={(v) => set({ status: v, highlight: "" })}
          options={[["", "All", sm?.total], ["UNPAID", "Unpaid", sm?.unpaid], ["OVERDUE", "Overdue", sm?.overdue], ["PAID", "Paid", sm?.paid], ["VOID", "Void", sm?.void], ["REFUND_DUE", "Refund due", sm?.refund_due], ["REFUNDED", "Refunded", sm?.refunded]]} />
      </div>
      <ErrorBox error={invoices.error} onRetry={invoices.reload} />
      <ErrorBox error={linked.error} onRetry={linked.reload} />
      {invoices.loading && !invoices.data && <Skeleton />}
      {invoices.data && (
        <div className="table-card">
          {shown.length === 0 ? (
            <Empty standalone={false} icon={<Icon.invoice />} title="No invoices"
              action={status && <button type="button" className="btn" onClick={() => set({ status: "" })}>Show all invoices</button>}>Invoices appear here once an order is approved.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th><th>Order</th>{internal && <th>Customer</th>}<th className="hide-sm">Issued</th><th>Due</th>
                    <th>Status</th><th className="num">Amount</th><th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((inv) => (
                    <tr key={inv.id} className={inv.id === highlight ? "highlight" : undefined}>
                      <td className="cell-main nowrap">{inv.invoice_number}</td>
                      <td className="nowrap"><Link to={`/orders/${inv.order_id}`}>{inv.order_number}</Link></td>
                      {internal && <td>{inv.company_name}</td>}
                      <td className="muted hide-sm nowrap">{fmtDay(inv.issued_on)}</td>
                      <td className={`nowrap ${inv.is_overdue ? "" : "muted"}`}>{fmtDay(inv.due_on)}</td>
                      <td><Badge value={inv.is_overdue ? "OVERDUE" : inv.status} /></td>
                      <td className="num cell-main">{money(inv.amount)}</td>
                      <td className="num">
                        <div className="row-actions">
                          <button className="icon-btn" title="Download PDF" aria-label={`Download ${inv.invoice_number} as PDF`}
                            onClick={() => download(`/invoices/${inv.id}/pdf`, `${inv.invoice_number}.pdf`).catch((e) => toast(describeError(e), "error"))}>
                            <Icon.download size={17} />
                          </button>
                          {isAdmin && inv.status === "UNPAID" && <button className="btn small" onClick={() => setPaying(inv)}>Record payment</button>}
                          {isAdmin && inv.status === "REFUND_DUE" && <button className="btn small" onClick={() => setPaying(inv)}>Record refund</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={page} total={invoices.data.total} pageSize={invoices.data.page_size} onPage={setPage} noun="invoices" />
        </div>
      )}

      {paying && (
        <Modal
          title={`Record ${refunding ? "refund" : "payment"} for ${paying.invoice_number}`}
          submitLabel={refunding ? "Record refund" : "Record payment"}
          busy={action.busy}
          error={action.error}
          onClose={() => { setPaying(null); action.reset(); }}
          onSubmit={() => action.run(async () => {
            await api.post(`/invoices/${paying.id}/${refunding ? "refund" : "pay"}`);
            toast(`${refunding ? "Refund" : "Payment"} recorded for ${paying.invoice_number}`);
            invoices.reload();
            linked.reload();
            summary.reload();
          }, () => setPaying(null))}
        >
          {refunding
            ? <p>Confirm that <b>{money(paying.amount)}</b> has been returned to <b>{paying.company_name}</b>. The invoice will be marked as refunded.</p>
            : <p>Confirm that <b>{paying.company_name}</b> has paid <b>{money(paying.amount)}</b>. The invoice will be marked as paid.</p>}
        </Modal>
      )}
    </>
  );
}
