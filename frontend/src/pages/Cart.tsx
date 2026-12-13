import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, money } from "../api";
import { Empty, ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { Cart as CartT, Order } from "../types";

export default function Cart() {
  const navigate = useNavigate();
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
    } catch (e) {
      setError(e);
    }
  };

  const checkout = async () => {
    setBusy(true);
    setError(null);
    try {
      const order = await api.post<Order>("/orders", { notes: notes || null });
      navigate(`/orders/${order.id}`);
    } catch (e) {
      setError(e);
      cart.reload();
    } finally {
      setBusy(false);
    }
  };

  const c = cart.data;
  return (
    <>
      <PageHeader title="Cart" />
      <ErrorBox error={error ?? cart.error} />
      {c?.warnings.map((w) => <div key={w} className="alert warn">{w}</div>)}
      {c && c.items.length === 0 && (
        <Empty>Your cart is empty. <Link to="/catalog">Browse the catalog</Link>.</Empty>
      )}
      {c && c.items.length > 0 && (
        <div className="two-col">
          <table className="table">
            <thead>
              <tr><th>Product</th><th>Unit price</th><th>Qty</th><th className="num">Line total</th><th /></tr>
            </thead>
            <tbody>
              {c.items.map((i) => (
                <tr key={i.id}>
                  <td><div>{i.product.name}</div><div className="sku">{i.product.sku}</div></td>
                  <td>{money(i.product.unit_price)}</td>
                  <td>
                    <input
                      type="number"
                      className="qty"
                      min={1}
                      defaultValue={i.quantity}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (v > 0 && v !== i.quantity)
                          mutate(() => api.patch<CartT>(`/cart/items/${i.id}`, { quantity: v }));
                      }}
                    />
                  </td>
                  <td className="num">{money(i.line_total)}</td>
                  <td>
                    <button className="btn ghost small" onClick={() => mutate(() => api.del(`/cart/items/${i.id}`))}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="card summary">
            <div className="row between"><span>Subtotal</span><span>{money(c.subtotal)}</span></div>
            <div className="row between"><span>VAT</span><span>{money(c.tax_amount)}</span></div>
            <div className="row between total"><span>Total</span><span>{money(c.total)}</span></div>
            <label>
              Order notes
              <textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)}
                placeholder="Delivery instructions, PO number…" />
            </label>
            <button className="btn primary" disabled={busy || c.warnings.length > 0} onClick={checkout}>
              {busy ? "Placing order…" : "Place order"}
            </button>
            {c.warnings.length > 0 && <div className="muted small">Fix the warnings above to check out.</div>}
          </div>
        </div>
      )}
    </>
  );
}
