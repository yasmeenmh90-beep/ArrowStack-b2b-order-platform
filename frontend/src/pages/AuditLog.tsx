import { Link } from "react-router-dom";
import { api, fmtDate, money } from "../api";
import { Icon } from "../components/icons";
import { Empty, ErrorBox, PageHeader, Pager, Segmented, Skeleton, useLoad } from "../components/ui";
import type { AuditLog as Entry, Page } from "../types";
import { useFilters } from "../useFilters";

const ACTION_TEXT: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "order.placed": "Placed order",
  "order.status_changed": "Changed order status",
  "invoice.issued": "Issued invoice",
  "invoice.paid": "Recorded payment",
  "invoice.refund_due": "Refund due",
  "invoice.refunded": "Recorded refund",
  "product.created": "Added product",
  "product.updated": "Edited product",
  "product.stock_adjusted": "Adjusted stock",
  "product.imported": "Imported products",
  "user.created": "Created user",
  "user.updated": "Edited user",
  "company.created": "Added company",
  "company.updated": "Edited company",
  "company.registered": "Applied for trade account",
  "company.approved": "Approved trade account",
  "company.rejected": "Rejected trade account",
  "user.email_verified": "Confirmed email address",
};

const FILTERS: [string, string][] = [
  ["", "All activity"], ["order", "Orders"], ["invoice", "Invoices"], ["product", "Inventory"], ["company", "Customers"], ["user", "Users"],
];

/** Turn the JSON details into short, readable facts. */
function summarize(e: Entry): [string, string][] {
  const d = (e.details ?? {}) as Record<string, unknown>;
  const out: [string, string][] = [];
  const add = (k: string, v: unknown) => v !== undefined && v !== null && v !== "" && out.push([k, String(v)]);
  if (e.action === "order.status_changed") {
    add("order", d.order_number); add("status", `${d.from} → ${d.to}`); add("invoice", d.invoice_number); add("reason", d.reason);
  } else if (e.action === "order.placed") {
    add("order", d.order_number); add("total", money(String(d.total ?? 0)));
    if (Array.isArray(d.lines)) add("lines", (d.lines as { sku: string; qty: number }[]).map((l) => `${l.qty}× ${l.sku}`).join(", "));
  } else if (e.action === "product.stock_adjusted") {
    add("sku", d.sku); add("stock", `${d.from} → ${d.to}`); add("reason", d.reason);
  } else if (e.action === "product.updated") {
    const after = (d.after ?? {}) as Record<string, unknown>;
    const before = (d.before ?? {}) as Record<string, unknown>;
    Object.keys(after).forEach((k) => add(k.replace(/_/g, " "), `${before[k]} → ${after[k]}`));
  } else {
    Object.entries(d).forEach(([k, v]) => typeof v !== "object" && add(k.replace(/_/g, " "), v));
  }
  return out;
}

export default function AuditLog() {
  const { get, set, page, setPage } = useFilters();
  const entity = get("entity_type", FILTERS.map(([v]) => v));
  const params = new URLSearchParams({ page: String(page), page_size: "40" });
  if (entity) params.set("entity_type", entity);
  const logs = useLoad(() => api.get<Page<Entry>>(`/audit-logs?${params}`), [entity, page]);
  const data = logs.data;

  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Who changed what, and when. Each entry is written in the same database transaction as the change it records."
      />
      <div className="toolbar">
        <Segmented label="Filter" value={entity} options={FILTERS} onChange={(v) => set({ entity_type: v })} />
      </div>
      <ErrorBox error={logs.error} onRetry={logs.reload} />
      {logs.loading && !data && <Skeleton rows={8} />}
      {data && (
        <div className="table-card">
          {data.items.length === 0 ? <Empty standalone={false} icon={<Icon.audit />} title="No activity recorded"
            action={entity && <button type="button" className="btn" onClick={() => set({ entity_type: "" })}>Show all activity</button>} /> : (
          <div className="table-scroll" role="region" aria-label="Audit log entries" tabIndex={0}>
          <table className="table">
            <thead><tr><th>When</th><th>Who</th><th>What happened</th><th>Details</th></tr></thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap muted small">{fmtDate(e.created_at)}</td>
                  <td>{e.actor_email ?? <span className="muted">Unknown</span>}</td>
                  <td>
                    <div className="audit-action">{ACTION_TEXT[e.action] ?? e.action}</div>
                    <div className="audit-entity">
                      {e.entity_type === "order" && e.entity_id
                        ? <Link to={`/orders/${e.entity_id}`}>Order #{e.entity_id}</Link>
                        : `${e.entity_type}${e.entity_id ? ` #${e.entity_id}` : ""}`}
                    </div>
                  </td>
                  <td>
                    <div className="kv">
                      {summarize(e).map(([k, v]) => <span key={k}><b>{k}</b>{v}</span>)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          )}
          <Pager page={page} total={data.total} pageSize={data.page_size} onPage={setPage} noun="events" />
        </div>
      )}
    </>
  );
}
