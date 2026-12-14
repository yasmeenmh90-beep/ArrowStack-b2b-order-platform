import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { ErrorBox } from "../components/ui";

const DEMO_PASSWORD = "Password123!";
const DEMO = [
  { name: "Alice", role: "Administrator", email: "admin@arrowdistrib.test" },
  { name: "Sam", role: "Operations staff", email: "staff@arrowdistrib.test" },
  { name: "Carla", role: "Buyer, Cedar Street Cafe", email: "buyer@cedarcafe.test" },
  { name: "Noah", role: "Buyer, Northwind Hotels", email: "buyer@northwind.test" },
];

export function homeFor(role: string) {
  return role === "CUSTOMER" ? "/catalog" : "/dashboard";
}

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const signIn = async (e?: FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login(creds?.email ?? email, creds?.password ?? password);
      navigate(homeFor(u.role));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-art">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" />
            <path d="M8 22l8-12 8 12M11.5 17h9" />
          </svg>
          <div className="brand-word">ArrowDistrib</div>
        </div>
        <div>
          <h1>Supplies for cafés and hotels, ordered in minutes.</h1>
          <p>Live stock, one cart for your whole team, and every order tracked from approval to delivery.</p>
        </div>
        <div className="login-docket" aria-hidden="true">
          <div className="docket-head"><span>Delivery docket</span><span>Tue 07:30</span></div>
          <div className="docket-line"><span>Arabica Coffee Beans 1kg</span><span>× 12</span></div>
          <div className="docket-line"><span>Oat Milk Barista 1L</span><span>× 48</span></div>
          <div className="docket-line"><span>Paper Cups 12oz (1000)</span><span>× 2</span></div>
        </div>
      </section>

      <section className="login-form-side">
        <form className="login-form" onSubmit={signIn}>
          <div>
            <h2>Sign in</h2>
            <p>Use your trade account or one of the demo accounts.</p>
          </div>
          <ErrorBox error={error} />
          <label>
            Email
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </label>
          <label>
            Password
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <button className="btn primary block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>

          <div className="demo-list">
            <div className="muted">Demo accounts — one click signs you in</div>
            {DEMO.map((d) => (
              <button type="button" key={d.email} className="demo" disabled={busy}
                onClick={() => {
                  setEmail(d.email);
                  setPassword(DEMO_PASSWORD);
                  signIn(undefined, { email: d.email, password: DEMO_PASSWORD });
                }}>
                <strong>{d.name}</strong>
                <span>{d.role}</span>
              </button>
            ))}
          </div>
        </form>
      </section>
    </div>
  );
}
