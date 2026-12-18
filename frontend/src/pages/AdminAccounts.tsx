import { useState, type FormEvent } from "react";
import { useOutletContext, useSearchParams } from "react-router-dom";
import { api, fmtDate, money, pct } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import type { LayoutContext } from "../components/Layout";
import { Badge, Empty, ErrorBox, Modal, PageHeader, Segmented, Skeleton, initials, avatarTone, useAction, useLoad, useToast } from "../components/ui";
import type { Company, Role, User } from "../types";

const EMPTY_USER = { email: "", full_name: "", password: "", role: "CUSTOMER" as Role, company_id: "" };
type Target = { path: string; name: string; kind: "company" | "user"; reload: () => void };
type Tab = "applications" | "companies" | "users";

export default function AdminAccounts() {
  const { user: me } = useAuth();
  const toast = useToast();
  const { refreshPending } = useOutletContext<LayoutContext>();
  const [params] = useSearchParams();
  const users = useLoad(() => api.get<User[]>("/users"), []);
  const companies = useLoad(() => api.get<Company[]>("/companies"), []);
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) ?? "companies");
  const [showForm, setShowForm] = useState(false);
  const [uf, setUf] = useState(EMPTY_USER);
  const [cf, setCf] = useState({ name: "", tax_id: "" });
  const [reviewing, setReviewing] = useState<{ company: Company; decision: "approve" | "reject" } | null>(null);
  const [reason, setReason] = useState("");
  const [terms, setTerms] = useState<{ company: Company; discount: string; limit: string } | null>(null);
  const [deactivating, setDeactivating] = useState<Target | null>(null);
  const deactivation = useAction();
  const termsAction = useAction();
  const action = useAction();
  const review = useAction();

  const all = companies.data ?? [];
  const applications = all.filter((c) => c.approval_status === "PENDING");
  const customers = all.filter((c) => c.approval_status !== "PENDING");
  const companyById = new Map(all.map((c) => [c.id, c.name]));
  const buyersOf = (cid: number) => users.data?.filter((u) => u.company_id === cid) ?? [];

  const switchTab = (t: string) => { setTab(t as Tab); setShowForm(false); action.reset(); };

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

  const setActive = async (t: Target, active: boolean) => {
    await api.patch(t.path, { is_active: active });
    toast(`${t.name} ${active ? "reactivated" : "deactivated"}`);
    t.reload();
  };

  /** Reactivating is harmless; deactivating signs people out, so it asks first. */
  const toggle = (t: Target, isActive: boolean) => {
    if (!isActive) return action.run(() => setActive(t, true));
    deactivation.reset();
    setDeactivating(t);
  };

  const decide = () => {
    if (!reviewing) return;
    const { company, decision } = reviewing;
    review.run(async () => {
      await api.post(`/companies/${company.id}/${decision}`, decision === "reject" ? { reason } : undefined);
      toast(decision === "approve" ? `${company.name} approved — they can now sign in` : `${company.name} application rejected`);
      companies.reload();
      refreshPending(); // sidebar badge
    }, () => { setReviewing(null); setReason(""); });
  };

  const companyStatus = (c: Company) =>
    c.approval_status === "REJECTED" ? <Badge value="REJECTED" text="Rejected" tone="red" />
      : c.is_active ? <Badge value="ACTIVE" text="Active" tone="green" />
      : <Badge value="INACTIVE" text="Deactivated" tone="grey" />;

  return (
    <>
      <PageHeader
        title="Customers & users"
        subtitle="Review trade account applications, manage customer companies and staff access."
        actions={tab !== "applications" && (
          <button className="btn primary" onClick={() => { setShowForm(!showForm); action.reset(); }}>
            <Icon.plus size={16} /> {tab === "users" ? "Invite user" : "New customer"}
          </button>
        )}
      />
      <div className="toolbar">
        <Segmented label="Section" value={tab} onChange={switchTab} options={[
          ["applications", "Applications", applications.length],
          ["companies", "Customers", customers.length],
          ["users", "Users", users.data?.length ?? 0],
        ]} />
      </div>
      <ErrorBox error={action.error} />
      <ErrorBox error={companies.error} onRetry={companies.reload} />
      <ErrorBox error={users.error} onRetry={users.reload} />
      {companies.loading && !companies.data && <Skeleton />}

      {/* ---------- Applications ---------- */}
      {companies.data && tab === "applications" && (
        <div className="table-card">
          {applications.length === 0 ? (
            <Empty standalone={false} icon={<Icon.check />} title="No pending applications">New trade account applications from the signup page appear here.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Business</th><th>Applicant</th><th className="hide-sm">VAT number</th><th className="hide-sm">Applied</th><th /></tr></thead>
                <tbody>
                  {applications.map((c) => {
                    const applicant = buyersOf(c.id)[0];
                    return (
                      <tr key={c.id}>
                        <td><div className="cell-main">{c.name}</div>{c.billing_address && <div className="cell-sub">{c.billing_address}</div>}</td>
                        <td>{applicant ? <><div>{applicant.full_name} {applicant.email_verified ? <Badge value="V" text="Email confirmed" tone="green" /> : <Badge value="U" text="Email not confirmed" tone="amber" />}</div><div className="cell-sub">{applicant.email}</div></> : "—"}</td>
                        <td className="muted hide-sm">{c.tax_id ?? "—"}</td>
                        <td className="muted hide-sm nowrap">{fmtDate(c.created_at)}</td>
                        <td>
                          <div className="row-actions">
                            <button className="btn small danger-outline" onClick={() => { setReviewing({ company: c, decision: "reject" }); review.reset(); }}>Reject</button>
                            <button className="btn small primary" disabled={!applicant?.email_verified} title={applicant?.email_verified ? undefined : "Waiting for the applicant to confirm their email"} onClick={() => { setReviewing({ company: c, decision: "approve" }); review.reset(); }}>Approve</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ---------- Customers ---------- */}
      {companies.data && tab === "companies" && (
        <>
          {showForm && (
            <form className="card drawer" onSubmit={createCompany}>
              <h2>New customer</h2>
              <p className="page-sub">Customers created here are approved immediately.</p>
              <div className="form-grid">
                <label>Company name<input required minLength={2} value={cf.name} onChange={(e) => setCf({ ...cf, name: e.target.value })} /></label>
                <label>VAT number <span className="hint">Optional</span><input value={cf.tax_id} onChange={(e) => setCf({ ...cf, tax_id: e.target.value })} /></label>
                <div className="form-actions">
                  <button type="button" className="btn" onClick={() => setShowForm(false)}>Cancel</button>
                  <button className="btn primary" disabled={action.busy}>Create customer</button>
                </div>
              </div>
            </form>
          )}
          <div className="table-card">
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Company</th><th className="hide-sm">VAT number</th><th className="num">Discount</th><th className="num">Credit limit</th><th className="num hide-sm">Buyers</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id} className={c.is_active && c.approval_status === "APPROVED" ? undefined : "inactive"}>
                      <td><div className="cell-main">{c.name}</div>{c.rejection_reason ? <div className="cell-sub">Rejected: {c.rejection_reason}</div> : c.billing_address && <div className="cell-sub">{c.billing_address}</div>}</td>
                      <td className="muted hide-sm">{c.tax_id ?? "—"}</td>
                      <td className="num">{Number(c.discount_percent) ? pct(c.discount_percent, false) : <span className="muted">—</span>}</td>
                      <td className="num">{c.credit_limit ? money(c.credit_limit) : <span className="muted">No limit</span>}</td>
                      <td className="num hide-sm">{buyersOf(c.id).length}</td>
                      <td>{companyStatus(c)}</td>
                      <td className="num">
                        {c.approval_status === "APPROVED" && (
                          <div className="row-actions">
                          <button className="btn small" onClick={() => { termsAction.reset(); setTerms({ company: c, discount: String(Number(c.discount_percent)), limit: c.credit_limit ?? "" }); }}>Edit terms</button>
                          <button className="btn small ghost" disabled={action.busy}
                            onClick={() => toggle({ path: `/companies/${c.id}`, name: c.name, kind: "company", reload: companies.reload }, c.is_active)}>
                            {c.is_active ? "Deactivate" : "Reactivate"}
                          </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {terms && (
        <Modal title={`Trading terms: ${terms.company.name}`} submitLabel="Save terms" busy={termsAction.busy} error={termsAction.error}
          onClose={() => setTerms(null)}
          onSubmit={() => termsAction.run(async () => {
            await api.patch(`/companies/${terms.company.id}`, { discount_percent: terms.discount || "0", credit_limit: terms.limit === "" ? null : terms.limit });
            toast(`Terms updated for ${terms.company.name}`);
            companies.reload();
          }, () => setTerms(null))}>
          <p>Applies to new orders only. Existing orders keep the prices they were placed at.</p>
          <div className="two">
            <label>Discount (%) <span className="hint">0–50, off list price</span>
              <input type="number" min="0" max="50" step="0.01" value={terms.discount} onChange={(e) => setTerms({ ...terms, discount: e.target.value })} />
            </label>
            <label>Credit limit (EUR) <span className="hint">Empty = no limit</span>
              <input type="number" min="0" step="0.01" value={terms.limit} onChange={(e) => setTerms({ ...terms, limit: e.target.value })} />
            </label>
          </div>
        </Modal>
      )}

      {/* ---------- Users ---------- */}
      {users.data && companies.data && tab === "users" && (
        <>
          {showForm && (
            <form className="card drawer" onSubmit={createUser}>
              <h2>Invite user</h2>
              <p className="page-sub">Share the temporary password with the user securely.</p>
              <div className="form-grid">
                <label>Full name<input required value={uf.full_name} onChange={(e) => setUf({ ...uf, full_name: e.target.value })} /></label>
                <label>Email<input type="email" required value={uf.email} onChange={(e) => setUf({ ...uf, email: e.target.value })} /></label>
                <label>Temporary password<input type="password" required minLength={8} value={uf.password} onChange={(e) => setUf({ ...uf, password: e.target.value })} /></label>
                <label>Role
                  <select value={uf.role} onChange={(e) => setUf({ ...uf, role: e.target.value as Role })}>
                    <option value="CUSTOMER">Buyer</option><option value="STAFF">Operations staff</option><option value="ADMIN">Administrator</option>
                  </select>
                </label>
                {uf.role === "CUSTOMER" && (
                  <label>Company
                    <select required value={uf.company_id} onChange={(e) => setUf({ ...uf, company_id: e.target.value })}>
                      <option value="">Select a company</option>
                      {customers.filter((c) => c.is_active && c.approval_status === "APPROVED").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </label>
                )}
                <div className="form-actions">
                  <button type="button" className="btn" onClick={() => setShowForm(false)}>Cancel</button>
                  <button className="btn primary" disabled={action.busy}>Create user</button>
                </div>
              </div>
            </form>
          )}
          <div className="table-card">
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Name</th><th>Role</th><th className="hide-sm">Organisation</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {users.data.map((u) => (
                    <tr key={u.id} className={u.is_active ? undefined : "inactive"}>
                      <td>
                        <div className="person">
                          <span className={`avatar ${avatarTone(u.full_name)}`}>{initials(u.full_name)}</span>
                          <div><div className="cell-main">{u.full_name}{u.id === me?.id && <span className="muted"> (you)</span>}</div><div className="cell-sub">{u.email}</div></div>
                        </div>
                      </td>
                      <td><Badge value={u.role} /></td>
                      <td className="hide-sm">{u.company_id ? companyById.get(u.company_id) : <span className="muted">ArrowDistrib</span>}</td>
                      <td>{u.is_active ? <Badge value="ACTIVE" text="Active" tone="green" /> : <Badge value="INACTIVE" text="Deactivated" tone="grey" />}</td>
                      <td className="num">
                        {u.id !== me?.id && (
                          <button className="btn small ghost" disabled={action.busy}
                            onClick={() => toggle({ path: `/users/${u.id}`, name: u.full_name, kind: "user", reload: users.reload }, u.is_active)}>
                            {u.is_active ? "Deactivate" : "Reactivate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {deactivating && (
        <Modal title={`Deactivate ${deactivating.name}?`} submitLabel="Deactivate" danger
          busy={deactivation.busy} error={deactivation.error} onClose={() => setDeactivating(null)}
          onSubmit={() => deactivation.run(() => setActive(deactivating, false), () => setDeactivating(null))}>
          <p>{deactivating.kind === "company"
            ? "All of this company's buyers lose access straight away. Existing orders and invoices are kept."
            : "They are signed out and can't sign in again."} You can reactivate the {deactivating.kind} at any time.</p>
        </Modal>
      )}

      {reviewing && (
        <Modal
          title={reviewing.decision === "approve" ? `Approve ${reviewing.company.name}?` : `Reject ${reviewing.company.name}?`}
          submitLabel={reviewing.decision === "approve" ? "Approve account" : "Reject application"}
          danger={reviewing.decision === "reject"}
          busy={review.busy}
          error={review.error}
          onClose={() => { setReviewing(null); setReason(""); }}
          onSubmit={decide}
        >
          {reviewing.decision === "approve" ? (
            <p>The applicant gets an email and can sign in and order straight away. You can set their discount and credit limit under Customers.</p>
          ) : (
            <>
              <p>The applicant is emailed this reason and won't be able to sign in.</p>
              <label>Reason<textarea required minLength={3} data-autofocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Outside our delivery area" /></label>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
