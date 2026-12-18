import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import App from "../App";
import { mockApi, renderAt, session } from "./helpers";

beforeEach(async () => {
  mockApi({ "POST /auth/refresh": () => [200, session("STAFF")] });
  renderAt("/orders", <App />);
  await screen.findByRole("heading", { name: "Orders" });
});

it("closes the user menu on Escape and returns focus to its button", async () => {
  const button = screen.getByRole("button", { name: /Test User/ });
  await userEvent.click(button);
  expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});

it("closes the mobile menu on Escape and when the current page is tapped", async () => {
  const open = screen.getByLabelText("Open menu");
  await userEvent.click(open);
  expect(open).toHaveAttribute("aria-expanded", "true");
  await userEvent.keyboard("{Escape}");
  expect(open).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(open);
  await userEvent.click(screen.getByRole("link", { name: "Orders" }));
  expect(open).toHaveAttribute("aria-expanded", "false");
});

it("stays signed in and offers a retry when sign-out fails", async () => {
  let up = false;
  mockApi({ "POST /auth/logout": () => (up ? [204, undefined] : [503, { error: {} }]) });
  await userEvent.click(screen.getByRole("button", { name: /Test User/ }));
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByText(/You are still signed in/)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Orders" })).toBeInTheDocument();
  up = true;
  await userEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
});

it("sets the page title and offers a skip link to the content", async () => {
  expect(document.title).toBe("Orders · ArrowDistrib");
  await userEvent.click(screen.getByRole("link", { name: "Skip to content" }));
  expect(screen.getByRole("main")).toHaveFocus();
});

it("keeps the menu usable when a page crashes", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockApi({ "GET /invoices": () => [200, { items: [{}], total: 1, page: 1, page_size: 25 }] }); // rows without dates or status
  await userEvent.click(screen.getByRole("link", { name: "Invoices" }));
  expect(await screen.findByText("Something went wrong on this page.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("link", { name: "Orders" }));
  expect(await screen.findByRole("heading", { name: "Orders" })).toBeInTheDocument();
});
