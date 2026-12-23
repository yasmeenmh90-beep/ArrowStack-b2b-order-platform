import re
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models import ApprovalStatus, InvoiceStatus, OrderStatus, Role

T = TypeVar("T")

Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
VatRate = Annotated[Decimal, Field(ge=0, le=1, max_digits=5, decimal_places=4)]
Discount = Annotated[Decimal, Field(ge=0, le=50, max_digits=5, decimal_places=2)]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


def not_null(value):
    """For PATCH bodies: a field may be left out, but not set to null when its column is required.
    (Pydantic doesn't validate defaults, so this only runs when the client sent the field.)"""
    if value is None:
        raise ValueError("must not be null")
    return value


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


# ---------- Auth ----------
class LoginRequest(BaseModel):
    # Plain string on purpose: login only looks the address up, it doesn't need
    # EmailStr's deliverability rules (which reject reserved TLDs like .test).
    email: str = Field(min_length=3, max_length=255, pattern=r"^[^@\s]+@[^@\s]+$")
    password: str = Field(min_length=1, max_length=128)


class RegisterRequest(BaseModel):
    """Self-service application for a trade (customer) account.
    The role is never accepted from the client: applicants are always CUSTOMER."""

    model_config = ConfigDict(extra="ignore")

    company_name: str = Field(min_length=2, max_length=200)
    tax_id: str | None = Field(default=None, max_length=50)
    billing_address: str | None = Field(default=None, max_length=1000)
    full_name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("company_name", "full_name")
    @classmethod
    def strip(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("must be at least 2 characters")
        return v

    @field_validator("password")
    @classmethod
    def strong_enough(cls, v: str) -> str:
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("must contain at least one letter and one number")
        return v


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=10, max_length=2000)


class ResendVerificationRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255, pattern=r"^[^@\s]+@[^@\s]+$")


class RegisterResponse(BaseModel):
    message: str
    company_id: int
    approval_status: ApprovalStatus


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 900  # seconds
    user: "UserOut"


# ---------- Companies ----------
class CompanyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    tax_id: str | None = Field(default=None, max_length=50)
    billing_address: str | None = Field(default=None, max_length=1000)
    discount_percent: Discount = Decimal("0")
    credit_limit: Money | None = None


class CompanyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    tax_id: str | None = Field(default=None, max_length=50)
    billing_address: str | None = Field(default=None, max_length=1000)
    is_active: bool | None = None
    discount_percent: Discount | None = None
    credit_limit: Money | None = None  # send null to remove the limit

    _required = field_validator("name", "is_active", "discount_percent")(not_null)


class CompanyOut(ORMModel):
    id: int
    name: str
    tax_id: str | None
    billing_address: str | None
    is_active: bool
    approval_status: ApprovalStatus
    reviewed_at: datetime | None
    rejection_reason: str | None
    created_at: datetime
    discount_percent: Decimal
    credit_limit: Decimal | None


class CompanyReject(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


# ---------- Users ----------
class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    role: Role
    company_id: int | None = None


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)

    _required = field_validator("full_name", "is_active", "password")(not_null)


class UserOut(ORMModel):
    id: int
    email: str
    full_name: str
    role: Role
    company_id: int | None
    is_active: bool
    email_verified: bool


# ---------- Products ----------
class ProductCreate(BaseModel):
    sku: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    category: str | None = Field(default=None, max_length=100)
    unit_price: Money
    vat_rate: VatRate = Decimal("0.20")
    stock_qty: int = Field(default=0, ge=0)
    low_stock_threshold: int = Field(default=10, ge=0)

    @field_validator("sku")
    @classmethod
    def upper_sku(cls, v: str) -> str:
        if not re.fullmatch(r"[A-Za-z0-9\-_]+", v):
            raise ValueError("use only letters, numbers, hyphens and underscores (no spaces)")
        return v.upper()


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    category: str | None = Field(default=None, max_length=100)
    unit_price: Money | None = None
    vat_rate: VatRate | None = None
    low_stock_threshold: int | None = Field(default=None, ge=0)
    is_active: bool | None = None

    _required = field_validator("name", "unit_price", "vat_rate", "low_stock_threshold", "is_active")(not_null)


class StockAdjustment(BaseModel):
    delta: int = Field(description="Positive to add stock, negative to remove")
    reason: str = Field(min_length=3, max_length=255)

    @field_validator("delta")
    @classmethod
    def non_zero(cls, v: int) -> int:
        if v == 0:
            raise ValueError("delta must not be zero")
        return v


class ProductOut(ORMModel):
    id: int
    sku: str
    name: str
    description: str | None
    category: str | None
    unit_price: Decimal
    vat_rate: Decimal
    stock_qty: int
    low_stock_threshold: int
    stock_status: str
    is_active: bool
    your_price: Decimal | None = None  # customers only: list price after their discount


# ---------- Cart ----------
class CartItemIn(BaseModel):
    product_id: int
    quantity: int = Field(gt=0, le=10_000)


class CartItemUpdate(BaseModel):
    quantity: int = Field(gt=0, le=10_000)


class CartItemOut(ORMModel):
    id: int
    product_id: int
    quantity: int
    product: ProductOut
    list_price: Decimal
    discount_percent: Decimal
    unit_price: Decimal
    vat_rate: Decimal
    line_total: Decimal
    tax_amount: Decimal


class CreditOut(BaseModel):
    limit: Decimal | None
    used: Decimal
    available: Decimal | None


class CartOut(BaseModel):
    items: list[CartItemOut]
    subtotal: Decimal
    tax_amount: Decimal
    total: Decimal
    discount_percent: Decimal = Decimal("0")
    credit: CreditOut | None = None
    warnings: list[str] = []


# ---------- Orders ----------
class CheckoutRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=1000)


class OrderStatusChange(BaseModel):
    status: OrderStatus
    reason: str | None = Field(default=None, max_length=500)


class OrderItemOut(ORMModel):
    id: int
    product_id: int
    sku: str
    product_name: str
    list_price: Decimal
    discount_percent: Decimal
    unit_price: Decimal
    quantity: int
    line_total: Decimal
    vat_rate: Decimal
    tax_amount: Decimal


class OrderSummaryOut(ORMModel):
    id: int
    order_number: str
    company_id: int
    company_name: str
    status: OrderStatus
    total: Decimal
    created_at: datetime


class OrderOut(ORMModel):
    id: int
    order_number: str
    company_id: int
    company_name: str
    placed_by_id: int
    placed_by_email: str
    status: OrderStatus
    subtotal: Decimal
    tax_amount: Decimal
    total: Decimal
    notes: str | None
    cancel_reason: str | None
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemOut]
    invoice_id: int | None
    allowed_transitions: list[OrderStatus] = []


# ---------- Invoices ----------
class InvoiceOut(ORMModel):
    id: int
    invoice_number: str
    order_id: int
    order_number: str
    company_id: int
    company_name: str
    amount: Decimal
    status: InvoiceStatus
    issued_on: date
    due_on: date
    paid_at: datetime | None
    is_overdue: bool


class InvoiceSummary(BaseModel):
    total: int
    unpaid: int
    paid: int
    void: int
    refund_due: int
    refunded: int
    overdue: int
    outstanding_amount: Decimal


# ---------- Audit ----------
class AuditLogOut(ORMModel):
    id: int
    actor_id: int | None
    actor_email: str | None
    action: str
    entity_type: str
    entity_id: str | None
    details: dict | None
    created_at: datetime


class DailyOrders(BaseModel):
    day: date
    orders: int
    revenue: Decimal  # order totals incl. VAT, excluding cancelled orders


class OrderEvent(BaseModel):
    at: datetime
    action: str
    actor: str
    details: dict | None


class DashboardStats(BaseModel):
    orders_by_status: dict[str, int]
    low_stock_products: int
    out_of_stock_products: int
    unpaid_invoice_total: Decimal
    overdue_invoices: int
    pending_applications: int
    daily: list[DailyOrders] = []


TokenResponse.model_rebuild()
