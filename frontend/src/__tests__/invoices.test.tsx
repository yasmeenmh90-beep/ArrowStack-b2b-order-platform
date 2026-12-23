import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import Invoices from "../pages/Invoices";
import { mockApi, page, renderAt, session } from "./helpers";

const invoice = (id: number) => ({
  id, invoice_number: `INV-${id}`, order_id: id, order_number: `ORD-${id}`, company_id: 1, company_name: "Cafe",
  amount: "10.00", status: "PAID", issued_on: "2026-12-18", due_on: "2027-01-17", paid_at: null, is_overdue: false,
});
const routes = {
  "POST /auth/refresh": () => [200, session("STAFF")] as [number, unknown],
  "GET /invoices": () => [200, page([invoice(60), invoice(59)], 60)] as [number, unknown],
  "GET /invoices/summary": () => [200, { total: 60, unpaid: 0, paid: 60, void: 0, refund_due: 0, refunded: 0, overdue: 0, outstanding_amount: "0" }] as [number, unknown],
};

it("fetches a linked invoice that isn't on the page and shows it first", async () => {
  mockApi({ ...routes, "GET /invoices/3": () => [200, invoice(3)] });
  renderAt("/invoices?highlight=3", <Invoices />);
  const row = (await screen.findByText("INV-3")).closest("tr")!;
  expect(row).toHaveClass("highlight");
  expect(row.parentElement!.firstElementChild).toBe(row);
});

it("doesn't fetch or duplicate a linked invoice that is already listed", async () => {
  const { urls } = mockApi(routes);
  renderAt("/invoices?highlight=59", <Invoices />);
  expect((await screen.findByText("INV-59")).closest("tr")).toHaveClass("highlight");
  expect(urls()).not.toContain("/invoices/59");
});

it("lets an admin record a refund for an order cancelled after payment", async () => {
  const { fn } = mockApi({
    ...routes,
    "POST /auth/refresh": () => [200, session("ADMIN")],
    "GET /invoices": () => [200, page([{ ...invoice(7), status: "REFUND_DUE" }])],
    "POST /invoices/7/refund": () => [200, { ...invoice(7), status: "REFUNDED" }],
  });
  renderAt("/invoices", <Invoices />);
  await userEvent.click(await screen.findByRole("button", { name: "Record refund" }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Record refund" }));
  expect(await screen.findByText("Refund recorded for INV-7")).toBeInTheDocument();
  expect(fn.mock.calls.some(([u, i]) => u.endsWith("/invoices/7/refund") && i?.method === "POST")).toBe(true);
});
