import { useState } from "react";
import { api, fmtDate } from "../api";
import { ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { AuditLog as Entry, Page } from "../types";

const ENTITY_TYPES = ["order", "invoice", "product", "user", "company"];

export default function AuditLog() {
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), page_size: "50" });
  if (entity) params.set("entity_type", entity);
  if (action) params.set("action", action);
  const logs = useLoad(() => api.get<Page<Entry>>(`/audit-logs?${params}`), [entity, action, page]);
  const data = logs.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <>
      <PageHeader title="Audit log" />
      <p className="muted">Every state change is recorded in the same database transaction as the change itself.</p>
      <div className="filters">
        <select value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }}>
          <option value="">All entities</option>
          {ENTITY_TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <input placeholder="Action prefix, e.g. order. or auth.login" value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1); }} />
      </div>
      <ErrorBox error={logs.error} />
      <table className="table audit">
        <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
        <tbody>
          {data?.items.map((e) => (
            <tr key={e.id}>
              <td className="nowrap">{fmtDate(e.created_at)}</td>
              <td>{e.actor_email ?? <span className="muted">anonymous</span>}</td>
              <td><code>{e.action}</code></td>
              <td>{e.entity_type}{e.entity_id ? ` #${e.entity_id}` : ""}</td>
              <td><code className="details">{e.details ? JSON.stringify(e.details) : ""}</code></td>
            </tr>
          ))}
        </tbody>
      </table>
      {pages > 1 && (
        <div className="pager">
          <button className="btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
          <span>Page {page} of {pages}</span>
          <button className="btn small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}
