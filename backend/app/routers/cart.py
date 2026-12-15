from decimal import Decimal

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import BusinessRuleError, NotFoundError
from app.db import get_db
from app.deps import customer_only
from app.models import CartItem, Product, User
from app.schemas import CartItemIn, CartItemOut, CartItemUpdate, CartOut, CreditOut, ProductOut
from app.services.pricing import credit_position, price_line, totals, unit_price_for

router = APIRouter(prefix="/cart", tags=["cart"])


def _build_cart(db: Session, user: User) -> CartOut:
    rows = db.scalars(select(CartItem).where(CartItem.user_id == user.id).order_by(CartItem.id)).all()
    company = user.company
    discount = company.discount_percent
    items, warnings, priced = [], [], []
    for row in rows:
        p = row.product
        line = price_line(p, row.quantity, discount)
        priced.append(line)
        if not p.is_active:
            warnings.append(f"{p.sku} is no longer available")
        elif row.quantity > p.stock_qty:
            warnings.append(f"{p.sku}: only {p.stock_qty} in stock, {row.quantity} in cart")
        out = ProductOut.model_validate(p)
        out.your_price = unit_price_for(p.unit_price, discount)
        items.append(
            CartItemOut(
                id=row.id, product_id=p.id, quantity=row.quantity, product=out,
                list_price=line.list_price, discount_percent=line.discount_percent,
                unit_price=line.unit_price, vat_rate=line.vat_rate,
                line_total=line.line_total, tax_amount=line.tax_amount,
            )
        )
    sub, tax, total = totals(priced)
    credit = credit_position(db, company)
    if credit.available is not None and priced and total > credit.available:
        warnings.append(
            f"This order ({total}) is over your available credit ({max(credit.available, Decimal('0'))}). "
            "Pay outstanding invoices or contact us to raise your limit"
        )
    return CartOut(
        items=items, subtotal=sub, tax_amount=tax, total=total, discount_percent=discount,
        credit=CreditOut(limit=credit.limit, used=credit.used, available=credit.available),
        warnings=warnings,
    )


def _check_qty(quantity: int) -> None:
    limit = get_settings().max_line_quantity
    if quantity > limit:
        raise BusinessRuleError(f"Maximum quantity per line is {limit}")


@router.get("", response_model=CartOut)
def get_cart(db: Session = Depends(get_db), user: User = Depends(customer_only)):
    return _build_cart(db, user)


@router.post("/items", response_model=CartOut, status_code=201)
def add_item(body: CartItemIn, db: Session = Depends(get_db), user: User = Depends(customer_only)):
    product = db.get(Product, body.product_id)
    if product is None or not product.is_active:
        raise NotFoundError("Product not found")

    existing = db.scalar(
        select(CartItem).where(CartItem.user_id == user.id, CartItem.product_id == product.id)
    )
    new_qty = body.quantity + (existing.quantity if existing else 0)
    _check_qty(new_qty)
    if new_qty > product.stock_qty:
        raise BusinessRuleError(
            "Not enough stock", {"sku": product.sku, "available": product.stock_qty, "requested": new_qty}
        )
    if existing:
        existing.quantity = new_qty
    else:
        db.add(CartItem(user_id=user.id, product_id=product.id, quantity=body.quantity))
    db.commit()
    return _build_cart(db, user)


@router.patch("/items/{item_id}", response_model=CartOut)
def update_item(
    item_id: int, body: CartItemUpdate, db: Session = Depends(get_db), user: User = Depends(customer_only)
):
    item = db.get(CartItem, item_id)
    if item is None or item.user_id != user.id:
        raise NotFoundError("Cart item not found")
    _check_qty(body.quantity)
    if body.quantity > item.product.stock_qty:
        raise BusinessRuleError(
            "Not enough stock", {"sku": item.product.sku, "available": item.product.stock_qty}
        )
    item.quantity = body.quantity
    db.commit()
    return _build_cart(db, user)


@router.delete("/items/{item_id}", status_code=204)
def remove_item(item_id: int, db: Session = Depends(get_db), user: User = Depends(customer_only)):
    item = db.get(CartItem, item_id)
    if item is None or item.user_id != user.id:
        raise NotFoundError("Cart item not found")
    db.delete(item)
    db.commit()
    return Response(status_code=204)
