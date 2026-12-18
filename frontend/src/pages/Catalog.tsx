import { useState } from "react";
import { Link } from "react-router-dom";
import { api, describeError, money } from "../api";
import { useCart } from "../cart";
import { CategoryThumb, Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, PageHeader, Pager, SearchInput, Skeleton, useLoad, useToast } from "../components/ui";
import type { Page, Product } from "../types";

export function Stepper({ value, max, onChange, disabled }: { value: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  const clamp = (v: number) => Math.max(1, Math.min(max || 1, Math.floor(v) || 1));
  return (
    <input className="qty" type="number" inputMode="numeric" min={1} max={max || 1} aria-label="Quantity"
      value={value} disabled={disabled} onChange={(e) => onChange(clamp(Number(e.target.value)))} />
  );
}

const PAGE_SIZE = 20;

export default function Catalog() {
  const toast = useToast();
  const { count, total, refresh } = useCart();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [adding, setAdding] = useState<number | null>(null);

  const categories = useLoad(() => api.get<string[]>("/products/categories"), []);
  const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  const products = useLoad(() => api.get<Page<Product>>(`/products?${params}`), [q, category, page]);

  const add = async (p: Product) => {
    const quantity = qty[p.id] ?? 1;
    setAdding(p.id);
    try {
      await api.post("/cart/items", { product_id: p.id, quantity });
      toast(`Added ${quantity} × ${p.name} to cart`);
      setQty({ ...qty, [p.id]: 1 });
      refresh();
    } catch (e) {
      toast(describeError(e), "error");
    } finally {
      setAdding(null);
    }
  };

  const data = products.data;
  const rows = data?.items ?? [];

  return (
    <>
      <PageHeader
        title="Catalog"
        subtitle="Prices per unit excluding VAT, with your company's negotiated discount applied. Availability updates live."
        actions={<Link className="btn" to="/cart"><Icon.cart size={16} /> View cart{count > 0 ? ` (${count})` : ""}</Link>}
      />
      <div className="toolbar">
        <SearchInput value={q} placeholder="Search by product or SKU" onChange={(v) => { setQ(v); setPage(1); }} />
        <select value={category} aria-label="Category" onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {categories.data?.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      <ErrorBox error={products.error} />
      {products.loading && !data && <Skeleton rows={8} />}
      {data && (
        <div className="table-card">
          {rows.length === 0 ? (
            <Empty standalone={false} icon={<Icon.search />} title="No products found">Try a different search term or category.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th><th className="hide-sm">Category</th><th className="num">{rows.some((p) => p.your_price && p.your_price !== p.unit_price) ? "Your price" : "Unit price"}</th>
                    <th>Availability</th><th className="num">Quantity</th><th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => {
                    const out = p.stock_qty === 0;
                    return (
                      <tr key={p.id}>
                        <td><div className="product-cell"><CategoryThumb category={p.category} /><div><div className="cell-main">{p.name}</div><div className="sku">{p.sku}</div></div></div></td>
                        <td className="hide-sm muted">{p.category}</td>
                        <td className="num">
                          <div className="cell-main">{money(p.your_price ?? p.unit_price)}</div>
                          {p.your_price && p.your_price !== p.unit_price && <div className="cell-sub"><s>{money(p.unit_price)}</s></div>}
                        </td>
                        <td>
                          <Badge value={p.stock_status} />
                          <div className="cell-sub" style={{ marginTop: 2 }}>{out ? "Back soon" : `${p.stock_qty} available`}</div>
                        </td>
                        <td className="num">
                          <Stepper value={qty[p.id] ?? 1} max={p.stock_qty} disabled={out}
                            onChange={(v) => setQty({ ...qty, [p.id]: v })} />
                        </td>
                        <td className="num">
                          <button className="btn small primary" disabled={out || adding === p.id} onClick={() => add(p)}>
                            <Icon.plus size={14} /> {adding === p.id ? "Adding…" : "Add"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={page} total={data.total} pageSize={data.page_size} onPage={setPage} noun="products" />
        </div>
      )}
      {count > 0 && (
        <div className="cart-bar" role="status">
          <span><Icon.cart size={18} /> <b>{count}</b> item{count === 1 ? "" : "s"} in your cart</span>
          <span className="cart-bar-total">{money(total)} <small>incl. VAT</small></span>
          <Link className="btn primary" to="/cart">Review and place order</Link>
        </div>
      )}
    </>
  );
}
