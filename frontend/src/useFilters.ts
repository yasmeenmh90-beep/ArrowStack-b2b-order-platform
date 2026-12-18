import { useSearchParams } from "react-router-dom";

/** List filters kept in the URL, so reload, Back and shared links keep them
 *  and a plain sidebar link (no query string) resets them. */
export function useFilters() {
  const [params, setParams] = useSearchParams();

  /** Current value of a filter; unknown values (e.g. a hand-edited URL) count as "no filter". */
  const get = (key: string, allowed?: string[]) => {
    const value = params.get(key) ?? "";
    return allowed && !allowed.includes(value) ? "" : value;
  };

  /** Change filters ("" removes one). Goes back to page 1 unless the change is the page itself. */
  const set = (changes: Record<string, string>, options?: { replace?: boolean }) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries({ page: "", ...changes })) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, options);

  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const setPage = (p: number) => set({ page: p > 1 ? String(p) : "" });

  return { get, set, page, setPage };
}
