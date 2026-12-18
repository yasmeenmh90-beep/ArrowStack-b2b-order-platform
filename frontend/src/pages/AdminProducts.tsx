import { useState, type ChangeEvent, type FormEvent } from "react";
import { api, money, pct } from "../api";
import { CategoryThumb, Icon } from "../components/icons";
import { Badge, Empty, ErrorBox, Modal, PageHeader, Pager, SearchInput, Segmented, Skeleton, useAction, useLoad, useToast } from "../components/ui";
import { VAT_RATES } from "../constants";
import type { Page, Product } from "../types";
import { useFilters } from "../useFilters";
import ImportProducts from "./ImportProducts";

/** VAT choices; a rate outside the list (possible via CSV import) is added so it shows correctly. */
function VatOptions({ current }: { current: string }) {
  return (
    <>
      {!VAT_RATES.some(([v]) => v === current) && <option value={current}>{pct(current)} current rate</option>}
      {VAT_RATES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </>
  );
}

const EMPTY = { sku: "", name: "", category: "", unit_price: "", vat_rate: "0.2", stock_qty: "0", low_stock_threshold: "10" };
type Dialog = { kind: "stock" | "price" | "toggle"; product: Product } | null;

export default function AdminProducts() {
  const toast = useToast();
  const { get, set, page, setPage } = useFilters();
  const q = get("q");
  const stock = get("stock_status", ["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]);
  const params = new URLSearchParams({ page: String(page), page_size: "25", include_inactive: "true" });
  if (q) params.set("q", q);
  if (stock) params.set("stock_status", stock);
  const products = useLoad(() => api.get<Page<Product>>(`/products?${params}`), [q, stock, page]);

  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [importing, setImporting] = useState(false);
  const create = useAction();

  const [dialog, setDialog] = useState<Dialog>(null);
  const [delta, setDelta] = useState("");
  const [direction, setDirection] = useState("in");
  const [reason, setReason] = useState("");
  const [price, setPrice] = useState("");
  const [vat, setVat] = useState("0.2");
  const act = useAction();

  const open = (kind: NonNullable<Dialog>["kind"], product: Product) => {
    setDialog({ kind, product });
    setDelta(""); setReason(""); setDirection("in"); setPrice(product.unit_price); setVat(String(Number(product.vat_rate)));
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
      toast(`${p.sku} added to inventory`);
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
        await api.patch(`/products/${p.id}`, { unit_price: price, vat_rate: vat });
        toast(`${p.sku} updated: ${money(price)}, VAT ${pct(vat)}`);
      } else {
        await api.patch(`/products/${p.id}`, { is_active: !p.is_active });
        toast(`${p.sku} ${p.is_active ? "archived" : "restored"}`);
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
        title="Inventory"
        subtitle="Products, prices and stock levels. Every stock change requires a reason and is recorded in the audit log."
        actions={<>
          <button className="btn" onClick={() => setImporting(true)}>Import CSV</button>
          <button className="btn primary" onClick={() => { setShowForm(!showForm); create.reset(); }}><Icon.plus size={16} /> New product</button>
        </>}
      />

      {showForm && (
        <form className="card drawer" onSubmit={submitCreate}>
          <h2>New product</h2>
          <p className="page-sub">The SKU must be unique and can't be changed later.</p>
          <ErrorBox error={create.error} />
          <div className="form-grid">
            <label>SKU<input required {...field("sku")} placeholder="COF-DEC-1KG" /></label>
            <label>Product name<input required {...field("name")} /></label>
            <label>Category<input {...field("category")} list="cats" /></label>
            <label>Unit price (EUR)<input required type="number" step="0.01" min="0" {...field("unit_price")} /></label>
            <label>VAT rate
              <select value={form.vat_rate} onChange={(e) => setForm({ ...form, vat_rate: e.target.value })}>
                <VatOptions current={form.vat_rate} />
              </select>
            </label>
            <label>Opening stock<input type="number" min="0" {...field("stock_qty")} /></label>
            <label>Reorder level<input type="number" min="0" {...field("low_stock_threshold")} /></label>
            <datalist id="cats">
              {["Beverages", "Dairy & Alternatives", "Packaging", "Pantry", "Cleaning"].map((c) => <option key={c} value={c} />)}
            </datalist>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setShowForm(false)}>Cancel</button>
              <button className="btn primary" disabled={create.busy}>{create.busy ? "Saving…" : "Create product"}</button>
            </div>
          </div>
        </form>
      )}

      <div className="toolbar">
        <Segmented label="Stock level" value={stock} onChange={(v) => set({ stock_status: v })}
          options={[["", "All"], ["IN_STOCK", "In stock"], ["LOW_STOCK", "Low stock"], ["OUT_OF_STOCK", "Out of stock"]]} />
        <span className="spacer" />
        <SearchInput value={q} placeholder="Search by product or SKU" onChange={(v) => set({ q: v }, { replace: true })} />
      </div>
      <ErrorBox error={products.error} onRetry={products.reload} />
      {products.loading && !data && <Skeleton />}
      {data && (
        <div className="table-card">
          {data.items.length === 0 ? <Empty standalone={false} icon={<Icon.stock />} title="No products match"
            action={(stock || q) && <button type="button" className="btn" onClick={() => set({ stock_status: "", q: "" })}>Clear filters</button>}>
            {stock || q ? "Try a different search or stock level." : null}
          </Empty> : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr><th>Product</th><th className="hide-sm">Category</th><th className="num">Unit price</th><th className="num hide-sm">VAT</th><th className="num">On hand</th><th className="num hide-sm">Reorder at</th><th>Status</th><th /></tr>
                </thead>
                <tbody>
                  {data.items.map((p) => (
                    <tr key={p.id} className={p.is_active ? undefined : "inactive"}>
                      <td>
                        <div className="product-cell"><CategoryThumb category={p.category} /><div>
                          <div className="cell-main">{p.name}</div>
                          <div className="sku">{p.sku}</div>
                        </div></div>
                      </td>
                      <td className="muted hide-sm">{p.category}</td>
                      <td className="num">{money(p.unit_price)}</td>
                      <td className="num muted hide-sm">{pct(p.vat_rate)}</td>
                      <td className="num cell-main">{p.stock_qty}</td>
                      <td className="num muted hide-sm">{p.low_stock_threshold}</td>
                      <td>{p.is_active ? <Badge value={p.stock_status} /> : <Badge value="ARCHIVED" text="Archived" tone="grey" />}</td>
                      <td>
                        <div className="row-actions">
                          <button className="btn small" onClick={() => open("stock", p)}>Adjust stock</button>
                          <button className="icon-btn" title="Edit price & VAT" aria-label={`Edit price and VAT of ${p.sku}`} onClick={() => open("price", p)}><Icon.edit size={16} /></button>
                          <button className="icon-btn" title={p.is_active ? "Archive" : "Restore"} aria-label={p.is_active ? `Archive ${p.sku}` : `Restore ${p.sku}`} onClick={() => open("toggle", p)}><Icon.power size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={page} total={data.total} pageSize={data.page_size} onPage={setPage} noun="products" />
        </div>
      )}

      {importing && (
        <ImportProducts onClose={() => setImporting(false)}
          onDone={(r) => { toast(`Imported: ${r.created.length} new, ${r.updated.length} updated`); products.reload(); }} />
      )}
      {dialog && p && dialog.kind === "stock" && (
        <Modal title="Adjust stock" submitLabel="Save adjustment" busy={act.busy} error={act.error} onClose={close} onSubmit={submitDialog}>
          <p><b>{p.name}</b> <span className="sku">{p.sku}</span></p>
          <Segmented label="Direction" value={direction} onChange={setDirection} options={[["in", "Add stock"], ["out", "Remove stock"]]} />
          <div className="two">
            <label>Quantity<input type="number" min="1" step="1" required data-autofocus value={delta} onChange={(e) => setDelta(e.target.value)} /></label>
            <label>New on-hand<input readOnly value={preview} aria-invalid={preview < 0} tabIndex={-1} /></label>
          </div>
          <label>
            Reason
            <input required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder={direction === "in" ? "Supplier delivery" : "Damaged in storage"} />
          </label>
        </Modal>
      )}
      {dialog && p && dialog.kind === "price" && (
        <Modal title="Edit price & VAT" submitLabel="Save" busy={act.busy} error={act.error} onClose={close} onSubmit={submitDialog}>
          <p><b>{p.name}</b> <span className="sku">{p.sku}</span>. Existing orders keep the price and VAT they were placed at.</p>
          <div className="two">
            <label>List price (EUR)<input type="number" min="0" step="0.01" required data-autofocus value={price} onChange={(e) => setPrice(e.target.value)} /></label>
            <label>VAT rate
              <select value={vat} onChange={(e) => setVat(e.target.value)}>
                <VatOptions current={String(Number(dialog.product.vat_rate))} />
              </select>
            </label>
          </div>
        </Modal>
      )}
      {dialog && p && dialog.kind === "toggle" && (
        <Modal title={p.is_active ? `Archive ${p.name}?` : `Restore ${p.name}?`} submitLabel={p.is_active ? "Archive" : "Restore"}
          danger={p.is_active} busy={act.busy} error={act.error} onClose={close} onSubmit={submitDialog}>
          <p>{p.is_active ? "Customers will no longer see this product. Existing orders are not affected." : "The product will be available to order again."}</p>
        </Modal>
      )}
    </>
  );
}
