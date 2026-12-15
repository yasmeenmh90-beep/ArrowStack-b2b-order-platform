"""Bulk product import from CSV.

All-or-nothing: every row is validated first. If any row has an error, nothing
is written and the caller gets a row-by-row error report. A dry run returns the
same report without writing.

- New SKUs are created (stock_qty sets the opening stock).
- Existing SKUs have name, category, price, VAT and reorder level updated.
  Their stock is NOT changed: stock changes must go through a stock adjustment
  with a reason, so the audit trail stays meaningful.
"""

import csv
import io
from dataclasses import dataclass, field

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Product, User
from app.schemas import ProductCreate
from app.services import audit

COLUMNS = ["sku", "name", "category", "unit_price", "vat_rate", "stock_qty", "low_stock_threshold"]
REQUIRED = {"sku", "name", "unit_price"}
MAX_ROWS = 5000
UPDATABLE = ["name", "category", "unit_price", "vat_rate", "low_stock_threshold"]


@dataclass
class ImportReport:
    dry_run: bool
    rows: int = 0
    created: list[str] = field(default_factory=list)
    updated: list[str] = field(default_factory=list)
    unchanged: list[str] = field(default_factory=list)
    stock_ignored: list[str] = field(default_factory=list)
    errors: list[dict] = field(default_factory=list)


def run_import(db: Session, user: User, raw: bytes, dry_run: bool) -> ImportReport:
    report = ImportReport(dry_run=dry_run)
    try:
        text = raw.decode("utf-8-sig")  # tolerate the BOM Excel adds
    except UnicodeDecodeError:
        report.errors.append({"row": 0, "field": "file", "message": "File must be UTF-8 encoded CSV"})
        return report

    reader = csv.DictReader(io.StringIO(text))
    headers = {h.strip().lower() for h in (reader.fieldnames or []) if h}
    missing = REQUIRED - headers
    unknown = headers - set(COLUMNS)
    if missing:
        report.errors.append({"row": 1, "field": "header", "message": f"Missing column(s): {', '.join(sorted(missing))}"})
    if unknown:
        report.errors.append({"row": 1, "field": "header", "message": f"Unknown column(s): {', '.join(sorted(unknown))}"})
    if report.errors:
        return report

    parsed: list[tuple[int, ProductCreate, bool]] = []
    seen: dict[str, int] = {}
    for i, row in enumerate(reader, start=2):  # row 1 is the header
        if i - 1 > MAX_ROWS:
            report.errors.append({"row": i, "field": "file", "message": f"Too many rows (max {MAX_ROWS})"})
            break
        clean = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        if not any(clean.values()):
            continue  # skip blank lines
        report.rows += 1
        data = {k: v for k, v in clean.items() if v != ""}
        try:
            item = ProductCreate(**data)
        except ValidationError as e:
            for err in e.errors():
                report.errors.append({"row": i, "sku": clean.get("sku"), "field": ".".join(map(str, err["loc"])),
                                      "message": err["msg"].replace("Value error, ", "")})
            continue
        if item.sku in seen:
            report.errors.append({"row": i, "sku": item.sku, "field": "sku",
                                  "message": f"Duplicate SKU (also on row {seen[item.sku]})"})
            continue
        seen[item.sku] = i
        parsed.append((i, item, "stock_qty" in data))

    if report.errors:
        return report

    existing = {p.sku: p for p in db.scalars(select(Product).where(Product.sku.in_(list(seen))))}
    for _, item, has_stock in parsed:
        p = existing.get(item.sku)
        if p is None:
            report.created.append(item.sku)
            if not dry_run:
                db.add(Product(**item.model_dump()))
            continue
        values = item.model_dump()
        changes = {k: values[k] for k in UPDATABLE if getattr(p, k) != values[k]}
        if has_stock and item.stock_qty != p.stock_qty:
            report.stock_ignored.append(item.sku)
        if changes:
            report.updated.append(item.sku)
            if not dry_run:
                for k, v in changes.items():
                    setattr(p, k, v)
        else:
            report.unchanged.append(item.sku)

    if not dry_run and (report.created or report.updated):
        audit.record(db, user, "product.imported", "product", None,
                     {"created": len(report.created), "updated": len(report.updated),
                      "skus": (report.created + report.updated)[:50]})
        db.commit()
    return report
