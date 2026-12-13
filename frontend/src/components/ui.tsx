import { useCallback, useEffect, useState, type ReactNode } from "react";
import { describeError } from "../api";

const BADGE_CLASS: Record<string, string> = {
  PENDING: "amber",
  APPROVED: "blue",
  SHIPPED: "violet",
  DELIVERED: "green",
  CANCELLED: "grey",
  UNPAID: "amber",
  PAID: "green",
  VOID: "grey",
  IN_STOCK: "green",
  LOW_STOCK: "amber",
  OUT_OF_STOCK: "red",
  OVERDUE: "red",
  ADMIN: "violet",
  STAFF: "blue",
  CUSTOMER: "grey",
};

export function Badge({ value }: { value: string }) {
  return <span className={`badge ${BADGE_CLASS[value] ?? "grey"}`}>{value.replace(/_/g, " ")}</span>;
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div className="alert error" role="alert">
      {describeError(error)}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="page-header">
      <h1>{title}</h1>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** Load data on mount / when deps change; exposes reload for after mutations. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    return run()
      .then(setData)
      .catch(setError)
      .finally(() => setLoading(false));
  }, [run]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}
