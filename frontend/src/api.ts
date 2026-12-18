const BASE = import.meta.env.VITE_API_BASE ?? "/api/v1";

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(status: number, code: string, message: string, details: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * The short-lived access token lives only in memory (never localStorage), so a
 * script injected into the page can't read a long-lived credential. The refresh
 * token is an httpOnly cookie the browser sends to /api/v1/auth only.
 */
let accessToken: string | null = null;
export const tokenStore = {
  get: () => accessToken,
  set: (t: string) => { accessToken = t; },
  clear: () => { accessToken = null; },
};
try { localStorage.removeItem("b2b_token"); } catch { /* legacy key from v0.1 */ }

type Session = { access_token: string; user: import("./types").User };
let refreshing: Promise<Session | null> | null = null;

/**
 * Run `fn` while no other tab is using the refresh cookie. Every refresh replaces
 * the cookie, and the API treats a replayed old cookie as theft and ends the
 * session, so two tabs must not refresh at once. Browsers without Web Locks
 * (or plain-HTTP origins) only get the per-tab sharing in refreshSession.
 */
function withSessionLock<T>(fn: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request("b2b-session", fn) as Promise<T> : fn();
}

/** Ends the session on the server. Throws if that fails, because the refresh cookie would still work. */
export function endSession(): Promise<void> {
  return withSessionLock(() => api.post<void>("/auth/logout"));
}

async function requestRefresh(): Promise<Session | null> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/auth/refresh`, { method: "POST", credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "session_refresh_failed", "Cannot reach the server to renew your session. Please try again.", null);
  }
  if (res.status === 401) {
    tokenStore.clear();
    return null;
  }
  if (!res.ok) {
    throw new ApiError(res.status, "session_refresh_failed", "Your session couldn't be renewed right now. Please try again in a moment.", null);
  }
  const session = (await res.json()) as Session;
  tokenStore.set(session.access_token);
  return session;
}

/**
 * Exchange the refresh cookie for a new access token. Concurrent callers share one request.
 * Resolves to null only when the API says the session is over (401). Anything else
 * (rate limit, outage, offline) throws, because the user may still be signed in.
 */
export function refreshSession(): Promise<Session | null> {
  refreshing ??= withSessionLock(requestRefresh).finally(() => { refreshing = null; });
  return refreshing;
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

/** Authenticated fetch. Refreshes an expired access token once, and turns every failure into an ApiError. */
async function send(method: string, path: string, body?: BodyInit, contentType?: string, retried = false): Promise<Response> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (contentType) headers["Content-Type"] = contentType;

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "network_error", "Cannot reach the server. Is the API running?", null);
  }
  if (res.ok) return res;

  if (res.status === 401 && !path.startsWith("/auth/") && !retried) {
    if (await refreshSession()) return send(method, path, body, contentType, true);
    onUnauthorized();
  }
  const err = (await res.json().catch(() => null))?.error ?? {};
  throw new ApiError(res.status, err.code ?? "error", err.message ?? res.statusText, err.details);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = body === undefined
    ? await send(method, path)
    : await send(method, path, JSON.stringify(body), "application/json");
  if (res.status === 204) return undefined as T;
  return (await res.json().catch(() => null)) as T;
}

/** Download a file from the API (with auth) and save it with the server's filename. */
export async function download(path: string, fallbackName: string) {
  const res = await send("GET", path);
  const name = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function uploadFile<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  return (await send("POST", path, form)).json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  del: <T>(path: string) => request<T>("DELETE", path),
};

/** Turn an ApiError into one readable line, including field/stock details. */
export function describeError(e: unknown): string {
  if (!(e instanceof ApiError)) return String(e);
  if (e.code === "rate_limited") {
    const s = (e.details as { retry_after_seconds?: number } | null)?.retry_after_seconds;
    return s ? `${e.message} (try again in ${s < 60 ? `${s}s` : `${Math.ceil(s / 60)} min`})` : e.message;
  }
  const d = e.details;
  if (Array.isArray(d) && d.length) {
    const parts = d.map((x: Record<string, unknown>) =>
      x.field
        ? `${x.field}: ${x.message}`
        : x.sku
          ? `${x.sku}: ${x.issue} (requested ${x.requested}, available ${x.available})`
          : (x.issue as string) ?? JSON.stringify(x),
    );
    return `${e.message} — ${parts.join("; ")}`;
  }
  if (d && typeof d === "object" && "available" in d) {
    return `${e.message} (available: ${(d as { available: number }).available})`;
  }
  return e.message;
}

export function money(v: string | number): string {
  return new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(Number(v));
}

/** "0.0550" -> "5.5%", "0.2000" -> "20%" */
export function pct(rate: string | number, isFraction = true): string {
  // Number() drops trailing zeros and floating-point noise.
  return `${Number((Number(rate) * (isFraction ? 100 : 1)).toFixed(2))}%`;
}

/** plural(1, "unit") -> "1 unit", plural(3, "unit") -> "3 units" */
export function plural(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** A date without a time ("2027-01-17"), shown as that day in every time zone. */
export function fmtDay(v: string): string {
  return new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function fmtDate(v: string): string {
  return new Date(v).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}
