import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api, plural } from "../api";
import { useAuth } from "../auth";
import { useCart } from "../cart";
import type { Company, Role } from "../types";
import ErrorBoundary from "./ErrorBoundary";
import { Icon } from "./icons";
import { initials, avatarTone, useToast } from "./ui";

type NavItem = { to: string; label: string; roles: Role[]; icon: ReactNode; group: "main" | "admin" };

const NAV: NavItem[] = [
  { to: "/dashboard", label: "Overview", roles: ["ADMIN", "STAFF"], icon: <Icon.dashboard />, group: "main" },
  { to: "/catalog", label: "Catalog", roles: ["CUSTOMER"], icon: <Icon.catalog />, group: "main" },
  { to: "/cart", label: "Cart", roles: ["CUSTOMER"], icon: <Icon.cart />, group: "main" },
  { to: "/orders", label: "Orders", roles: ["ADMIN", "STAFF", "CUSTOMER"], icon: <Icon.orders />, group: "main" },
  { to: "/invoices", label: "Invoices", roles: ["ADMIN", "STAFF", "CUSTOMER"], icon: <Icon.invoice />, group: "main" },
  { to: "/admin/products", label: "Inventory", roles: ["ADMIN", "STAFF"], icon: <Icon.stock />, group: "admin" },
  { to: "/admin/accounts", label: "Customers & users", roles: ["ADMIN"], icon: <Icon.users />, group: "admin" },
  { to: "/admin/audit", label: "Audit log", roles: ["ADMIN"], icon: <Icon.audit />, group: "admin" },
];

const ROLE_TEXT: Record<Role, string> = { ADMIN: "Administrator", STAFF: "Operations", CUSTOMER: "Buyer" };

/** Breadcrumb trail derived from the URL. */
function crumbsFor(path: string): { label: string; to?: string }[] {
  const order = path.match(/^\/orders\/(\d+)/);
  if (order) return [{ label: "Orders", to: "/orders" }, { label: `Order #${order[1]}` }];
  const item = NAV.find((n) => path.startsWith(n.to));
  if (!item) return [];
  return item.group === "admin" ? [{ label: "Administration" }, { label: item.label }] : [{ label: item.label }];
}

/** What pages can reach through useOutletContext. */
export type LayoutContext = { refreshPending: () => void };

export default function Layout() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [q, setQ] = useState("");
  const [pending, setPending] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const userBtnRef = useRef<HTMLButtonElement>(null);
  const navBtnRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => { setNavOpen(false); setMenuOpen(false); }, [location.pathname]);

  // Mobile menu: move focus in when it opens, close on Escape.
  useEffect(() => {
    if (!navOpen) return;
    navRef.current?.querySelector("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setNavOpen(false); navBtnRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setMenuOpen(false); userBtnRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  // Admins see how many trade-account applications are waiting.
  const refreshPending = useCallback(() => {
    if (user?.role !== "ADMIN") return;
    api.get<Company[]>("/companies?approval_status=PENDING").then((c) => setPending(c.length)).catch(() => {});
  }, [user?.role]);
  useEffect(refreshPending, [refreshPending, location.pathname]);

  // "/" focuses the order search, like most SaaS tools.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onClick); };
  }, []);

  if (!user) return null;

  const items = NAV.filter((n) => n.roles.includes(user.role));
  const crumbs = crumbsFor(location.pathname);

  const signOut = () => {
    setMenuOpen(false);
    logout().catch(() => toast("Couldn't sign you out. You are still signed in.", "error", { label: "Retry", onClick: signOut }));
  };

  const search = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    navigate(term ? `/orders?q=${encodeURIComponent(term)}` : "/orders");
    setQ("");
    searchRef.current?.blur();
  };

  const link = (n: NavItem) => (
    <NavLink key={n.to} to={n.to} onClick={() => setNavOpen(false)}>
      {n.icon}
      <span>{n.label}</span>
      {n.to === "/cart" && count > 0 && <b className="nav-count">{count}</b>}
      {n.to === "/admin/accounts" && pending > 0 && <b className="nav-count attn" title={plural(pending, "pending application")}>{pending}</b>}
    </NavLink>
  );

  return (
    <div className={`shell ${navOpen ? "nav-open" : ""}`}>
      <a className="skip-link" href="#content" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>Skip to content</a>
      <aside className="sidebar" id="sidebar" ref={navRef}>
        <Link to="/" onClick={() => setNavOpen(false)} className="brand" style={{ textDecoration: "none", color: "inherit" }}>
          <svg className="brand-mark light" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" />
            <path d="M8 22l8-12 8 12M11.5 17h9" />
          </svg>
          <div>
            <div className="brand-word">ArrowDistrib</div>
            <div className="brand-sub">{user.role === "CUSTOMER" ? "Trade portal" : "Operations"}</div>
          </div>
        </Link>
        <nav aria-label="Main">
          <div className="nav-group">Workspace</div>
          {items.filter((n) => n.group === "main").map(link)}
          {items.some((n) => n.group === "admin") && <div className="nav-group">Administration</div>}
          {items.filter((n) => n.group === "admin").map(link)}
        </nav>
        <div className="sidebar-foot">v0.3 · Simulated data</div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button ref={navBtnRef} className="icon-btn mobile-only" aria-label="Open menu" aria-expanded={navOpen} aria-controls="sidebar" onClick={() => setNavOpen(true)}><Icon.menu /></button>
          <nav className="crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <span key={i} style={{ display: "contents" }}>
                {i > 0 && <span className="sep">/</span>}
                {c.to ? <Link to={c.to}>{c.label}</Link> : <span className={i === crumbs.length - 1 ? "here" : ""}>{c.label}</span>}
              </span>
            ))}
          </nav>
          <div className="topbar-right">
            <form className="global-search" onSubmit={search} role="search">
              <Icon.search size={15} />
              <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search orders" aria-label="Search orders by number" />
              <kbd>/</kbd>
            </form>
            <div className="user-menu" ref={menuRef}>
              <button ref={userBtnRef} className="user-btn" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
                <span className={`avatar ${avatarTone(user.full_name)}`}>{initials(user.full_name)}</span>
                <span className="who"><b>{user.full_name}</b><span>{ROLE_TEXT[user.role]}</span></span>
                <Icon.chevronDown size={15} />
              </button>
              {menuOpen && (
                <div className="menu">
                  <div className="menu-head"><b>{user.full_name}</b><span>{user.email}</span></div>
                  <button onClick={signOut}>
                    <Icon.logout size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="content" id="content" ref={mainRef} tabIndex={-1}>
          {/* keyed by path: navigating away from a broken page recovers */}
          <ErrorBoundary key={location.pathname}><Outlet context={{ refreshPending } satisfies LayoutContext} /></ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
