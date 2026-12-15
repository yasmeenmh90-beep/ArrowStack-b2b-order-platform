from typing import Literal

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import BusinessRuleError, ConflictError, NotFoundError
from app.db import get_db
from app.deps import get_current_user, staff_or_admin
from app.models import Product, Role, User
from app.schemas import Page, ProductCreate, ProductOut, ProductUpdate, StockAdjustment
from app.services import audit
from app.services.pricing import unit_price_for
from app.services.product_import import COLUMNS, ImportReport, run_import

router = APIRouter(prefix="/products", tags=["products"])


@router.get("", response_model=Page[ProductOut])
def list_products(
    q: str | None = Query(default=None, max_length=100),
    category: str | None = None,
    stock_status: Literal["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"] | None = None,
    include_inactive: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Product)
    # Customers never see inactive products.
    if not include_inactive or user.role == Role.CUSTOMER:
        stmt = stmt.where(Product.is_active.is_(True))
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Product.name).like(like), func.lower(Product.sku).like(like)))
    if category:
        stmt = stmt.where(Product.category == category)
    if stock_status == "OUT_OF_STOCK":
        stmt = stmt.where(Product.stock_qty <= 0)
    elif stock_status == "LOW_STOCK":
        stmt = stmt.where(Product.stock_qty > 0, Product.stock_qty <= Product.low_stock_threshold)
    elif stock_status == "IN_STOCK":
        stmt = stmt.where(Product.stock_qty > Product.low_stock_threshold)

    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(stmt.order_by(Product.name).offset((page - 1) * page_size).limit(page_size)).all()
    items = [ProductOut.model_validate(p) for p in rows]
    if user.role == Role.CUSTOMER:
        for out in items:
            out.your_price = unit_price_for(out.unit_price, user.company.discount_percent)
    return Page(items=items, total=total, page=page, page_size=page_size)


@router.get("/categories", response_model=list[str])
def list_categories(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    rows = db.scalars(
        select(Product.category).where(Product.category.is_not(None), Product.is_active.is_(True))
        .distinct().order_by(Product.category)
    ).all()
    return list(rows)


@router.post("/import", response_model=ImportReport)
async def import_products(
    file: UploadFile = File(...),
    dry_run: bool = Query(default=True, description="Validate only; nothing is written"),
    db: Session = Depends(get_db),
    user: User = Depends(staff_or_admin),
):
    raw = await file.read(1_000_001)
    if len(raw) > 1_000_000:
        raise BusinessRuleError("File is larger than 1 MB")
    return run_import(db, user, raw, dry_run)


@router.get("/import/template", response_class=Response)
def import_template(_: User = Depends(staff_or_admin)):
    sample = "COF-DEC-1KG,Decaf Coffee Beans 1kg,Beverages,19.90,0.055,50,10"
    return Response(",".join(COLUMNS) + "\n" + sample + "\n", media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="products-template.csv"'})


@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    p = db.get(Product, product_id)
    if p is None or (not p.is_active and user.role == Role.CUSTOMER):
        raise NotFoundError("Product not found")
    return p


@router.post("", response_model=ProductOut, status_code=201)
def create_product(body: ProductCreate, db: Session = Depends(get_db), user: User = Depends(staff_or_admin)):
    if db.scalar(select(Product).where(Product.sku == body.sku)):
        raise ConflictError(f"SKU {body.sku} already exists")
    p = Product(**body.model_dump())
    db.add(p)
    db.flush()
    audit.record(db, user, "product.created", "product", p.id, body.model_dump())
    db.commit()
    db.refresh(p)
    return p


@router.patch("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int, body: ProductUpdate, db: Session = Depends(get_db), user: User = Depends(staff_or_admin)
):
    p = db.get(Product, product_id)
    if p is None:
        raise NotFoundError("Product not found")
    changes = body.model_dump(exclude_unset=True)
    before = {k: getattr(p, k) for k in changes}
    for k, v in changes.items():
        setattr(p, k, v)
    audit.record(db, user, "product.updated", "product", p.id, {"before": before, "after": changes})
    db.commit()
    db.refresh(p)
    return p


@router.post("/{product_id}/stock-adjustments", response_model=ProductOut)
def adjust_stock(
    product_id: int, body: StockAdjustment, db: Session = Depends(get_db), user: User = Depends(staff_or_admin)
):
    p = db.scalar(select(Product).where(Product.id == product_id).with_for_update())
    if p is None:
        raise NotFoundError("Product not found")
    new_qty = p.stock_qty + body.delta
    if new_qty < 0:
        raise BusinessRuleError(
            "Adjustment would make stock negative",
            {"current": p.stock_qty, "delta": body.delta},
        )
    old_qty = p.stock_qty
    p.stock_qty = new_qty
    audit.record(db, user, "product.stock_adjusted", "product", p.id,
                 {"sku": p.sku, "from": old_qty, "to": new_qty, "delta": body.delta, "reason": body.reason})
    db.commit()
    return p
