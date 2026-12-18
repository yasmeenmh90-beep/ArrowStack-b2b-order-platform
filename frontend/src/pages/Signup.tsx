import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { ErrorBox, useTitle } from "../components/ui";
import AuthSide, { AuthBrand } from "./AuthSide";
import { homeFor } from "./Login";

const EMPTY = { company_name: "", tax_id: "", billing_address: "", full_name: "", email: "", password: "", confirm: "" };

function strength(pw: string): 0 | 1 | 2 | 3 {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[a-zA-Z]/.test(pw) && /\d/.test(pw)) s++;
  if (pw.length >= 12 || /[^a-zA-Z0-9]/.test(pw)) s++;
  return Math.max(1, s) as 1 | 2 | 3;
}

export default function Signup() {
  useTitle("Apply for a trade account");
  const { user } = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useState(EMPTY);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const set = (k: keyof typeof EMPTY) => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }),
  });

  // Field-level errors from the API (422 details or 409 {field}).
  const fieldErrors: Record<string, string> = {};
  if (error instanceof ApiError) {
    if (Array.isArray(error.details)) {
      for (const d of error.details as { field: string; message: string }[]) fieldErrors[d.field] = d.message.replace(/^Value error, /, "");
    } else if (error.details && typeof error.details === "object" && "field" in error.details) {
      fieldErrors[(error.details as { field: string }).field] = error.message;
    }
  }
  const mismatch = f.confirm.length > 0 && f.confirm !== f.password;
  const pwScore = strength(f.password);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true);
    setError(null);
    try {
      const { confirm: _confirm, ...body } = f;
      void _confirm;
      await api.post("/auth/register", { ...body, tax_id: body.tax_id || null, billing_address: body.billing_address || null });
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => fieldErrors[k] && <span className="field-error">{fieldErrors[k]}</span>;
  // Errors for fields without their own message slot still need to be shown somewhere.
  const allShownInline = Object.keys(fieldErrors).length > 0 && Object.keys(fieldErrors).every((k) => k in EMPTY);

  return (
    <div className="auth">
      <AuthSide />
      <main className="auth-main">
        {done ? (
          <div className="auth-form">
            <AuthBrand />
            <div className="done-icon"><Icon.check size={22} strokeWidth={2.4} /></div>
            <div>
              <h2>Check your inbox</h2>
              <p className="sub">Thanks, {f.full_name.split(" ")[0]}. We've sent a confirmation link to <b>{f.email}</b>. Click it to send the application for <b>{f.company_name}</b> to our team.</p>
            </div>
            <div className="card card-pad">
              <h3 style={{ marginBottom: 10 }}>What happens next</h3>
              <ol className="steps-list">
                <li>Confirm your email using the link we just sent.</li>
                <li>Our team reviews your business details, usually within one working day.</li>
                <li>We email you when it's approved. Then sign in with <b>{f.email}</b> and start ordering.</li>
              </ol>
            </div>
            <button className="btn primary block" onClick={() => navigate("/login", { state: { applied: f.email } })}>Go to sign in</button>
          </div>
        ) : (
          <form className="auth-form wide" onSubmit={submit}>
            <AuthBrand />
            <div>
              <h2>Apply for a trade account</h2>
              <p className="sub">For businesses buying wholesale. Applications are reviewed before ordering is enabled.</p>
            </div>
            {!allShownInline && <ErrorBox error={error} />}

            <section className="form-section">
              <h3>Business details</h3>
              <label>
                Business name
                <input required minLength={2} autoComplete="organization" aria-invalid={!!fieldErrors.company_name} {...set("company_name")} placeholder="e.g. Harbour Bakery" />
                {err("company_name")}
              </label>
              <div className="two">
                <label>
                  VAT number <span className="hint">Optional</span>
                  <input maxLength={50} aria-invalid={!!fieldErrors.tax_id} {...set("tax_id")} placeholder="FR12345678901" />
                  {err("tax_id")}
                </label>
                <label>
                  Delivery address <span className="hint">Optional</span>
                  <input maxLength={1000} autoComplete="street-address" aria-invalid={!!fieldErrors.billing_address} {...set("billing_address")} placeholder="Street, city" />
                  {err("billing_address")}
                </label>
              </div>
            </section>

            <section className="form-section">
              <h3>Your details</h3>
              <div className="two">
                <label>
                  Full name
                  <input required minLength={2} autoComplete="name" aria-invalid={!!fieldErrors.full_name} {...set("full_name")} />
                  {err("full_name")}
                </label>
                <label>
                  Work email
                  <input type="email" required autoComplete="email" aria-invalid={!!fieldErrors.email} {...set("email")} placeholder="you@company.com" />
                  {err("email")}
                </label>
              </div>
              <div className="two">
                <label>
                  Password
                  <input type="password" required minLength={8} autoComplete="new-password" aria-invalid={!!fieldErrors.password} {...set("password")} />
                  <div className={`pw-meter s${pwScore}`} aria-hidden="true"><i /><i /><i /></div>
                  {err("password") ?? <span className="hint">At least 8 characters, with a letter and a number.</span>}
                </label>
                <label>
                  Confirm password
                  <input type="password" required autoComplete="new-password" aria-invalid={mismatch} {...set("confirm")} />
                  {mismatch && <span className="field-error">Passwords don't match.</span>}
                </label>
              </div>
            </section>

            <label className="checkbox">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
              <span>I confirm I'm authorised to open a trade account for this business.</span>
            </label>

            <button className="btn primary block" disabled={busy || !agree || mismatch}>{busy ? "Submitting…" : "Submit application"}</button>
            <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
          </form>
        )}
      </main>
    </div>
  );
}
