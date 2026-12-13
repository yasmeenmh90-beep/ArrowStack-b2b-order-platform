from decimal import ROUND_HALF_UP, Decimal

from app.core.config import get_settings

CENT = Decimal("0.01")


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def line_total(unit_price: Decimal, quantity: int) -> Decimal:
    return money(unit_price * quantity)


def totals(subtotal: Decimal) -> tuple[Decimal, Decimal, Decimal]:
    """Return (subtotal, tax, total), each rounded to cents."""
    subtotal = money(subtotal)
    tax = money(subtotal * get_settings().tax_rate)
    return subtotal, tax, money(subtotal + tax)
