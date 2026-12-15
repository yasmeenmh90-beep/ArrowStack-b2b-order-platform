import { beforeEach, describe, expect, it } from "vitest";
import { api, ApiError, describeError, money, pct, tokenStore } from "../api";
import { mockFetch } from "./helpers";

describe("formatting", () => {
  it("formats VAT rates and discounts as percentages", () => {
    expect(pct("0.2000")).toBe("20%");
    expect(pct("0.0550")).toBe("5.5%");
    expect(pct("7.50", false)).toBe("7.5%");
  });

  it("formats money in euros", () => {
    expect(money("1234.5")).toMatch(/1,234\.50/);
    expect(money("1234.5")).toContain("€");
  });
});

describe("describeError", () => {
  it("lists field-level validation errors", () => {
    const e = new ApiError(422, "validation_error", "Request validation failed", [
      { field: "sku", message: "String should match pattern" },
      { field: "unit_price", message: "Input should be greater than or equal to 0" },
    ]);
    expect(describeError(e)).toBe(
      "Request validation failed — sku: String should match pattern; unit_price: Input should be greater than or equal to 0",
    );
  });

  it("explains stock problems with requested vs available", () => {
    const e = new ApiError(422, "business_rule_violation", "Some cart items cannot be fulfilled", [
      { sku: "CUP-PAP-12", issue: "insufficient stock", requested: 5, available: 2 },
    ]);
    expect(describeError(e)).toContain("CUP-PAP-12: insufficient stock (requested 5, available 2)");
  });

  it("tells the user how long to wait when rate limited", () => {
    expect(describeError(new ApiError(429, "rate_limited", "Too many attempts", { retry_after_seconds: 42 })))
      .toBe("Too many attempts (try again in 42s)");
    expect(describeError(new ApiError(429, "rate_limited", "Too many attempts", { retry_after_seconds: 600 })))
      .toBe("Too many attempts (try again in 10 min)");
  });
});

describe("request with expired access token", () => {
  beforeEach(() => tokenStore.set("expired"));

  it("refreshes once and retries the original request", async () => {
    const fetchMock = mockFetch(
      [401, { error: { code: "unauthorized", message: "Token expired" } }],
      [200, { access_token: "fresh", user: { id: 1 } }],
      [200, { items: [] }],
    );
    const data = await api.get<{ items: unknown[] }>("/cart");
    expect(data).toEqual({ items: [] });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/v1/cart", "/api/v1/auth/refresh", "/api/v1/cart"]);
    expect((fetchMock.mock.calls[2][1] as RequestInit).headers).toMatchObject({ Authorization: "Bearer fresh" });
    expect(tokenStore.get()).toBe("fresh");
  });

  it("gives up and surfaces the 401 if refresh fails", async () => {
    mockFetch([401, { error: { code: "unauthorized", message: "Token expired" } }], [401, { error: {} }]);
    await expect(api.get("/cart")).rejects.toMatchObject({ status: 401 });
    expect(tokenStore.get()).toBeNull();
  });

  it("never stores the token in localStorage", () => {
    tokenStore.set("abc");
    expect(JSON.stringify({ ...localStorage })).not.toContain("abc");
  });
});
