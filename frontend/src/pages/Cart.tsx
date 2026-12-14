import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, money } from "../api";
import { useCart } from "../cart";
import { CategoryArt, Icon } from "../components/icons";
import { Empty, ErrorBox, PageHeader, Skeleton, useLoad, useToast } from "../components/ui";
import type { Cart as CartT, Order } from "../types";
import { Stepper } from "./Catalog";

export default function Cart() {
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh } = useCart();
  const cart = useLoad(() => api.get<CartT>("/cart"), []);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const mutate = async (fn: () => Promise<CartT | void>) => {
    setError(null);
    try {
      const next = await fn();
      if (next) cart.setData(next);
      else await cart.reload();
      refresh();
    } catch (e) {
      setError(e);
    }
  };

  const checkout = async () => {
    setBusy(true);
    setError(null);
    try {
      const order = await api.post<Order>("/orders", { notes: notes || null });
      refresh();
      toast(`Order ${order.order_number} placed`);
      navigate(`/orders/${order.id}`);
    } catch (e) {
      setError(e);
      cart.reload();
    } finally {
      setBusy(false);
    }
  };

  const c = cart.data;
  const units = c?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;

  return (
    <>
      <PageHeader title="Cart" subtitle={c && c.items.length > 0 ? `${c.items.length} products, ${units} units` : undefined} />
      <ErrorBox error={error ?? cart.error} />
      {c?.warnings.map((w) => (
        <div key={w} className="alert warn"><Icon.alert size={16} /><span>{w}. Lower the quantity or remove it to check out.</span></div>
      ))}
      {cart.loading && !c && <Skeleton rows={3} />}
      {c && c.items.length === 0 && (
        <Empty icon={<Icon.cart />} title="Your cart is empty">
          Add products from the catalog and they'll appear here.
          <div><Link className="btn primary" to="/catalog">Browse the catalog</Link></div>
        </Empty>
      )}
      {c && c.items.length > 0 && (
        <div className="cart-layout">
          <div className="panel">
            {c.items.map((i) => (
              <div className="cart-line" key={i.id}>
                <CategoryArt category={i.product.category} />
                <div>
                  <div className="cell-main">{i.product.name}</div>
                  <div className="cell-sub">{i.product.sku} · {money(i.product.unit_price)} each</div>
                </div>
                <Stepper value={i.quantity} max={Math.max(i.product.stock_qty, i.quantity)}
                  onChange={(v) => v !== i.quantity && mutate(() => api.patch<CartT>(`/cart/items/${i.id}`, { quantity: v }))} />
                <div className="line-total">{money(i.line_total)}</div>
                <button className="icon-btn" aria-label={`Remove ${i.product.name}`} title="Remove"
                  onClick={() => mutate(() => api.del(`/cart/items/${i.id}`))}>
                  <Icon.trash size={17} />
                </button>
              </div>
            ))}
          </div>
          <aside className="panel summary">
            <h2>Order summary</h2>
            <div className="sum-row"><span>Subtotal</span><span>{money(c.subtotal)}</span></div>
            <div className="sum-row"><span>VAT (20%)</span><span>{money(c.tax_amount)}</span></div>
            <div className="sum-row grand"><span>Total</span><span>{money(c.total)}</span></div>
            <label>
              Notes for the warehouse <span className="hint">Optional — PO number, delivery window</span>
              <textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <button className="btn primary block" disabled={busy || c.warnings.length > 0} onClick={checkout}>
              {busy ? "Placing order…" : `Place order · ${money(c.total)}`}
            </button>
            <p className="muted small" style={{ margin: 0 }}>
              Stock is reserved when you place the order. Your invoice is issued once we approve it.
            </p>
          </aside>
        </div>
      )}
    </>
  );
}
