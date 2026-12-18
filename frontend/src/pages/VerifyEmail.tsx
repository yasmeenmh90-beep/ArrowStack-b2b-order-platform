import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, describeError } from "../api";
import { Icon } from "../components/icons";
import { useTitle } from "../components/ui";
import AuthSide, { AuthBrand } from "./AuthSide";

export default function VerifyEmail() {
  useTitle("Confirm your email");
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"working" | "done" | "error">("working");
  const [message, setMessage] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in development
    started.current = true;
    if (!token) {
      setState("error");
      setMessage("This link is missing its token.");
      return;
    }
    api.post("/auth/verify-email", { token })
      .then(() => setState("done"))
      .catch((e) => { setState("error"); setMessage(describeError(e)); });
  }, [token]);

  return (
    <div className="auth">
      <AuthSide />
      <main className="auth-main">
        <div className="auth-form">
          <AuthBrand />
          {state === "working" && <p className="sub">Confirming your email…</p>}
          {state === "done" && (
            <>
              <div className="done-icon"><Icon.check size={22} strokeWidth={2.4} /></div>
              <div>
                <h2>Email confirmed</h2>
                <p className="sub">Thanks. Your application is now with our team for review. We'll email you as soon as it's approved.</p>
              </div>
              <Link className="btn block" to="/login">Back to sign in</Link>
            </>
          )}
          {state === "error" && (
            <>
              <div>
                <h2>We couldn't confirm your email</h2>
                <p className="sub">{message}</p>
              </div>
              <Link className="btn primary block" to="/login">Go to sign in to request a new link</Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
