import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "../App";
import type { Role } from "../types";
import { mockApi, renderAt, session } from "./helpers";

const CART = { items: [], subtotal: "0", tax_amount: "0", total: "0", discount_percent: "0", credit: null, warnings: [] };
const STATS = {
  orders_by_status: {}, low_stock_products: 0, out_of_stock_products: 0, unpaid_invoice_total: "0",
  overdue_invoices: 0, pending_applications: 0, daily: [{ day: "2026-12-18", orders: 0, revenue: "0" }],
};
const api = (role: Role) => mockApi({
  "POST /auth/refresh": () => [200, session(role)],
  "GET /cart": () => [200, CART],
  "GET /dashboard": () => [200, STATS],
  "GET /products/categories": () => [200, []],
  "GET /companies": () => [200, []],
  "GET /users": () => [200, []],
});

describe("route guards", () => {
  it.each<[Role, string, string]>([
    ["CUSTOMER", "/dashboard", "Catalog"],
    ["CUSTOMER", "/admin/products", "Catalog"],
    ["CUSTOMER", "/admin/accounts", "Catalog"],
    ["CUSTOMER", "/admin/audit", "Catalog"],
    ["CUSTOMER", "/cart", "Cart"],
    ["STAFF", "/admin/accounts", "Overview"],
    ["STAFF", "/admin/audit", "Overview"],
    ["STAFF", "/cart", "Overview"],
    ["STAFF", "/admin/products", "Inventory"],
    ["ADMIN", "/admin/accounts", "Customers & users"],
    ["ADMIN", "/admin/audit", "Audit log"],
  ])("%s opening %s sees %s", async (role, url, heading) => {
    api(role);
    renderAt(url, <App />);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });

  it("sends a signed-out visitor to the sign-in page", async () => {
    mockApi({ "POST /auth/refresh": () => [401, { error: {} }] });
    renderAt("/orders", <App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("returns to the requested page, with its filters, after sign-in", async () => {
    const { urls } = mockApi({ "POST /auth/refresh": () => [401, { error: {} }], "POST /auth/login": () => [200, session("STAFF")] });
    renderAt("/orders?status=PENDING", <App />);
    await userEvent.click(await screen.findByRole("button", { name: /Sam Staff/ }));
    expect(await screen.findByRole("heading", { name: "Orders" })).toBeInTheDocument();
    expect(urls()).toContain("/orders?page=1&page_size=20&status=PENDING");
  });

  it("goes to the home page when the next user can't open the remembered one", async () => {
    mockApi({
      "POST /auth/refresh": () => [401, { error: {} }], "POST /auth/login": () => [200, session("CUSTOMER")],
      "GET /cart": () => [200, CART], "GET /products/categories": () => [200, []],
    });
    renderAt("/admin/audit", <App />);
    await userEvent.click(await screen.findByRole("button", { name: /Carla Buyer/ }));
    expect(await screen.findByRole("heading", { name: "Catalog" })).toBeInTheDocument();
  });

  it("offers a retry instead of the sign-in page when the session can't be checked", async () => {
    let up = false;
    mockApi({ "POST /auth/refresh": () => (up ? [200, session("STAFF")] : [503, { error: {} }]) });
    renderAt("/orders", <App />);
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByRole("heading", { name: "Sign in" })).not.toBeInTheDocument();
    up = true;
    await userEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Orders" })).toBeInTheDocument();
  });
});
