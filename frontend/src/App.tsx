import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import Layout from "./components/Layout";
import { ErrorBox } from "./components/ui";
import AdminAccounts from "./pages/AdminAccounts";
import AdminProducts from "./pages/AdminProducts";
import AuditLog from "./pages/AuditLog";
import Cart from "./pages/Cart";
import Catalog from "./pages/Catalog";
import Dashboard from "./pages/Dashboard";
import Invoices from "./pages/Invoices";
import Login, { homeFor } from "./pages/Login";
import OrderDetail from "./pages/OrderDetail";
import Signup from "./pages/Signup";
import VerifyEmail from "./pages/VerifyEmail";
import Orders from "./pages/Orders";
import type { Role } from "./types";

/** Route guard. The API enforces roles too — this only keeps the UI tidy. */
function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading, restoreError, restore, signedOut } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <div className="boot">Loading…</div>;
  if (!user && restoreError) return <div className="boot"><ErrorBox error={restoreError} onRetry={restore} /></div>;
  // Remember the requested page for after sign-in, unless the user chose to sign out.
  if (!user) return <Navigate to="/login" replace state={signedOut ? null : { from: pathname + search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <>{children}</>;
}

function Home() {
  const { user, loading, restoreError, restore } = useAuth();
  if (loading) return null;
  if (!user && restoreError) return <div className="boot"><ErrorBox error={restoreError} onRetry={restore} /></div>;
  return <Navigate to={user ? homeFor(user.role) : "/login"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route element={<Guard><Layout /></Guard>}>
        <Route path="/dashboard" element={<Guard roles={["ADMIN", "STAFF"]}><Dashboard /></Guard>} />
        <Route path="/catalog" element={<Guard roles={["CUSTOMER"]}><Catalog /></Guard>} />
        <Route path="/cart" element={<Guard roles={["CUSTOMER"]}><Cart /></Guard>} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/:id" element={<OrderDetail />} />
        <Route path="/invoices" element={<Invoices />} />
        <Route path="/admin/products" element={<Guard roles={["ADMIN", "STAFF"]}><AdminProducts /></Guard>} />
        <Route path="/admin/accounts" element={<Guard roles={["ADMIN"]}><AdminAccounts /></Guard>} />
        <Route path="/admin/audit" element={<Guard roles={["ADMIN"]}><AuditLog /></Guard>} />
      </Route>
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
