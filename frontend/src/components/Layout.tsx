import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import type { Role } from "../types";
import { Badge } from "./ui";

const LINKS: { to: string; label: string; roles: Role[] }[] = [
  { to: "/dashboard", label: "Dashboard", roles: ["ADMIN", "STAFF"] },
  { to: "/catalog", label: "Catalog", roles: ["CUSTOMER"] },
  { to: "/cart", label: "Cart", roles: ["CUSTOMER"] },
  { to: "/orders", label: "Orders", roles: ["ADMIN", "STAFF", "CUSTOMER"] },
  { to: "/invoices", label: "Invoices", roles: ["ADMIN", "STAFF", "CUSTOMER"] },
  { to: "/admin/products", label: "Products & Stock", roles: ["ADMIN", "STAFF"] },
  { to: "/admin/accounts", label: "Users & Companies", roles: ["ADMIN"] },
  { to: "/admin/audit", label: "Audit Log", roles: ["ADMIN"] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo">▲</span> ArrowDistrib
        </div>
        <nav>
          {LINKS.filter((l) => l.roles.includes(user.role)).map((l) => (
            <NavLink key={l.to} to={l.to}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="me">
          <div className="me-name">{user.full_name}</div>
          <div className="me-email">{user.email}</div>
          <Badge value={user.role} />
          <button
            className="btn ghost small"
            onClick={() => {
              logout();
              navigate("/login");
            }}
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
