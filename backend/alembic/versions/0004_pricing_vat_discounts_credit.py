"""pricing vat discounts credit

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-15 13:39:09.011737
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0004'
down_revision: str | None = '0003'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("products", sa.Column("vat_rate", sa.Numeric(5, 4), server_default="0.20", nullable=False))
    op.create_check_constraint("ck_product_vat_range", "products", "vat_rate >= 0 AND vat_rate <= 1")

    op.add_column("companies", sa.Column("discount_percent", sa.Numeric(5, 2), server_default="0", nullable=False))
    op.add_column("companies", sa.Column("credit_limit", sa.Numeric(12, 2), nullable=True))
    op.create_check_constraint("ck_company_discount_range", "companies",
                               "discount_percent >= 0 AND discount_percent <= 50")
    op.create_check_constraint("ck_company_credit_non_negative", "companies",
                               "credit_limit IS NULL OR credit_limit >= 0")

    # Existing order lines: add nullable, backfill from the old flat-VAT model, then require.
    for name, type_ in [("list_price", sa.Numeric(12, 2)), ("discount_percent", sa.Numeric(5, 2)),
                        ("vat_rate", sa.Numeric(5, 4)), ("tax_amount", sa.Numeric(12, 2))]:
        op.add_column("order_items", sa.Column(name, type_, nullable=True))
    op.execute("""
        UPDATE order_items SET
            list_price = unit_price,
            discount_percent = 0,
            vat_rate = 0.20,
            tax_amount = ROUND(line_total * 0.20, 2)
    """)
    for name in ["list_price", "discount_percent", "vat_rate", "tax_amount"]:
        op.alter_column("order_items", name, nullable=False)


def downgrade() -> None:
    for name in ["tax_amount", "vat_rate", "discount_percent", "list_price"]:
        op.drop_column("order_items", name)
    op.drop_constraint("ck_company_credit_non_negative", "companies", type_="check")
    op.drop_constraint("ck_company_discount_range", "companies", type_="check")
    op.drop_column("companies", "credit_limit")
    op.drop_column("companies", "discount_percent")
    op.drop_constraint("ck_product_vat_range", "products", type_="check")
    op.drop_column("products", "vat_rate")
