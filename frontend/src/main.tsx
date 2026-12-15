import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import { CartProvider } from "./cart";
import Layout from "./components/Layout";
import { ToastProvider } from "./components/ui";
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
import "./styles.css";

/** Route guard. The API enforces roles too — this only keeps the UI tidy. */
function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="boot">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <>{children}</>;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? homeFor(user.role) : "/login"} replace />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <CartProvider>
      <ToastProvider>
      <BrowserRouter>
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
      </BrowserRouter>
      </ToastProvider>
      </CartProvider>
    </AuthProvider>
  </StrictMode>,
);
