import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { ErrorBox } from "../components/ui";

const DEMO = [
  { label: "Admin", email: "admin@arrowdistrib.test" },
  { label: "Staff", email: "staff@arrowdistrib.test" },
  { label: "Customer (Cedar Cafe)", email: "buyer@cedarcafe.test" },
  { label: "Customer (Northwind)", email: "buyer@northwind.test" },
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

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login(email, password);
      navigate(homeFor(u.role));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <div className="brand big">
          <span className="logo">▲</span> ArrowDistrib
        </div>
        <p className="muted">B2B ordering portal</p>
        <ErrorBox error={error} />
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button className="btn primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <div className="demo">
          <div className="muted small">Demo accounts (password: Password123!)</div>
          {DEMO.map((d) => (
            <button
              type="button"
              key={d.email}
              className="btn ghost small"
              onClick={() => {
                setEmail(d.email);
                setPassword("Password123!");
              }}
            >
              {d.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
