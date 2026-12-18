import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import App from "../App";
import { mockApi, renderAt, session } from "./helpers";

const company = (id: number, name: string, approval_status: string) => ({
  id, name, tax_id: null, billing_address: null, is_active: true, approval_status, reviewed_at: null,
  rejection_reason: null, created_at: "2026-12-18T10:00:00Z", discount_percent: "5.00", credit_limit: "5000.00",
});

it("asks before deactivating a company, but not before reactivating", async () => {
  let active = true;
  const sent: unknown[] = [];
  mockApi({
    "POST /auth/refresh": () => [200, session("ADMIN")],
    "GET /users": () => [200, []],
    "GET /companies": () => [200, [{ ...company(2, "Cedar Cafe", "APPROVED"), is_active: active }]],
    "PATCH /companies/2": (body) => { sent.push(body); active = (body as { is_active: boolean }).is_active; return [200, {}]; },
  });
  renderAt("/admin/accounts", <App />);
  await userEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
  expect(sent).toEqual([]);
  await userEvent.click(within(screen.getByRole("dialog", { name: "Deactivate Cedar Cafe?" })).getByRole("button", { name: "Deactivate" }));
  await userEvent.click(await screen.findByRole("button", { name: "Reactivate" }));
  await screen.findByRole("button", { name: "Deactivate" });
  expect(sent).toEqual([{ is_active: false }, { is_active: true }]);
});

it("updates the sidebar badge as soon as an application is reviewed", async () => {
  let status = "PENDING";
  mockApi({
    "POST /auth/refresh": () => [200, session("ADMIN")],
    "GET /users": () => [200, []],
    "GET /companies": () => [200, status === "PENDING" ? [company(3, "Harbour Bakery", status)] : []],
    "POST /companies/3/reject": () => { status = "REJECTED"; return [200, company(3, "Harbour Bakery", status)]; },
  });
  renderAt("/admin/accounts?tab=applications", <App />);
  expect(await screen.findByTitle("1 pending application")).toBeInTheDocument();
  await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
  const dialog = within(screen.getByRole("dialog"));
  await userEvent.type(dialog.getByLabelText("Reason"), "Outside our area");
  await userEvent.click(dialog.getByRole("button", { name: "Reject application" }));
  await waitFor(() => expect(screen.queryByTitle("1 pending application")).not.toBeInTheDocument());
});
