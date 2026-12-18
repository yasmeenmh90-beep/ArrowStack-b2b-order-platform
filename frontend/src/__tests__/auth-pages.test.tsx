import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AuthProvider } from "../auth";
import Login from "../pages/Login";
import Signup from "../pages/Signup";
import { mockFetch } from "./helpers";

function renderPage(page: React.ReactNode) {
  return render(<MemoryRouter><AuthProvider>{page}</AuthProvider></MemoryRouter>);
}

describe("Login", () => {
  it("explains a pending application instead of 'invalid credentials'", async () => {
    mockFetch(
      [401, { error: {} }], // session restore on load: no cookie
      [403, { error: { code: "account_pending", message: "waiting" } }],
    );
    renderPage(<Login />);
    await userEvent.type(await screen.findByLabelText("Work email"), "new@bakery.io");
    await userEvent.type(screen.getByLabelText("Password"), "Bakery2026");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Application under review.")).toBeInTheDocument();
  });

  it("offers to resend the confirmation email when unverified", async () => {
    const f = mockFetch(
      [401, { error: {} }],
      [403, { error: { code: "email_unverified", message: "confirm" } }],
      [202, { message: "ok" }],
    );
    renderPage(<Login />);
    await userEvent.type(await screen.findByLabelText("Work email"), "new@bakery.io");
    await userEvent.type(screen.getByLabelText("Password"), "Bakery2026");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await userEvent.click(await screen.findByText("Send a new link"));
    expect(await screen.findByText(/A new link is on its way/)).toBeInTheDocument();
    expect(f.mock.calls[2][0]).toBe("/api/v1/auth/resend-verification");
  });
});

describe("Login resend", () => {
  it("shows the error when the confirmation email can't be resent", async () => {
    mockFetch(
      [401, { error: {} }],
      [403, { error: { code: "email_unverified", message: "confirm" } }],
      [429, { error: { code: "rate_limited", message: "Too many requests", details: { retry_after_seconds: 600 } } }],
    );
    renderPage(<Login />);
    await userEvent.type(await screen.findByLabelText("Work email"), "new@bakery.io");
    await userEvent.type(screen.getByLabelText("Password"), "Bakery2026");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await userEvent.click(await screen.findByText("Send a new link"));
    expect(await screen.findByText("Too many requests (try again in 10 min)")).toBeInTheDocument();
    expect(screen.queryByText(/A new link is on its way/)).not.toBeInTheDocument();
  });
});

describe("Signup", () => {
  async function fill(confirm = "Bistro2026") {
    await userEvent.type(await screen.findByLabelText("Business name"), "Riverside Bistro");
    await userEvent.type(screen.getByLabelText("Full name"), "Rita Chef");
    await userEvent.type(screen.getByLabelText("Work email"), "rita@bistro.io");
    const [pw, confirmPw] = screen.getAllByLabelText(/password/i, { selector: "input" });
    await userEvent.type(pw, "Bistro2026");
    await userEvent.type(confirmPw, confirm);
    await userEvent.click(screen.getByRole("checkbox"));
  }

  it("blocks submit while passwords don't match", async () => {
    mockFetch([401, { error: {} }]);
    renderPage(<Signup />);
    await fill("Different1");
    expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit application" })).toBeDisabled();
  });

  it("shows API field errors next to the right input", async () => {
    mockFetch([401, { error: {} }], [409, {
      error: { code: "conflict", message: "This business already has a trade account.", details: { field: "company_name" } },
    }]);
    renderPage(<Signup />);
    await fill();
    await userEvent.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByText("This business already has a trade account.")).toHaveClass("field-error");
    expect(screen.getByLabelText(/^Business name/)).toHaveAttribute("aria-invalid", "true");
  });

  it.each([
    ["tax_id", "String should have at most 50 characters"],
    ["something_new", "Request validation failed — something_new: nope"],
  ])("never hides an API error (%s)", async (field, shown) => {
    const message = field === "tax_id" ? shown : "nope";
    mockFetch([401, { error: {} }], [422, { error: { code: "validation_error", message: "Request validation failed", details: [{ field, message }] } }]);
    renderPage(<Signup />);
    await fill();
    await userEvent.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByText(shown)).toBeInTheDocument();
  });

  it("tells the applicant to check their inbox after submitting", async () => {
    const f = mockFetch([401, { error: {} }], [201, { message: "ok", company_id: 9, approval_status: "PENDING" }]);
    renderPage(<Signup />);
    await fill();
    await userEvent.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByRole("heading", { name: "Check your inbox" })).toBeInTheDocument();
    const sent = JSON.parse((f.mock.calls[1][1] as RequestInit).body as string);
    expect(sent).not.toHaveProperty("confirm");
    expect(sent).not.toHaveProperty("role");
  });
});
