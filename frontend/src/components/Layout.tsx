import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { useCart } from "../cart";
import type { Role } from "../types";
import { Icon } from "./icons";
import { initials } from "./ui";

const LINKS: { to: string; label: string; roles: Role[]; icon: ReactNode; group: "work" | "manage" }[] = [
  { to: "/dashboard", label: "Dashboard", roles: ["ADMIN", "STAFF"], icon: <Icon.dashboard />, group: "work" },
  { to: "/catalog", label: "Catalog", roles: ["CUSTOMER"], icon: <Icon.catalog />, group: "work" },
  { to: "/cart", label: "Cart", roles: ["CUSTOMER"], icon: <Icon.cart />, group: "work" },
  { to: "/orders", label: "Orders", roles: ["ADMIN", "STAFF", "CUSTOMER"], icon: <Icon.orders />, group: "work" },
  { to: "/invoices", label: "Invoices", roles: ["ADMIN", "STAFF", "CUSTOMER"], icon: <Icon.invoice />, group: "work" },
  { to: "/admin/products", label: "Products & stock", roles: ["ADMIN", "STAFF"], icon: <Icon.stock />, group: "manage" },
  { to: "/admin/accounts", label: "Users & companies", roles: ["ADMIN"], icon: <Icon.users />, group: "manage" },
  { to: "/admin/audit", label: "Audit log", roles: ["ADMIN"], icon: <Icon.audit />, group: "manage" },
];

const ROLE_TEXT: Record<Role, string> = { ADMIN: "Administrator", STAFF: "Operations", CUSTOMER: "Buyer" };

export default function Layout() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [location.pathname]);
  if (!user) return null;

  const links = LINKS.filter((l) => l.roles.includes(user.role));
  const manage = links.filter((l) => l.group === "manage");

  const renderLink = (l: (typeof LINKS)[number]) => (
    <NavLink key={l.to} to={l.to}>
      {l.icon}
      <span>{l.label}</span>
      {l.to === "/cart" && count > 0 && <b className="nav-count">{count}</b>}
    </NavLink>
  );

  return (
    <div className={`shell ${open ? "nav-open" : ""}`}>
      <header className="mobile-bar">
        <button className="icon-btn" aria-label="Open menu" onClick={() => setOpen(!open)}><Icon.menu /></button>
        <span className="brand-word">ArrowDistrib</span>
      </header>
      <aside className="sidebar">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" />
            <path d="M8 22l8-12 8 12M11.5 17h9" />
          </svg>
          <div>
            <div className="brand-word">ArrowDistrib</div>
            <div className="brand-sub">{user.role === "CUSTOMER" ? "Trade ordering" : "Dispatch desk"}</div>
          </div>
        </div>
        <nav aria-label="Main">
          {links.filter((l) => l.group === "work").map(renderLink)}
          {manage.length > 0 && <div className="nav-group">Manage</div>}
          {manage.map(renderLink)}
        </nav>
        <div className="me">
          <div className="avatar">{initials(user.full_name)}</div>
          <div className="me-text">
            <div className="me-name">{user.full_name}</div>
            <div className="me-role">{ROLE_TEXT[user.role]}</div>
          </div>
          <button className="icon-btn" title="Sign out" aria-label="Sign out"
            onClick={() => { logout(); navigate("/login"); }}>
            <Icon.logout />
          </button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} />
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
