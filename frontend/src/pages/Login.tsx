import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/icons";
import { ErrorBox, initials, avatarTone, useTitle } from "../components/ui";
import AuthSide, { AuthBrand } from "./AuthSide";

// One-click demo sign-in. Build with VITE_SHOW_DEMO_ACCOUNTS=false to leave it out entirely.
const SHOW_DEMO = import.meta.env.VITE_SHOW_DEMO_ACCOUNTS !== "false";
const DEMO_PASSWORD = "Password123!";
const DEMO = [
  { name: "Alice Admin", role: "Administrator", email: "admin@arrowdistrib.test" },
  { name: "Sam Staff", role: "Operations", email: "staff@arrowdistrib.test" },
  { name: "Carla Buyer", role: "Cedar Street Cafe", email: "buyer@cedarcafe.test" },
  { name: "Noah Buyer", role: "Northwind Hotels", email: "buyer@northwind.test" },
];

export function homeFor(role: string) {
  return role === "CUSTOMER" ? "/catalog" : "/dashboard";
}

export default function Login() {
  useTitle("Sign in");
  const { user, login } = useAuth();
  const location = useLocation();
  const { applied: justApplied, from } = (location.state ?? {}) as { applied?: string; from?: string };
  const [email, setEmail] = useState(justApplied ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const [resendError, setResendError] = useState<unknown>(null);

  // Also what moves on after signing in. Pages the role can't open redirect to its home.
  if (user) return <Navigate to={from ?? homeFor(user.role)} replace />;

  const signIn = async (e?: FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    setResent(false);
    setResendError(null);
    try {
      await login(creds?.email ?? email, creds?.password ?? password);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const resend = () => {
    setResendError(null);
    api.post("/auth/resend-verification", { email }).then(() => setResent(true)).catch(setResendError);
  };

  const code = error instanceof ApiError ? error.code : null;
  const rejectionReason = code === "account_rejected" ? (error as ApiError).details as { reason?: string } | null : null;

  return (
    <div className="auth">
      <AuthSide />
      <main className="auth-main">
        <form className="auth-form" onSubmit={signIn}>
          <AuthBrand />
          <div>
            <h2>Sign in</h2>
            <p className="sub">Welcome back. Enter your trade account details.</p>
          </div>

          {code === "email_unverified" ? (
            <div className="alert info"><Icon.mail size={16} /><span className="grow"><b>Confirm your email first.</b> Click the link we sent when you applied.{" "}
              {resent ? "A new link is on its way." : <a href="#" onClick={(e) => { e.preventDefault(); resend(); }}>Send a new link</a>}
            </span></div>
          ) : code === "account_pending" ? (
            <div className="alert info"><Icon.audit size={16} /><span className="grow"><b>Application under review.</b> You'll be able to sign in once an administrator approves your trade account.</span></div>
          ) : code === "account_rejected" ? (
            <div className="alert error"><Icon.alert size={16} /><span className="grow"><b>Application not approved.</b> {rejectionReason?.reason}</span></div>
          ) : (
            <ErrorBox error={error} />
          )}
          <ErrorBox error={resendError} />

          <label>
            Work email
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={!justApplied} placeholder="you@company.com" />
          </label>
          <label>
            Password
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus={!!justApplied} />
          </label>
          <button className="btn primary block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>

          <p className="auth-switch">New customer? <Link to="/signup">Apply for a trade account</Link></p>

          {SHOW_DEMO && <>
          <div className="divider">Demo accounts</div>
          <div className="demo-grid">
            {DEMO.map((d) => (
              <button type="button" key={d.email} className="demo" disabled={busy}
                onClick={() => {
                  setEmail(d.email);
                  setPassword(DEMO_PASSWORD);
                  signIn(undefined, { email: d.email, password: DEMO_PASSWORD });
                }}>
                <span className={`avatar ${avatarTone(d.name)}`}>{initials(d.name)}</span>
                <span><b>{d.name}</b><span>{d.role}</span></span>
              </button>
            ))}
          </div>
          </>}
        </form>
      </main>
    </div>
  );
}
