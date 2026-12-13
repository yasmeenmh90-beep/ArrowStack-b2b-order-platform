import { useState } from "react";
import { Link } from "react-router-dom";
import { api, describeError, money } from "../api";
import { Badge, Empty, ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { Page, Product } from "../types";

export default function Catalog() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);

  const categories = useLoad(() => api.get<string[]>("/products/categories"), []);
  const params = new URLSearchParams({ page: String(page), page_size: "12" });
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  const products = useLoad(() => api.get<Page<Product>>(`/products?${params}`), [q, category, page]);

  const add = async (p: Product) => {
    const quantity = qty[p.id] ?? 1;
    try {
      await api.post("/cart/items", { product_id: p.id, quantity });
      setFlash({ ok: true, msg: `Added ${quantity} × ${p.name} to cart` });
    } catch (e) {
      setFlash({ ok: false, msg: describeError(e) });
    }
  };

  const data = products.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <>
      <PageHeader title="Catalog" actions={<Link className="btn" to="/cart">View cart →</Link>} />
      <div className="filters">
        <input placeholder="Search name or SKU…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {categories.data?.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {flash && <div className={`alert ${flash.ok ? "success" : "error"}`}>{flash.msg}</div>}
      <ErrorBox error={products.error} />
      {data && data.items.length === 0 && <Empty>No products match your search.</Empty>}
      <div className="grid">
        {data?.items.map((p) => (
          <div className="card product" key={p.id}>
            <div className="row between">
              <span className="sku">{p.sku}</span>
              <Badge value={p.stock_status} />
            </div>
            <h3>{p.name}</h3>
            <div className="muted small">{p.category}</div>
            <div className="price">{money(p.unit_price)}</div>
            <div className="muted small">{p.stock_qty} available</div>
            <div className="row">
              <input
                type="number"
                min={1}
                max={p.stock_qty || 1}
                value={qty[p.id] ?? 1}
                onChange={(e) => setQty({ ...qty, [p.id]: Math.max(1, Number(e.target.value)) })}
                className="qty"
                disabled={p.stock_qty === 0}
              />
              <button className="btn primary" disabled={p.stock_qty === 0} onClick={() => add(p)}>
                {p.stock_qty === 0 ? "Out of stock" : "Add to cart"}
              </button>
            </div>
          </div>
        ))}
      </div>
      {pages > 1 && (
        <div className="pager">
          <button className="btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
          <span>Page {page} of {pages}</span>
          <button className="btn small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}
