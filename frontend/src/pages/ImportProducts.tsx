import { useState } from "react";
import { download, uploadFile } from "../api";
import { Modal, useAction } from "../components/ui";

type Report = {
  dry_run: boolean;
  rows: number;
  created: string[];
  updated: string[];
  unchanged: string[];
  stock_ignored: string[];
  errors: { row: number; sku?: string | null; field: string; message: string }[];
};

/** Two-step CSV import: check the file (dry run), then import. */
export default function ImportProducts({ onClose, onDone }: { onClose: () => void; onDone: (r: Report) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const action = useAction();

  const check = async () => {
    if (file) await action.run(async () => setReport(await uploadFile<Report>("/products/import?dry_run=true", file)));
  };
  const commit = async () => {
    if (!file) return;
    await action.run(async () => {
    const r = await uploadFile<Report>("/products/import?dry_run=false", file);
      onDone(r);
    }, onClose);
  };

  const ok = report && report.errors.length === 0;
  const changes = report ? report.created.length + report.updated.length : 0;

  return (
    <Modal
      title="Import products from CSV"
      submitLabel={!report ? "Check file" : ok ? `Import ${changes} product${changes === 1 ? "" : "s"}` : "Check again"}
      busy={action.busy}
      error={action.error}
      onClose={onClose}
      onSubmit={() => (ok && changes > 0 ? commit() : check())}
    >
      <p>
        New SKUs are created. Existing SKUs get their name, category, price, VAT and reorder level updated.
        Stock of existing products is never changed by an import — use Adjust stock for that.{" "}
        <a href="#" onClick={(e) => { e.preventDefault(); action.run(() => download("/products/import/template", "products-template.csv")); }}>Download template</a>
      </p>
      <label>
        CSV file
        <input type="file" accept=".csv,text/csv" required onChange={(e) => { setFile(e.target.files?.[0] ?? null); setReport(null); }} />
      </label>
      {report && ok && (
        <div className="alert ok"><span className="grow">
          <b>File looks good.</b> {report.rows} rows: {report.created.length} new, {report.updated.length} updated, {report.unchanged.length} unchanged.
          {report.stock_ignored.length > 0 && <> Stock values for {report.stock_ignored.join(", ")} will be ignored.</>}
          {changes === 0 && <> Nothing to import.</>}
        </span></div>
      )}
      {report && !ok && (
        <>
          <div className="alert error" role="alert"><span className="grow">{report.errors.length} problem{report.errors.length > 1 ? "s" : ""} found. Nothing has been imported. Fix the file and check again.</span></div>
          <div className="table-card" style={{ maxHeight: 220, overflowY: "auto", marginBottom: 0 }}>
            <table className="table">
              <thead><tr><th>Row</th><th>SKU</th><th>Column</th><th>Problem</th></tr></thead>
              <tbody>
                {report.errors.map((e, i) => (
                  <tr key={i}><td>{e.row}</td><td className="sku">{e.sku ?? ""}</td><td>{e.field}</td><td>{e.message}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}
