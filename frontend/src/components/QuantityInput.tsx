import { useState } from "react";

/** Quantity box with a local draft, so half-typed numbers are never saved.
 *  The value is committed on blur or Enter; empty or invalid input reverts. */
export default function QuantityInput({ label, value, max, onCommit, onEditing, disabled }: {
  /** What the quantity is for, e.g. the product name. */
  label: string;
  value: number;
  max: number;
  onCommit: (v: number) => void | Promise<void>;
  /** Told true while there is an uncommitted draft. */
  onEditing?: (editing: boolean) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = async () => {
    if (draft === null) return;
    onEditing?.(false);
    const typed = Math.floor(Number(draft));
    const next = draft.trim() === "" || !Number.isFinite(typed) ? value : Math.max(1, Math.min(max || 1, typed));
    if (next === value) { setDraft(null); return; }
    // Keep showing the new number while it saves, unless the user has typed again since.
    const shown = String(next);
    setDraft(shown);
    await onCommit(next);
    setDraft((d) => (d === shown ? null : d));
  };

  return (
    <input className="qty" type="number" inputMode="numeric" min={1} max={max || 1} aria-label={`Quantity of ${label}`}
      value={draft ?? value} disabled={disabled}
      onChange={(e) => { setDraft(e.target.value); onEditing?.(true); }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
  );
}
