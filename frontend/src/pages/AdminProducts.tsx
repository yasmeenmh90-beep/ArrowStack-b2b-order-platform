import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { api, money } from "../api";
import { Badge, Empty, ErrorBox, PageHeader, useLoad } from "../components/ui";
import type { Page, Product } from "../types";

const EMPTY = { sku: "", name: "", category: "", unit_price: "", stock_qty: "0", low_stock_threshold: "10" };

export default function AdminProducts() {
  const [search] = useSearchParams();
  const [q, setQ] = useState("");
  const [stock, setStock] = useState(search.get("stock_status") ?? "");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), page_size: "25", include_inactive: "true" });
  if (q) params.set("q", q);
  if (stock) params.set("stock_status", stock);
  const products = useLoad(() => api.get<Page<Product>>(`/products?${params}`), [q, stock, page]);

  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post("/products", {
        ...form,
        category: form.category || null,
        stock_qty: Number(form.stock_qty),
        low_stock_threshold: Number(form.low_stock_threshold),
      });
      setForm(EMPTY);
      setShowForm(false);
      products.reload();
    } catch (err) {
      setError(err);
    }
  };

  const adjust = async (p: Product) => {
    const raw = window.prompt(`Stock adjustment for ${p.sku} (current ${p.stock_qty}). Use -5 to remove, 20 to add:`);
    if (!raw) return;
    const delta = Number(raw);
    if (!Number.isInteger(delta) || delta === 0) return setError(new Error("Enter a non-zero whole number"));
    const reason = window.prompt("Reason (e.g. supplier delivery, damaged goods, stock count):");
    if (!reason) return;
    setError(null);
    try {
      await api.post(`/products/${p.id}/stock-adjustments`, { delta, reason });
      products.reload();
    } catch (err) {
      setError(err);
    }
  };

  const editPrice = async (p: Product) => {
    const raw = window.prompt(`New unit price for ${p.sku}:`, p.unit_price);
    if (!raw) return;
    setError(null);
    try {
      await api.patch(`/products/${p.id}`, { unit_price: raw });
      products.reload();
    } catch (err) {
      setError(err);
    }
  };

  const toggle = async (p: Product) => {
    setError(null);
    try {
      await api.patch(`/products/${p.id}`, { is_active: !p.is_active });
      products.reload();
    } catch (err) {
      setError(err);
    }
  };

  const data = products.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const field = (k: keyof typeof EMPTY) => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }),
  });

  return (
    <>
      <PageHeader
        title="Products & stock"
        actions={<button className="btn primary" onClick={() => setShowForm(!showForm)}>{showForm ? "Close" : "New product"}</button>}
      />
      <ErrorBox error={error ?? products.error} />
      {showForm && (
        <form className="card form-grid" onSubmit={create}>
          <label>SKU<input required {...field("sku")} placeholder="COF-ARB-1KG" /></label>
          <label>Name<input required {...field("name")} /></label>
          <label>Category<input {...field("category")} /></label>
          <label>Unit price (€)<input required type="number" step="0.01" min="0" {...field("unit_price")} /></label>
          <label>Opening stock<input type="number" min="0" {...field("stock_qty")} /></label>
          <label>Low-stock threshold<input type="number" min="0" {...field("low_stock_threshold")} /></label>
          <button className="btn primary">Create product</button>
        </form>
      )}
      <div className="filters">
        <input placeholder="Search name or SKU…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select value={stock} onChange={(e) => { setStock(e.target.value); setPage(1); }}>
          <option value="">Any stock level</option>
          <option value="IN_STOCK">In stock</option>
          <option value="LOW_STOCK">Low stock</option>
          <option value="OUT_OF_STOCK">Out of stock</option>
        </select>
      </div>
      {data?.items.length === 0 && <Empty>No products match.</Empty>}
      {!!data?.items.length && (
        <table className="table">
          <thead>
            <tr><th>SKU</th><th>Name</th><th>Category</th><th className="num">Price</th><th className="num">Stock</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {data.items.map((p) => (
              <tr key={p.id} className={p.is_active ? undefined : "inactive"}>
                <td className="sku">{p.sku}</td>
                <td>{p.name}{!p.is_active && <span className="muted small"> (inactive)</span>}</td>
                <td>{p.category}</td>
                <td className="num">{money(p.unit_price)}</td>
                <td className="num">{p.stock_qty} <span className="muted small">/ min {p.low_stock_threshold}</span></td>
                <td><Badge value={p.stock_status} /></td>
                <td className="row">
                  <button className="btn small" onClick={() => adjust(p)}>Adjust stock</button>
                  <button className="btn small ghost" onClick={() => editPrice(p)}>Price</button>
                  <button className="btn small ghost" onClick={() => toggle(p)}>{p.is_active ? "Deactivate" : "Activate"}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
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
