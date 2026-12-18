import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, money, pct, plural } from "../api";
import { useCart } from "../cart";
import { CategoryThumb, Icon } from "../components/icons";
import QuantityInput from "../components/QuantityInput";
import { Empty, ErrorBox, PageHeader, Skeleton, useLoad, useToast } from "../components/ui";
import type { Cart as CartT, Order } from "../types";

export default function Cart() {
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh } = useCart();
  const cart = useLoad(() => api.get<CartT>("/cart"), []);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(0);
  const queue = useRef<Promise<void>>(Promise.resolve());

  /** Cart changes run one at a time, so an older reply can't overwrite a newer one. */
  const mutate = (fn: () => Promise<CartT | void>) => {
    setSaving((n) => n + 1);
    queue.current = queue.current.then(async () => {
      setError(null);
      try {
        const next = await fn();
        if (next) cart.setData(next);
        else await cart.reload();
        refresh();
      } catch (e) {
        setError(e);
      } finally {
        setSaving((n) => n - 1);
      }
    });
    return queue.current;
  };
  // Never check out while the cart on screen differs from the one on the server.
  const unsaved = editing || saving > 0;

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
      <PageHeader
        title="Cart"
        subtitle={c && c.items.length > 0 ? `${plural(c.items.length, "line")}, ${plural(units, "unit")}` : undefined}
        actions={<Link className="btn" to="/catalog"><Icon.plus size={16} /> Add more products</Link>}
      />
      <ErrorBox error={error ?? cart.error} onRetry={error ? undefined : cart.reload} />
      {c?.warnings.map((w) => (
        <div key={w} className="alert warn"><Icon.alert size={16} /><span className="grow">{w}. Lower the quantity or remove the line to check out.</span></div>
      ))}
      {cart.loading && !c && <Skeleton rows={3} />}
      {c && c.items.length === 0 && (
        <Empty icon={<Icon.cart />} title="Your cart is empty" action={<Link className="btn primary" to="/catalog">Browse catalog</Link>}>
          Add products from the catalog to start an order.
        </Empty>
      )}
      {c && c.items.length > 0 && (
        <div className="cart-layout">
          <div className="table-card">
            <div className="table-scroll">
              <table className="table stack-sm stack-cart">
                <thead>
                  <tr><th>Product</th><th className="num">Unit price</th><th className="num hide-sm">VAT</th><th className="num">Quantity</th><th className="num">Line total</th><th /></tr>
                </thead>
                <tbody>
                  {c.items.map((i) => (
                    <tr key={i.id}>
                      <td><div className="product-cell"><CategoryThumb category={i.product.category} /><div><div className="cell-main">{i.product.name}</div><div className="sku">{i.product.sku}</div></div></div></td>
                      <td className="num">
                        <div className="cell-main">{money(i.unit_price)}</div>
                        {i.unit_price !== i.list_price && <div className="price-was">List <s>{money(i.list_price)}</s></div>}
                      </td>
                      <td className="num muted hide-sm">{pct(i.vat_rate)}</td>
                      <td className="num">
                        <QuantityInput label={i.product.name} value={i.quantity} max={Math.max(i.product.stock_qty, i.quantity)}
                          onEditing={setEditing}
                          onCommit={(v) => mutate(() => api.patch<CartT>(`/cart/items/${i.id}`, { quantity: v }))} />
                      </td>
                      <td className="num cell-main">{money(i.line_total)}</td>
                      <td className="num">
                        <button className="icon-btn" aria-label={`Remove ${i.product.name}`} title="Remove"
                          onClick={() => mutate(() => api.del(`/cart/items/${i.id}`))}>
                          <Icon.trash size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <aside className="card card-pad summary">
            <h2>Order summary</h2>
            <div className="sum-row"><span>Subtotal</span><span>{money(c.subtotal)}</span></div>
            {Number(c.discount_percent) > 0 && <div className="sum-row small save"><span>Includes your {pct(c.discount_percent, false)} trade discount</span><span /></div>}
            <div className="sum-row"><span>VAT</span><span>{money(c.tax_amount)}</span></div>
            <div className="sum-row grand"><span>Total</span><span>{money(c.total)}</span></div>
            <label>
              Notes <span className="hint">PO number or delivery instructions (optional)</span>
              <textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <button className="btn primary block" disabled={busy || unsaved || c.warnings.length > 0} onClick={checkout}>
              {busy ? "Placing order…" : unsaved ? "Updating cart…" : "Place order"}
            </button>
            {c.credit?.limit && (
              <div className="credit-box">
                <div className="sum-row small"><span>Credit limit</span><span>{money(c.credit.limit)}</span></div>
                <div className="sum-row small"><span>Already committed</span><span>{money(c.credit.used)}</span></div>
                <div className="sum-row small"><b>Available</b><b>{money(Math.max(0, Number(c.credit.available)))}</b></div>
              </div>
            )}
            <p className="muted small">Stock is reserved when you place the order. An invoice is issued once the order is approved.</p>
          </aside>
        </div>
      )}
    </>
  );
}
