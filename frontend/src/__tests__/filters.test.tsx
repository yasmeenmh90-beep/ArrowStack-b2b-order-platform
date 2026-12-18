import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "../App";
import { mockApi, page, renderAt, session } from "./helpers";

const ORDER = { id: 1, order_number: "ORD-000001", company_id: 1, company_name: "Cafe", status: "SHIPPED", total: "1", created_at: "2026-12-18T10:00:00Z" };

async function open(url: string) {
  const api = mockApi({ "POST /auth/refresh": () => [200, session("ADMIN")], "GET /orders": () => [200, page([ORDER], 60)] });
  renderAt(url, <App />);
  await screen.findByText("ORD-000001");
  const last = () => api.urls().filter((u) => u.startsWith("/orders?")).at(-1);
  return { ...api, last };
}

describe("filters in the URL", () => {
  it("reads status, search and page from the URL", async () => {
    const { last } = await open("/orders?status=PENDING&q=12&page=2");
    expect(last()).toBe("/orders?page=2&page_size=20&status=PENDING&q=12");
    expect(screen.getByRole("button", { name: "Pending" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Order number")).toHaveValue("12");
  });

  it("ignores invalid values in the URL", async () => {
    const { last } = await open("/orders?status=NOPE&page=-3");
    expect(last()).toBe("/orders?page=1&page_size=20");
  });

  it("returns to page 1 when a filter changes", async () => {
    const { last } = await open("/orders?page=2");
    await userEvent.click(screen.getByRole("button", { name: "Shipped" }));
    await waitFor(() => expect(last()).toBe("/orders?page=1&page_size=20&status=SHIPPED"));
  });

  it("resets every filter when the sidebar link is clicked", async () => {
    const { last } = await open("/orders?status=PENDING&q=12");
    await userEvent.click(screen.getByRole("link", { name: "Orders" }));
    await waitFor(() => expect(last()).toBe("/orders?page=1&page_size=20"));
    expect(screen.getByLabelText("Order number")).toHaveValue("");
  });

  it("global search drops the status filter and can be repeated", async () => {
    const { last } = await open("/orders?status=PENDING");
    const searchAll = () => userEvent.type(screen.getByLabelText("Search orders by number"), "000001{Enter}");
    await searchAll();
    await waitFor(() => expect(last()).toBe("/orders?page=1&page_size=20&q=000001"));
    const box = screen.getByLabelText("Order number");
    await waitFor(() => expect(box).toHaveValue("000001"));
    await userEvent.clear(box);
    await userEvent.tab();
    await waitFor(() => expect(last()).toBe("/orders?page=1&page_size=20"));
    await searchAll();
    await waitFor(() => expect(box).toHaveValue("000001"));
    expect(last()).toBe("/orders?page=1&page_size=20&q=000001");
  });

  it("sends one request for a typed word, not one per key", async () => {
    const { urls } = await open("/orders");
    await userEvent.type(screen.getByLabelText("Order number"), "0001");
    await waitFor(() => expect(urls().filter((u) => u.includes("q="))).toEqual(["/orders?page=1&page_size=20&q=0001"]));
  });
});
