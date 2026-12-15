"""All money maths in one place.

- Each product has its own VAT rate (e.g. 20% standard, 5.5% food in France).
- Each customer company can have a negotiated discount (% off list price).
- Tax is calculated per line and summed, which is how invoices show it.
- Everything uses Decimal and rounds half-up to cents.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

CENT = Decimal("0.01")


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class LinePrice:
    list_price: Decimal
    discount_percent: Decimal
    unit_price: Decimal  # net, after discount
    quantity: int
    vat_rate: Decimal
    line_total: Decimal  # net
    tax_amount: Decimal


def unit_price_for(list_price: Decimal, discount_percent: Decimal | None) -> Decimal:
    d = discount_percent or Decimal("0")
    return money(list_price * (Decimal("100") - d) / Decimal("100"))


def price_line(product, quantity: int, discount_percent: Decimal | None) -> LinePrice:
    d = discount_percent or Decimal("0")
    unit = unit_price_for(product.unit_price, d)
    net = money(unit * quantity)
    return LinePrice(
        list_price=product.unit_price,
        discount_percent=d,
        unit_price=unit,
        quantity=quantity,
        vat_rate=product.vat_rate,
        line_total=net,
        tax_amount=money(net * product.vat_rate),
    )


def totals(lines: list[LinePrice]) -> tuple[Decimal, Decimal, Decimal]:
    """Return (subtotal, tax, total) for priced lines."""
    subtotal = money(sum((l.line_total for l in lines), Decimal("0")))
    tax = money(sum((l.tax_amount for l in lines), Decimal("0")))
    return subtotal, tax, money(subtotal + tax)


@dataclass(frozen=True)
class Credit:
    limit: Decimal | None
    used: Decimal  # unpaid invoices + orders placed but not yet invoiced
    available: Decimal | None


def credit_position(db: Session, company) -> Credit:
    """How much of the company's credit limit is already committed."""
    from app.models import Invoice, InvoiceStatus, Order, OrderStatus

    unpaid = db.scalar(
        select(func.coalesce(func.sum(Invoice.amount), 0)).where(
            Invoice.company_id == company.id, Invoice.status == InvoiceStatus.UNPAID
        )
    )
    pending = db.scalar(
        select(func.coalesce(func.sum(Order.total), 0)).where(
            Order.company_id == company.id, Order.status == OrderStatus.PENDING
        )
    )
    used = money(Decimal(unpaid) + Decimal(pending))
    if company.credit_limit is None:
        return Credit(limit=None, used=used, available=None)
    return Credit(limit=company.credit_limit, used=used, available=money(company.credit_limit - used))
