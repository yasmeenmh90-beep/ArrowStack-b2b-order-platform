import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, money } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { Invoice } from "../types";

export default function Invoices() {
  const { hasRole } = useAuth();
  const [params] = useSearchParams();
  const highlight = Number(params.get("highlight"));
  const [status, setStatus] = useState(params.get("status") ?? "");
  const invoices = useLoad(
    () => api.get<Invoice[]>(`/invoices${status ? `?status=${status}` : ""}`),
    [status],
  );
  const [error, setError] = useState<unknown>(null);
  const isAdmin = hasRole("ADMIN");
  const internal = hasRole("ADMIN", "STAFF");

  const pay = async (inv: Invoice) => {
    if (!window.confirm(`Mark ${inv.invoice_number} (${money(inv.amount)}) as paid?`)) return;
    setError(null);
    try {
      await api.post(`/invoices/${inv.id}/pay`);
      invoices.reload();
    } catch (e) {
      setError(e);
    }
  };

  return (
    <>
      <PageHeader title="Invoices" />
      <div className="filters">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option>UNPAID</option>
          <option>PAID</option>
          <option>VOID</option>
        </select>
      </div>
      <ErrorBox error={error ?? invoices.error} />
      {invoices.data?.length === 0 && <Empty>No invoices. Invoices are issued when an order is approved.</Empty>}
      {!!invoices.data?.length && (
        <table className="table">
          <thead>
            <tr>
              <th>Invoice</th><th>Order</th>{internal && <th>Company</th>}<th>Issued</th><th>Due</th>
              <th>Status</th><th className="num">Amount</th>{isAdmin && <th />}
            </tr>
          </thead>
          <tbody>
            {invoices.data.map((inv) => (
              <tr key={inv.id} className={inv.id === highlight ? "highlight" : undefined}>
                <td>{inv.invoice_number}</td>
                <td><Link to={`/orders/${inv.order_id}`}>{inv.order_number}</Link></td>
                {internal && <td>{inv.company_name}</td>}
                <td>{inv.issued_on}</td>
                <td>{inv.due_on}</td>
                <td><Badge value={inv.status} /> {inv.is_overdue && <Badge value="OVERDUE" />}</td>
                <td className="num">{money(inv.amount)}</td>
                {isAdmin && (
                  <td>
                    {inv.status === "UNPAID" && (
                      <button className="btn small" onClick={() => pay(inv)}>Mark paid</button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
