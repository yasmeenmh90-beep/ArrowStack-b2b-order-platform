import { screen } from "@testing-library/react";
import { expect, it } from "vitest";
import Dashboard from "../pages/Dashboard";
import { mockApi, renderAt, session } from "./helpers";

it("shows every failed section with a retry instead of an endless skeleton", async () => {
  const fail = (message: string) => () => [500, { error: { code: "error", message } }] as [number, unknown];
  mockApi({
    "POST /auth/refresh": () => [200, session("STAFF")],
    "GET /dashboard": fail("stats down"), "GET /orders": fail("orders down"), "GET /products": fail("products down"),
  });
  renderAt("/dashboard", <Dashboard />);
  for (const text of ["stats down", "orders down", "products down"]) expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(3);
  expect(screen.queryByLabelText("Loading")).not.toBeInTheDocument();
});
