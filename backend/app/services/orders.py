"""Order lifecycle: checkout, status transitions, stock reservation and invoicing."""

import uuid
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import BusinessRuleError, ForbiddenError
from app.models import (
    CartItem,
    Company,
    Invoice,
    InvoiceStatus,
    Order,
    OrderItem,
    OrderStatus,
    Product,
    Role,
    User,
)
from app.services import audit
from app.services.pricing import credit_position, price_line, totals

# Which status can follow which, and who may make the move.
TRANSITIONS: dict[OrderStatus, dict[OrderStatus, set[Role]]] = {
    OrderStatus.PENDING: {
        OrderStatus.APPROVED: {Role.ADMIN, Role.STAFF},
        OrderStatus.CANCELLED: {Role.ADMIN, Role.STAFF, Role.CUSTOMER},
    },
    OrderStatus.APPROVED: {
        OrderStatus.SHIPPED: {Role.ADMIN, Role.STAFF},
        OrderStatus.CANCELLED: {Role.ADMIN, Role.STAFF},
    },
    OrderStatus.SHIPPED: {OrderStatus.DELIVERED: {Role.ADMIN, Role.STAFF}},
    OrderStatus.DELIVERED: {},
    OrderStatus.CANCELLED: {},
}


def allowed_transitions(order: Order, user: User) -> list[OrderStatus]:
    if user.role == Role.CUSTOMER and order.company_id != user.company_id:
        return []
    return [s for s, roles in TRANSITIONS[order.status].items() if user.role in roles]


def _lock_products(db: Session, product_ids: list[int]) -> dict[int, Product]:
    # Lock rows in a stable order to avoid deadlocks between concurrent checkouts.
    rows = db.scalars(
        select(Product).where(Product.id.in_(product_ids)).order_by(Product.id).with_for_update()
    ).all()
    return {p.id: p for p in rows}


def checkout(db: Session, user: User, notes: str | None) -> Order:
    """Turn the user's cart into a PENDING order and reserve stock atomically."""
    # Lock the company row first: serialises checkouts per company so two
    # simultaneous orders can't both pass the credit check.
    company = db.scalar(select(Company).where(Company.id == user.company_id).with_for_update())

    cart = db.scalars(
        select(CartItem).where(CartItem.user_id == user.id).order_by(CartItem.id)
    ).all()
    if not cart:
        raise BusinessRuleError("Cart is empty")

    products = _lock_products(db, [c.product_id for c in cart])

    problems = []
    for item in cart:
        p = products.get(item.product_id)
        if p is None or not p.is_active:
            problems.append({"product_id": item.product_id, "issue": "product unavailable"})
        elif p.stock_qty < item.quantity:
            problems.append(
                {
                    "product_id": p.id,
                    "sku": p.sku,
                    "issue": "insufficient stock",
                    "requested": item.quantity,
                    "available": p.stock_qty,
                }
            )
    if problems:
        raise BusinessRuleError("Some cart items cannot be fulfilled", problems)

    priced = [price_line(products[i.product_id], i.quantity, company.discount_percent) for i in cart]
    subtotal, tax, total = totals(priced)

    credit = credit_position(db, company)
    if credit.available is not None and total > credit.available:
        raise BusinessRuleError(
            "This order would exceed your company's credit limit",
            {"credit_limit": credit.limit, "used": credit.used,
             "available": max(credit.available, 0), "order_total": total},
        )

    order = Order(
        order_number=f"TMP-{uuid.uuid4().hex[:12]}",
        company_id=user.company_id,
        placed_by_id=user.id,
        status=OrderStatus.PENDING,
        notes=notes,
        subtotal=subtotal,
        tax_amount=tax,
        total=total,
    )
    for item, line in zip(cart, priced):
        p = products[item.product_id]
        order.items.append(
            OrderItem(
                product_id=p.id,
                sku=p.sku,
                product_name=p.name,
                list_price=line.list_price,
                discount_percent=line.discount_percent,
                unit_price=line.unit_price,
                quantity=line.quantity,
                line_total=line.line_total,
                vat_rate=line.vat_rate,
                tax_amount=line.tax_amount,
            )
        )
        p.stock_qty -= item.quantity

    db.add(order)
    db.flush()
    order.order_number = f"ORD-{order.id:06d}"

    for item in cart:
        db.delete(item)

    audit.record(
        db, user, "order.placed", "order", order.id,
        {
            "order_number": order.order_number,
            "total": order.total,
            "lines": [{"sku": i.sku, "qty": i.quantity} for i in order.items],
        },
    )
    db.commit()
    db.refresh(order)
    return order


def _restock(db: Session, order: Order) -> None:
    products = _lock_products(db, [i.product_id for i in order.items])
    for item in order.items:
        products[item.product_id].stock_qty += item.quantity


def _issue_invoice(db: Session, order: Order) -> Invoice:
    today = date.today()
    invoice = Invoice(
        invoice_number=f"TMP-{uuid.uuid4().hex[:12]}",
        order_id=order.id,
        company_id=order.company_id,
        amount=order.total,
        status=InvoiceStatus.UNPAID,
        issued_on=today,
        due_on=today + timedelta(days=get_settings().invoice_due_days),
    )
    db.add(invoice)
    db.flush()
    invoice.invoice_number = f"INV-{invoice.id:06d}"
    return invoice


def change_status(
    db: Session, order: Order, user: User, new_status: OrderStatus, reason: str | None
) -> Order:
    if user.role == Role.CUSTOMER and order.company_id != user.company_id:
        raise ForbiddenError("This order belongs to another company")

    # Lock and re-read the order so two simultaneous changes can't both pass the checks below.
    db.refresh(order, with_for_update=True)
    old_status = order.status
    options = TRANSITIONS[old_status]
    if new_status not in options:
        raise BusinessRuleError(
            f"Cannot move order from {old_status.value} to {new_status.value}",
            {"allowed": [s.value for s in options]},
        )
    if user.role not in options[new_status]:
        raise ForbiddenError(f"Your role cannot move an order to {new_status.value}")
    if new_status == OrderStatus.CANCELLED and not (reason and reason.strip()):
        raise BusinessRuleError("A reason is required to cancel an order")

    details: dict = {"from": old_status.value, "to": new_status.value}

    if new_status == OrderStatus.APPROVED:
        invoice = _issue_invoice(db, order)
        details["invoice_number"] = invoice.invoice_number
        audit.record(
            db, user, "invoice.issued", "invoice", invoice.id,
            {"invoice_number": invoice.invoice_number, "amount": invoice.amount,
             "order_number": order.order_number},
        )
    elif new_status == OrderStatus.CANCELLED:
        _restock(db, order)
        order.cancel_reason = reason.strip()
        details["reason"] = order.cancel_reason
        details["restocked"] = [{"sku": i.sku, "qty": i.quantity} for i in order.items]
        invoice = order.invoice
        if invoice is not None:
            # Lock it so a payment recorded at the same moment can't be lost.
            db.refresh(invoice, with_for_update=True)
            if invoice.status == InvoiceStatus.UNPAID:
                invoice.status = InvoiceStatus.VOID
                details["invoice_voided"] = invoice.invoice_number
            elif invoice.status == InvoiceStatus.PAID:
                invoice.status = InvoiceStatus.REFUND_DUE
                details["refund_due"] = invoice.invoice_number
                audit.record(db, user, "invoice.refund_due", "invoice", invoice.id,
                             {"invoice_number": invoice.invoice_number, "amount": invoice.amount,
                              "order_number": order.order_number})

    order.status = new_status
    audit.record(db, user, "order.status_changed", "order", order.id,
                 {"order_number": order.order_number, **details})
    db.commit()
    db.refresh(order)
    return order


def mark_invoice_paid(db: Session, invoice: Invoice, user: User) -> Invoice:
    db.refresh(invoice, with_for_update=True)
    if invoice.status != InvoiceStatus.UNPAID:
        raise BusinessRuleError(f"Only UNPAID invoices can be paid (current: {invoice.status.value})")
    invoice.status = InvoiceStatus.PAID
    invoice.paid_at = datetime.now(timezone.utc)
    audit.record(db, user, "invoice.paid", "invoice", invoice.id,
                 {"invoice_number": invoice.invoice_number, "amount": invoice.amount})
    db.commit()
    db.refresh(invoice)
    return invoice


def mark_invoice_refunded(db: Session, invoice: Invoice, user: User) -> Invoice:
    """Record that the customer got their money back for an order cancelled after payment."""
    db.refresh(invoice, with_for_update=True)
    if invoice.status != InvoiceStatus.REFUND_DUE:
        raise BusinessRuleError(
            f"Only invoices with a refund due can be refunded (current: {invoice.status.value})"
        )
    invoice.status = InvoiceStatus.REFUNDED
    audit.record(db, user, "invoice.refunded", "invoice", invoice.id,
                 {"invoice_number": invoice.invoice_number, "amount": invoice.amount})
    db.commit()
    db.refresh(invoice)
    return invoice
