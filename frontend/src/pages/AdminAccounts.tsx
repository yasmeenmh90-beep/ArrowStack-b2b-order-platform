import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { Badge, ErrorBox, PageHeader, Skeleton, initials, useAction, useLoad, useToast } from "../components/ui";
import type { Company, Role, User } from "../types";

const EMPTY_USER = { email: "", full_name: "", password: "", role: "CUSTOMER" as Role, company_id: "" };
const ROLE_TEXT: Record<Role, string> = { ADMIN: "Administrator", STAFF: "Operations", CUSTOMER: "Buyer" };

export default function AdminAccounts() {
  const { user: me } = useAuth();
  const toast = useToast();
  const users = useLoad(() => api.get<User[]>("/users"), []);
  const companies = useLoad(() => api.get<Company[]>("/companies"), []);
  const [tab, setTab] = useState<"users" | "companies">("users");
  const [showForm, setShowForm] = useState(false);
  const [uf, setUf] = useState(EMPTY_USER);
  const [cf, setCf] = useState({ name: "", tax_id: "" });
  const action = useAction();

  const companyById = new Map(companies.data?.map((c) => [c.id, c.name]));

  const createUser = (e: FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      await api.post("/users", { ...uf, company_id: uf.role === "CUSTOMER" ? Number(uf.company_id) || null : null });
      toast(`Account created for ${uf.email}`);
      setUf(EMPTY_USER);
      setShowForm(false);
      users.reload();
    });
  };

  const createCompany = (e: FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      await api.post("/companies", { name: cf.name, tax_id: cf.tax_id || null });
      toast(`${cf.name} added`);
      setCf({ name: "", tax_id: "" });
      setShowForm(false);
      companies.reload();
    });
  };

  const toggle = (path: string, active: boolean, label: string, reload: () => void) =>
    action.run(async () => {
      await api.patch(path, { is_active: !active });
      toast(`${label} ${active ? "deactivated" : "reactivated"}`);
      reload();
    });

  return (
    <>
      <PageHeader
        title="Users & companies"
        subtitle="Buyers belong to a customer company and only see that company's orders."
        actions={<button className="btn primary" onClick={() => { setShowForm(!showForm); action.reset(); }}>
          <Icon.plus size={16} /> {tab === "users" ? "Add user" : "Add company"}
        </button>}
      />
      <div className="tabs" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === "users"} onClick={() => { setTab("users"); setShowForm(false); }}>
          Users<span className="count">{users.data?.length ?? ""}</span>
        </button>
        <button className="tab" role="tab" aria-selected={tab === "companies"} onClick={() => { setTab("companies"); setShowForm(false); }}>
          Customer companies<span className="count">{companies.data?.length ?? ""}</span>
        </button>
      </div>
      <ErrorBox error={action.error ?? users.error ?? companies.error} />

      {tab === "users" && (
        <>
          {showForm && (
            <form className="panel drawer" onSubmit={createUser}>
              <h2>New user</h2>
              <div className="form-grid">
                <label>Full name<input required value={uf.full_name} onChange={(e) => setUf({ ...uf, full_name: e.target.value })} /></label>
                <label>Email<input type="email" required value={uf.email} onChange={(e) => setUf({ ...uf, email: e.target.value })} /></label>
                <label>Temporary password<input type="password" required minLength={8} value={uf.password} onChange={(e) => setUf({ ...uf, password: e.target.value })} /></label>
                <label>Role
                  <select value={uf.role} onChange={(e) => setUf({ ...uf, role: e.target.value as Role })}>
                    <option value="CUSTOMER">Buyer (customer)</option><option value="STAFF">Operations staff</option><option value="ADMIN">Administrator</option>
                  </select>
                </label>
                {uf.role === "CUSTOMER" && (
                  <label>Company
                    <select required value={uf.company_id} onChange={(e) => setUf({ ...uf, company_id: e.target.value })}>
                      <option value="">Choose a company</option>
                      {companies.data?.filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </label>
                )}
                <div className="form-actions">
                  <button type="button" className="btn ghost" onClick={() => setShowForm(false)}>Discard</button>
                  <button className="btn primary" disabled={action.busy}>Create account</button>
                </div>
              </div>
            </form>
          )}
          {!users.data ? <Skeleton /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Person</th><th>Role</th><th>Company</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {users.data.map((u) => (
                    <tr key={u.id} className={u.is_active ? undefined : "inactive"}>
                      <td>
                        <div className="person">
                          <div className="avatar">{initials(u.full_name)}</div>
                          <div><div className="cell-main">{u.full_name}{u.id === me?.id && <span className="muted"> (you)</span>}</div><div className="cell-sub">{u.email}</div></div>
                        </div>
                      </td>
                      <td><Badge value={u.role} /> <span className="muted small">{ROLE_TEXT[u.role]}</span></td>
                      <td>{u.company_id ? companyById.get(u.company_id) : <span className="muted">ArrowDistrib</span>}</td>
                      <td>{u.is_active ? "Active" : "Deactivated"}</td>
                      <td className="num">
                        {u.id !== me?.id && (
                          <button className="btn small ghost" disabled={action.busy}
                            onClick={() => toggle(`/users/${u.id}`, u.is_active, u.full_name, users.reload)}>
                            {u.is_active ? "Deactivate" : "Reactivate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === "companies" && (
        <>
          {showForm && (
            <form className="panel drawer" onSubmit={createCompany}>
              <h2>New customer company</h2>
              <div className="form-grid">
                <label>Company name<input required minLength={2} value={cf.name} onChange={(e) => setCf({ ...cf, name: e.target.value })} /></label>
                <label>VAT number <span className="hint">Optional</span><input value={cf.tax_id} onChange={(e) => setCf({ ...cf, tax_id: e.target.value })} /></label>
                <div className="form-actions">
                  <button type="button" className="btn ghost" onClick={() => setShowForm(false)}>Discard</button>
                  <button className="btn primary" disabled={action.busy}>Add company</button>
                </div>
              </div>
            </form>
          )}
          {!companies.data ? <Skeleton /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Company</th><th>VAT number</th><th>Buyers</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {companies.data.map((c) => (
                    <tr key={c.id} className={c.is_active ? undefined : "inactive"}>
                      <td><div className="cell-main">{c.name}</div>{c.billing_address && <div className="cell-sub">{c.billing_address}</div>}</td>
                      <td className="muted">{c.tax_id ?? "—"}</td>
                      <td>{users.data?.filter((u) => u.company_id === c.id).length ?? 0}</td>
                      <td>{c.is_active ? "Active" : "Deactivated — buyers can't sign in"}</td>
                      <td className="num">
                        <button className="btn small ghost" disabled={action.busy}
                          onClick={() => toggle(`/companies/${c.id}`, c.is_active, c.name, companies.reload)}>
                          {c.is_active ? "Deactivate" : "Reactivate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
