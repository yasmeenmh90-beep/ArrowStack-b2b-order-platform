import { vi } from "vitest";

/** Mock fetch with a queue of [status, body] responses, in call order. */
export function mockFetch(...responses: [number, unknown][]) {
  const fn = vi.fn();
  for (const [status, body] of responses) {
    fn.mockResolvedValueOnce(new Response(body === undefined ? null : JSON.stringify(body), {
      status, headers: { "Content-Type": "application/json" },
    }));
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}
