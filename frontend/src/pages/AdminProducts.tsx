import { useState, type ChangeEvent, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { api, money } from "../api";
import { Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, Modal, PageHeader, Pager, SearchInput, Skeleton, useAction, useLoad, useToast } from "../components/ui";
import type { Page, Product } from "../types";

const EMPTY = { sku: "", name: "", category: "", unit_price: "", stock_qty: "0", low_stock_threshold: "10" };
type Dialog = { kind: "stock" | "price" | "toggle"; product: Product } | null;

export default function AdminProducts() {
  const toast = useToast();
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
  const create = useAction();

  const [dialog, setDialog] = useState<Dialog>(null);
  const [delta, setDelta] = useState("");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [reason, setReason] = useState("");
  const [price, setPrice] = useState("");
  const act = useAction();

  const open = (kind: NonNullable<Dialog>["kind"], product: Product) => {
    setDialog({ kind, product });
    setDelta(""); setReason(""); setDirection("in"); setPrice(product.unit_price);
    act.reset();
  };
  const close = () => setDialog(null);

  const submitCreate = (e: FormEvent) => {
    e.preventDefault();
    create.run(async () => {
      const p = await api.post<Product>("/products", {
        ...form,
        category: form.category || null,
        stock_qty: Number(form.stock_qty),
        low_stock_threshold: Number(form.low_stock_threshold),
      });
      toast(`${p.sku} added to the catalog`);
      setForm(EMPTY);
      setShowForm(false);
      products.reload();
    });
  };

  const submitDialog = () => {
    if (!dialog) return;
    const p = dialog.product;
    act.run(async () => {
      if (dialog.kind === "stock") {
        const n = Math.abs(Math.trunc(Number(delta)));
        await api.post(`/products/${p.id}/stock-adjustments`, { delta: direction === "in" ? n : -n, reason });
        toast(`${p.sku} stock ${direction === "in" ? "increased" : "reduced"} by ${n}`);
      } else if (dialog.kind === "price") {
        await api.patch(`/products/${p.id}`, { unit_price: price });
        toast(`${p.sku} price updated to ${money(price)}`);
      } else {
        await api.patch(`/products/${p.id}`, { is_active: !p.is_active });
        toast(`${p.sku} ${p.is_active ? "hidden from" : "shown in"} the catalog`);
      }
      products.reload();
    }, close);
  };

  const data = products.data;
  const field = (k: keyof typeof EMPTY) => ({
    value: form[k],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }),
  });
  const p = dialog?.product;
  const n = Math.abs(Math.trunc(Number(delta))) || 0;
  const preview = p ? p.stock_qty + (direction === "in" ? n : -n) : 0;

  return (
    <>
      <PageHeader
        title="Products & stock"
        subtitle="Every stock change needs a reason and is recorded in the audit log."
        actions={<button className="btn primary" onClick={() => setShowForm(!showForm)}><Icon.plus size={16} /> Add product</button>}
      />

      {showForm && (
        <form className="panel drawer" onSubmit={submitCreate}>
          <h2>New product</h2>
          <ErrorBox error={create.error} />
          <div className="form-grid">
            <label>SKU<input required {...field("sku")} placeholder="e.g. COF-DEC-1KG" /></label>
            <label>Name<input required {...field("name")} /></label>
            <label>Category<input {...field("category")} list="cats" /></label>
            <label>Unit price (€)<input required type="number" step="0.01" min="0" {...field("unit_price")} /></label>
            <label>Opening stock<input type="number" min="0" {...field("stock_qty")} /></label>
            <label>Reorder level<input type="number" min="0" {...field("low_stock_threshold")} /></label>
            <datalist id="cats">
              {["Beverages", "Dairy & Alternatives", "Packaging", "Pantry", "Cleaning"].map((c) => <option key={c} value={c} />)}
            </datalist>
            <div className="form-actions">
              <button type="button" className="btn ghost" onClick={() => setShowForm(false)}>Discard</button>
              <button className="btn primary" disabled={create.busy}>{create.busy ? "Adding…" : "Add product"}</button>
            </div>
          </div>
        </form>
      )}

      <div className="toolbar">
        <SearchInput value={q} placeholder="Search by name or SKU" onChange={(v) => { setQ(v); setPage(1); }} />
        <div className="chips" role="group" aria-label="Stock level">
          {[["", "All"], ["IN_STOCK", "In stock"], ["LOW_STOCK", "Low stock"], ["OUT_OF_STOCK", "Out of stock"]].map(([v, l]) => (
            <button key={v} className="chip" aria-pressed={stock === v} onClick={() => { setStock(v); setPage(1); }}>{l}</button>
          ))}
        </div>
      </div>
      <ErrorBox error={products.error} />
      {products.loading && !data && <Skeleton />}
      {data?.items.length === 0 && <Empty icon={<Icon.stock />} title="No products match" />}
      {!!data?.items.length && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Product</th><th>Category</th><th className="num">Price</th><th className="num">On hand</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id} className={p.is_active ? undefined : "inactive"}>
                  <td>
                    <div className="cell-main">{p.name}</div>
                    <div className="sku">{p.sku}{!p.is_active && " · hidden from catalog"}</div>
                  </td>
                  <td className="muted">{p.category}</td>
                  <td className="num">{money(p.unit_price)}</td>
                  <td className="num"><strong>{p.stock_qty}</strong><div className="cell-sub">reorder at {p.low_stock_threshold}</div></td>
                  <td><Badge value={p.stock_status} /></td>
                  <td>
                    <div className="row-actions">
                      <button className="btn small" onClick={() => open("stock", p)}><Icon.adjust size={15} /> Adjust stock</button>
                      <button className="icon-btn" title="Change price" aria-label={`Change price of ${p.sku}`} onClick={() => open("price", p)}><Icon.edit size={16} /></button>
                      <button className="icon-btn" title={p.is_active ? "Hide from catalog" : "Show in catalog"} aria-label={p.is_active ? `Hide ${p.sku}` : `Show ${p.sku}`} onClick={() => open("toggle", p)}><Icon.power size={16} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={page} total={data.total} pageSize={data.page_size} onPage={setPage} />}

      {dialog && p && dialog.kind === "stock" && (
        <Modal title={`Adjust stock: ${p.name}`} submitLabel="Save adjustment" busy={act.busy} error={act.error} onClose={close} onSubmit={submitDialog}>
          <div className="chips" role="group" aria-label="Direction">
            <button type="button" className="chip" aria-pressed={direction === "in"} onClick={() => setDirection("in")}>Add stock</button>
            <button type="button" className="chip" aria-pressed={direction === "out"} onClick={() => setDirection("out")}>Remove stock</button>
          </div>
          <label>Quantity<input type="number" min="1" step="1" required autoFocus value={delta} onChange={(e) => setDelta(e.target.value)} /></label>
          <label>
            Reason
            <input required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder={direction === "in" ? "Supplier delivery" : "Damaged in storage"} />
          </label>
          <p>On hand: <strong>{p.stock_qty}</strong> → <strong style={{ color: preview < 0 ? "var(--danger)" : undefined }}>{preview}</strong></p>
        </Modal>
      )}
      {dialog && p && dialog.kind === "price" && (
        <Modal title={`Change price: ${p.name}`} submitLabel="Update price" busy={act.busy} error={act.error} onClose={close} onSubmit={submitDialog}>
          <p>Existing orders keep the price they were placed at.</p>
          <label>Unit price (€)<input type="number" min="0" step="0.01" required autoFocus value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        </Modal>
      )}
      {dialog && p && dialog.kind === "toggle" && (
        <Modal title={p.is_active ? `Hide ${p.name}?` : `Show ${p.name}?`} submitLabel={p.is_active ? "Hide product" : "Show product"}
          danger={p.is_active} busy={act.busy} error={act.error} onClose={close} onSubmit={submitDialog}>
          <p>{p.is_active ? "Customers won't see it in the catalog. Past orders aren't affected." : "Customers will be able to order it again."}</p>
        </Modal>
      )}
    </>
  );
}
