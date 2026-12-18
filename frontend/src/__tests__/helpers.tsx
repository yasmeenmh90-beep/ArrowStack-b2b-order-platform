import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { AuthProvider } from "../auth";
import { CartProvider } from "../cart";
import { ToastProvider } from "../components/ui";
import type { Role } from "../types";

/** Mock fetch with a queue of [status, body] responses, in call order. */
export function mockFetch(...responses: [number, unknown][]) {
  const fn = vi.fn();
  for (const [status, body] of responses) fn.mockResolvedValueOnce(reply(status, body));
  vi.stubGlobal("fetch", fn);
  return fn;
}

type Handler = (body: unknown) => [number, unknown] | Promise<[number, unknown]>;

/** Mock the API by route, e.g. {"GET /orders": () => [200, page([])]}. Query strings are
 *  ignored when matching; unknown GETs answer with an empty page. */
export function mockApi(routes: Record<string, Handler>) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace("/api/v1", "").split("?")[0];
    const handler = routes[`${init?.method ?? "GET"} ${path}`];
    const [status, body] = handler
      ? await handler(typeof init?.body === "string" ? JSON.parse(init.body) : undefined)
      : [200, page([])];
    return reply(status, body);
  });
  vi.stubGlobal("fetch", fn);
  return { fn, urls: () => fn.mock.calls.map(([u]) => u.replace("/api/v1", "")) };
}

export const page = (items: unknown[], total = items.length) => ({ items, total, page: 1, page_size: 20 });

export const session = (role: Role) => ({
  access_token: "t",
  user: { id: 1, email: "a@b.io", full_name: "Test User", role, company_id: role === "CUSTOMER" ? 1 : null, is_active: true, email_verified: true },
});

/** Render inside the same providers as main.tsx, at a given URL. */
export function renderAt(url: string, ui: ReactNode) {
  return render(
    <AuthProvider><CartProvider><ToastProvider><MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter></ToastProvider></CartProvider></AuthProvider>,
  );
}

function reply(status: number, body: unknown) {
  return new Response(body === undefined || status === 204 ? null : JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json" },
  });
}
