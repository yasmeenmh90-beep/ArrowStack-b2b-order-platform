import { useState } from "react";
import { Link } from "react-router-dom";
import { api, describeError, money } from "../api";
import { useCart } from "../cart";
import { CategoryThumb, Icon } from "../components/icons";
import QuantityInput from "../components/QuantityInput";
import { Badge, Empty, ErrorBox, PageHeader, Pager, SearchInput, Skeleton, useLoad, useToast } from "../components/ui";
import type { Page, Product } from "../types";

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
      setQty((prev) => ({ ...prev, [p.id]: 1 }));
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
        subtitle="Prices per unit excluding VAT, with your company's negotiated discount applied. Stock is checked again when you order."
        actions={<Link className="btn" to="/cart"><Icon.cart size={16} /> View cart{count > 0 ? ` (${count})` : ""}</Link>}
      />
      <div className="toolbar">
        <SearchInput value={q} placeholder="Search by product or SKU" onChange={(v) => { setQ(v); setPage(1); }} />
        <select value={category} aria-label="Category" onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {categories.data?.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      <ErrorBox error={products.error} onRetry={products.reload} />
      {products.loading && !data && <Skeleton rows={8} />}
      {data && (
        <div className="table-card">
          {rows.length === 0 ? (
            <Empty standalone={false} icon={<Icon.search />} title="No products found"
              action={(q || category) && <button type="button" className="btn" onClick={() => { setQ(""); setCategory(""); setPage(1); }}>Clear filters</button>}>Try a different search term or category.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="table stack-sm stack-catalog">
                <thead>
                  <tr>
                    <th>Product</th><th className="hide-sm">Category</th><th className="num">{rows.some((p) => p.your_price && p.your_price !== p.unit_price) ? "Your price" : "Unit price"}</th>
                    <th>Availability</th><th className="num">Quantity</th><th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => {
                    const out = p.stock_qty === 0;
                    const discounted = !!p.your_price && p.your_price !== p.unit_price;
                    return (
                      <tr key={p.id}>
                        <td><div className="product-cell"><CategoryThumb category={p.category} /><div><div className="cell-main">{p.name}</div><div className="sku">{p.sku}</div></div></div></td>
                        <td className="hide-sm muted">{p.category}</td>
                        <td className="num">
                          <div className={`price-now ${discounted ? "discounted" : ""}`}>{money(p.your_price ?? p.unit_price)}</div>
                          {discounted && <div className="price-was">List <s>{money(p.unit_price)}</s></div>}
                        </td>
                        <td>
                          <Badge value={p.stock_status} />
                          <div className="cell-sub" style={{ marginTop: 2 }}>{out ? "Back soon" : `${p.stock_qty} available`}</div>
                        </td>
                        <td className="num">
                          <QuantityInput label={p.name} value={qty[p.id] ?? 1} max={p.stock_qty} disabled={out}
                            onCommit={(v) => setQty((prev) => ({ ...prev, [p.id]: v }))} />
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
          <span className="cart-bar-count"><Icon.cart size={18} /><span><b>{count}</b> item{count === 1 ? "" : "s"} in your cart</span></span>
          <span className="cart-bar-total">{money(total)} <small>incl. VAT</small></span>
          <Link className="btn primary" to="/cart">Review and place order</Link>
        </div>
      )}
    </>
  );
}
