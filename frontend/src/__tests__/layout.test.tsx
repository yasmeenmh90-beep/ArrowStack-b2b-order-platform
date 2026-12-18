import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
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
