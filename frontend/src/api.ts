const BASE = import.meta.env.VITE_API_BASE ?? "/api/v1";
const TOKEN_KEY = "b2b_token";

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

export const tokenStore = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* storage unavailable: session-only login */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network_error", "Cannot reach the server. Is the API running?", null);
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== "/auth/login") onUnauthorized();
    const err = data?.error ?? {};
    throw new ApiError(res.status, err.code ?? "error", err.message ?? res.statusText, err.details);
  }
  return data as T;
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
  const n = Number(rate) * (isFraction ? 100 : 1);
  return `${Number.isInteger(n) ? n : n.toFixed(1).replace(/\.0$/, "")}%`;
}

export function fmtDate(v: string): string {
  return new Date(v).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}
