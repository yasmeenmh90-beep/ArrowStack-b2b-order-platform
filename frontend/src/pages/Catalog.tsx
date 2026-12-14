import { useState } from "react";
import { Link } from "react-router-dom";
import { api, describeError, money } from "../api";
import { useCart } from "../cart";
import { CategoryArt, Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, PageHeader, Pager, SearchInput, Skeleton, useLoad, useToast } from "../components/ui";
import type { Page, Product } from "../types";

export function Stepper({ value, max, onChange, disabled }: { value: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  const clamp = (v: number) => Math.max(1, Math.min(max || 1, Math.floor(v) || 1));
  return (
    <div className="stepper">
      <button type="button" aria-label="Decrease" disabled={disabled || value <= 1} onClick={() => onChange(clamp(value - 1))}><Icon.minus size={14} /></button>
      <input type="number" inputMode="numeric" aria-label="Quantity" value={value} disabled={disabled}
        onChange={(e) => onChange(clamp(Number(e.target.value)))} />
      <button type="button" aria-label="Increase" disabled={disabled || value >= max} onClick={() => onChange(clamp(value + 1))}><Icon.plus size={14} /></button>
    </div>
  );
}

export default function Catalog() {
  const toast = useToast();
  const { count, refresh } = useCart();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [adding, setAdding] = useState<number | null>(null);

  const categories = useLoad(() => api.get<string[]>("/products/categories"), []);
  const params = new URLSearchParams({ page: String(page), page_size: "12" });
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  const products = useLoad(() => api.get<Page<Product>>(`/products?${params}`), [q, category, page]);

  const add = async (p: Product) => {
    const quantity = qty[p.id] ?? 1;
    setAdding(p.id);
    try {
      await api.post("/cart/items", { product_id: p.id, quantity });
      toast(`Added ${quantity} × ${p.name}`);
      setQty({ ...qty, [p.id]: 1 });
      refresh();
    } catch (e) {
      toast(describeError(e), "error");
    } finally {
      setAdding(null);
    }
  };

  const data = products.data;

  return (
    <>
      <PageHeader
        title="Catalog"
        subtitle="Wholesale prices, excluding VAT. Stock updates as other customers order."
        actions={
          <Link className="btn primary" to="/cart">
            <Icon.cart size={16} /> Cart{count > 0 ? ` (${count})` : ""}
          </Link>
        }
      />
      <div className="toolbar">
        <SearchInput value={q} placeholder="Search by name or SKU" onChange={(v) => { setQ(v); setPage(1); }} />
        <div className="chips" role="group" aria-label="Category">
          <button className="chip" aria-pressed={category === ""} onClick={() => { setCategory(""); setPage(1); }}>All</button>
          {categories.data?.map((c) => (
            <button key={c} className="chip" aria-pressed={category === c} onClick={() => { setCategory(c); setPage(1); }}>{c}</button>
          ))}
        </div>
      </div>

      <ErrorBox error={products.error} />
      {products.loading && !data && <Skeleton rows={4} />}
      {data && data.items.length === 0 && (
        <Empty icon={<Icon.search />} title="No products match">
          Try a different search or category.
        </Empty>
      )}

      <div className="catalog-grid">
        {data?.items.map((p) => {
          const out = p.stock_qty === 0;
          return (
            <article className={`product ${out ? "is-out" : ""}`} key={p.id}>
              <div style={{ position: "relative" }}>
                <CategoryArt category={p.category} />
                <span className="stock-tag"><Badge value={p.stock_status} /></span>
              </div>
              <div className="product-body">
                <span className="sku">{p.sku}</span>
                <div className="product-name">{p.name}</div>
                <div className="muted small">{p.category}</div>
                <div className="product-price">{money(p.unit_price)}<small>/ unit</small></div>
                <div className="muted small">{out ? "Restocking soon" : `${p.stock_qty} available`}</div>
                <div className="product-buy">
                  <Stepper value={qty[p.id] ?? 1} max={p.stock_qty} disabled={out}
                    onChange={(v) => setQty({ ...qty, [p.id]: v })} />
                  <button className="btn primary" disabled={out || adding === p.id} onClick={() => add(p)}>
                    {out ? "Out of stock" : adding === p.id ? "Adding…" : "Add to cart"}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {data && <div style={{ marginTop: 16 }}><Pager page={page} total={data.total} pageSize={data.page_size} onPage={setPage} /></div>}
    </>
  );
}
