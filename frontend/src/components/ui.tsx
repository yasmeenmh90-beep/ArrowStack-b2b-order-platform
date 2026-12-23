import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router-dom";
import { describeError } from "../api";
import { Icon } from "./icons";

// ---------- Badges ----------
const BADGE_CLASS: Record<string, string> = {
  PENDING: "amber", APPROVED: "blue", SHIPPED: "violet", DELIVERED: "green", CANCELLED: "grey",
  UNPAID: "amber", PAID: "green", VOID: "grey", OVERDUE: "red", REFUND_DUE: "red", REFUNDED: "grey",
  IN_STOCK: "green", LOW_STOCK: "amber", OUT_OF_STOCK: "red",
  ADMIN: "violet", STAFF: "blue", CUSTOMER: "grey",
};
const BADGE_TEXT: Record<string, string> = {
  IN_STOCK: "In stock", LOW_STOCK: "Low stock", OUT_OF_STOCK: "Out of stock",
  REFUND_DUE: "Refund due", REFUNDED: "Refunded",
  ADMIN: "Admin", STAFF: "Staff", CUSTOMER: "Buyer",
};

export type Tone = "green" | "amber" | "red" | "blue" | "violet" | "grey";

export function Badge({ value, text, tone }: { value: string; text?: string; tone?: Tone }) {
  const label = text ?? BADGE_TEXT[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
  return <span className={`badge ${tone ?? BADGE_CLASS[value] ?? "grey"}`}><i />{label}</span>;
}

// ---------- Feedback ----------
export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="alert error" role="alert">
      <Icon.alert size={16} />
      <span className="grow">{describeError(error)}</span>
      {onRetry && <button type="button" className="btn small" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Empty({ icon, title, children, action, standalone = true }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; standalone?: boolean }) {
  return (
    <div className={`empty ${standalone ? "empty-standalone" : ""}`}>
      {icon && <div className="empty-icon">{icon}</div>}
      <div className="empty-title">{title}</div>
      {children && <div className="empty-body">{children}</div>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

/** Summary card with a tinted icon; a link when `to` is given. `attn` colours the note when it needs action. */
export function Stat({ label, value, note, icon, tone, attn, to }: {
  label: string; value: ReactNode; note: string; icon: ReactNode; tone: "amber" | "blue" | "orange" | "red" | "green"; attn?: boolean; to?: string;
}) {
  const body = (
    <>
      <div className="stat-top"><span className="stat-label">{label}</span><span className="stat-icon">{icon}</span></div>
      <div className="stat-value">{value}</div>
      <div className={`stat-foot ${attn ? "attn" : ""}`}>{note}</div>
    </>
  );
  return to ? <Link to={to} className={`stat ${tone}`}>{body}</Link> : <div className={`stat ${tone}`}>{body}</div>;
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton-row" />)}
    </div>
  );
}

/** Browser-tab title for the current page. */
export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} · ArrowDistrib`; }, [title]);
}

export function PageHeader({ title, subtitle, actions, badge }: { title: string; subtitle?: ReactNode; actions?: ReactNode; badge?: ReactNode }) {
  useTitle(title);
  return (
    <header className="page-header">
      <div>
        <div className="page-title-row"><h1>{title}</h1>{badge}</div>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

/** Footer row for a table card: "Showing 1–20 of 54" plus Previous/Next. */
export function Pager({ page, total, pageSize, onPage, noun = "results" }: { page: number; total: number; pageSize: number; onPage: (p: number) => void; noun?: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const beyond = page > pages; // e.g. an old link, or the last row of the last page was just removed
  const from = total === 0 || beyond ? 0 : (page - 1) * pageSize + 1;
  const to = beyond ? 0 : Math.min(total, page * pageSize);
  return (
    <div className="table-foot">
      <span>Showing {from}–{to} of {total} {noun}</span>
      {(pages > 1 || beyond) && (
        <nav className="pager" aria-label="Pagination">
          <button className="btn small" disabled={page <= 1} onClick={() => onPage(Math.min(page - 1, pages))}>Previous</button>
          <button className="btn small" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
        </nav>
      )}
    </div>
  );
}

/** Segmented filter control; options are [value, label, count?]. */
export function Segmented({ value, options, onChange, label }: { value: string; options: [string, string, number?][]; onChange: (v: string) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, l, c]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
          {l}{c !== undefined && <span className="count">{c}</span>}
        </button>
      ))}
    </div>
  );
}

const SEARCH_DELAY_MS = 250;

/** Search box that reports its value once typing pauses (or on blur / Enter), not on every key. */
export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [draft, setDraft] = useState(value);
  const sent = useRef(value);
  const report = useRef(onChange);
  useEffect(() => { report.current = onChange; });

  // Follow changes made elsewhere: global search, Back, or a sidebar link clearing the filters.
  const { key } = useLocation();
  useEffect(() => {
    if (value !== sent.current) { sent.current = value; setDraft(value); }
  }, [value, key]);

  const send = useCallback((v: string) => {
    if (v !== sent.current) { sent.current = v; report.current(v); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => send(draft), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, send]);

  return (
    <div className="search">
      <Icon.search size={16} />
      <input value={draft} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setDraft(e.target.value)}
        onBlur={() => send(draft)} onKeyDown={(e) => { if (e.key === "Enter") send(draft); }} />
    </div>
  );
}

// ---------- Modal ----------
export function Modal({
  title, children, onClose, onSubmit, submitLabel, danger, busy, error, cancelLabel = "Cancel",
}: {
  cancelLabel?: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
  onSubmit: () => void | Promise<void>;
  submitLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: unknown;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const pressedBackdrop = useRef(false);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    opener.current ??= document.activeElement;
    if (d && !d.open) {
      d.showModal();
      // React's autoFocus runs before the dialog is visible, so fields opt in with data-autofocus.
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    return () => {
      // Back to the button that opened the dialog, or to the page if that button is gone.
      const back = opener.current;
      if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
      else document.querySelector("main")?.focus();
    };
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <dialog ref={ref} className="modal" aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}
      // Close only if the press also began on the backdrop; dragging a text selection out must not.
      onMouseDown={(e) => { pressedBackdrop.current = e.target === ref.current; }}
      onClick={(e) => { if (e.target === ref.current && pressedBackdrop.current) onClose(); }}>
      <form onSubmit={submit}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon.x /></button>
        </div>
        <div className="modal-body">
          <ErrorBox error={error} />
          {children}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>{cancelLabel}</button>
          <button className={`btn ${danger ? "danger" : "primary"}`} disabled={busy}>
            {busy ? "Working…" : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Small helper for "open a modal, run an API call, close on success". */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(async (fn: () => Promise<unknown>, onDone?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone?.();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }, []);
  const reset = useCallback(() => setError(null), []);
  return { busy, error, run, reset };
}

// ---------- Toasts ----------
type ToastAction = { label: string; onClick: () => void };
type Toast = { id: number; text: string; tone: "ok" | "error"; action?: ToastAction };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"], action?: ToastAction) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok", action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone, action }]);
    setTimeout(() => dismiss(id), action ? 12000 : 3800); // leave time to use the button
  }, [dismiss]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.tone === "ok" ? <Icon.check size={16} /> : <Icon.alert size={16} />}
            {t.text}
            {t.action && <button className="btn small" onClick={() => { dismiss(t.id); t.action!.onClick(); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ---------- Data loading ----------
/** Load data on mount / when deps change; exposes reload for after mutations. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);

  // Only the newest request may update state: a slow reply to an earlier
  // search or filter must not replace the current results.
  const latest = useRef(0);

  const reload = useCallback(() => {
    const request = ++latest.current;
    const ifLatest = (fn: () => void) => { if (request === latest.current) fn(); };
    setLoading(true);
    setError(null);
    return run()
      .then((d) => ifLatest(() => setData(d)))
      .catch((e) => ifLatest(() => setError(e)))
      .finally(() => ifLatest(() => setLoading(false)));
  }, [run]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}

const AVATAR_TONES = ["av-green", "av-blue", "av-amber", "av-rose", "av-violet", "av-teal"];
/** Stable colour per person, so the same name always gets the same avatar. */
export function avatarTone(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}
