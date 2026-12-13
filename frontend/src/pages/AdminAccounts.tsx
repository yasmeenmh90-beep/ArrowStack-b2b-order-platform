import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { Badge, ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { Company, Role, User } from "../types";

const EMPTY_USER = { email: "", full_name: "", password: "", role: "CUSTOMER" as Role, company_id: "" };

export default function AdminAccounts() {
  const { user: me } = useAuth();
  const users = useLoad(() => api.get<User[]>("/users"), []);
  const companies = useLoad(() => api.get<Company[]>("/companies"), []);
  const [error, setError] = useState<unknown>(null);
  const [uf, setUf] = useState(EMPTY_USER);
  const [companyName, setCompanyName] = useState("");

  const companyById = new Map(companies.data?.map((c) => [c.id, c.name]));

  const run = async (fn: () => Promise<unknown>, after: () => void) => {
    setError(null);
    try {
      await fn();
      after();
    } catch (e) {
      setError(e);
    }
  };

  const createUser = (e: FormEvent) => {
    e.preventDefault();
    run(
      () => api.post("/users", { ...uf, company_id: uf.role === "CUSTOMER" ? Number(uf.company_id) || null : null }),
      () => { setUf(EMPTY_USER); users.reload(); },
    );
  };

  const createCompany = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.post("/companies", { name: companyName }), () => { setCompanyName(""); companies.reload(); });
  };

  return (
    <>
      <PageHeader title="Users & companies" />
      <ErrorBox error={error ?? users.error ?? companies.error} />

      <h2>Users</h2>
      <form className="card form-grid" onSubmit={createUser}>
        <label>Email<input type="email" required value={uf.email} onChange={(e) => setUf({ ...uf, email: e.target.value })} /></label>
        <label>Full name<input required value={uf.full_name} onChange={(e) => setUf({ ...uf, full_name: e.target.value })} /></label>
        <label>Password<input type="password" required minLength={8} value={uf.password} onChange={(e) => setUf({ ...uf, password: e.target.value })} /></label>
        <label>Role
          <select value={uf.role} onChange={(e) => setUf({ ...uf, role: e.target.value as Role })}>
            <option>CUSTOMER</option><option>STAFF</option><option>ADMIN</option>
          </select>
        </label>
        {uf.role === "CUSTOMER" && (
          <label>Company
            <select required value={uf.company_id} onChange={(e) => setUf({ ...uf, company_id: e.target.value })}>
              <option value="">Select…</option>
              {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <button className="btn primary">Create user</button>
      </form>
      <table className="table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Company</th><th>Status</th><th /></tr></thead>
        <tbody>
          {users.data?.map((u) => (
            <tr key={u.id} className={u.is_active ? undefined : "inactive"}>
              <td>{u.full_name}</td>
              <td>{u.email}</td>
              <td><Badge value={u.role} /></td>
              <td>{u.company_id ? companyById.get(u.company_id) : "—"}</td>
              <td>{u.is_active ? "Active" : "Inactive"}</td>
              <td>
                {u.id !== me?.id && (
                  <button className="btn small ghost"
                    onClick={() => run(() => api.patch(`/users/${u.id}`, { is_active: !u.is_active }), users.reload)}>
                    {u.is_active ? "Deactivate" : "Activate"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Client companies</h2>
      <form className="card row" onSubmit={createCompany}>
        <input required minLength={2} placeholder="Company name" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
        <button className="btn primary">Add company</button>
      </form>
      <table className="table">
        <thead><tr><th>Name</th><th>Tax ID</th><th>Status</th><th /></tr></thead>
        <tbody>
          {companies.data?.map((c) => (
            <tr key={c.id} className={c.is_active ? undefined : "inactive"}>
              <td>{c.name}</td>
              <td>{c.tax_id ?? "—"}</td>
              <td>{c.is_active ? "Active" : "Inactive (users blocked)"}</td>
              <td>
                <button className="btn small ghost"
                  onClick={() => run(() => api.patch(`/companies/${c.id}`, { is_active: !c.is_active }), companies.reload)}>
                  {c.is_active ? "Deactivate" : "Activate"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
