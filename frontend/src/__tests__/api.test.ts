import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, describeError, download, fmtDay, money, pct, plural, refreshSession, setUnauthorizedHandler, tokenStore } from "../api";
import { mockFetch } from "./helpers";

describe("formatting", () => {
  it("formats VAT rates and discounts as percentages", () => {
    expect(pct("0.2000")).toBe("20%");
    expect(pct("0.0550")).toBe("5.5%");
    expect(pct("7.50", false)).toBe("7.5%");
    expect(pct("7.25", false)).toBe("7.25%");
    expect(pct("0.0700")).toBe("7%");
  });

  it("pluralises counts", () => {
    expect([0, 1, 2].map((n) => plural(n, "unit"))).toEqual(["0 units", "1 unit", "2 units"]);
  });

  it("shows a calendar date as the same day in every time zone", () => {
    const zone = process.env.TZ;
    process.env.TZ = "America/New_York";
    expect(new Date("2027-01-17").getDate()).toBe(16); // the zone really is west of UTC
    expect(fmtDay("2027-01-17")).toBe("17 Jan 2027");
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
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

describe("download", () => {
  it("reports a network failure in plain words", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(download("/invoices/1/pdf", "x.pdf")).rejects.toMatchObject({ code: "network_error" });
  });

  it("signs out when the session has ended", async () => {
    const signedOut = vi.fn();
    setUnauthorizedHandler(signedOut);
    mockFetch([401, { error: {} }], [401, { error: {} }]);
    await expect(download("/invoices/1/pdf", "x.pdf")).rejects.toMatchObject({ status: 401 });
    expect(signedOut).toHaveBeenCalledOnce();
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

  it("signs out when the refresh itself is rejected with 401", async () => {
    const signedOut = vi.fn();
    setUnauthorizedHandler(signedOut);
    mockFetch([401, { error: { code: "unauthorized", message: "Token expired" } }], [401, { error: {} }]);
    await expect(api.get("/cart")).rejects.toMatchObject({ status: 401 });
    expect(signedOut).toHaveBeenCalledOnce();
    expect(tokenStore.get()).toBeNull();
  });

  it.each([429, 503])("stays signed in when the refresh fails with %i, and can retry", async (status) => {
    const signedOut = vi.fn();
    setUnauthorizedHandler(signedOut);
    mockFetch(
      [401, { error: {} }], [status, { error: {} }], // first try: refresh unavailable
      [401, { error: {} }], [200, { access_token: "fresh", user: { id: 1 } }], [200, { ok: true }],
    );
    await expect(api.get("/cart")).rejects.toMatchObject({ status, code: "session_refresh_failed" });
    expect(signedOut).not.toHaveBeenCalled();
    expect(tokenStore.get()).toBe("expired");
    await expect(api.get("/cart")).resolves.toEqual({ ok: true });
  });

  it("stays signed in when the network drops during the refresh", async () => {
    const signedOut = vi.fn();
    setUnauthorizedHandler(signedOut);
    mockFetch([401, { error: {} }]).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(api.get("/cart")).rejects.toMatchObject({ status: 0, code: "session_refresh_failed" });
    expect(signedOut).not.toHaveBeenCalled();
  });

  it("refreshes inside a cross-tab lock when the browser supports it", async () => {
    const request = vi.fn((_name: string, fn: () => unknown) => Promise.resolve(fn()));
    vi.stubGlobal("navigator", { locks: { request } });
    mockFetch([200, { access_token: "fresh", user: { id: 1 } }]);
    await refreshSession();
    vi.unstubAllGlobals();
    expect(request).toHaveBeenCalledWith("b2b-session", expect.any(Function));
    expect(tokenStore.get()).toBe("fresh");
  });

  it("never stores the token in localStorage", () => {
    tokenStore.set("abc");
    expect(JSON.stringify({ ...localStorage })).not.toContain("abc");
  });
});
