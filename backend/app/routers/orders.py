from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import NotFoundError
from app.db import get_db
from app.deps import admin_only, customer_only, get_current_user, staff_or_admin
from app.models import (
    ApprovalStatus,
    AuditLog,
    Company,
    Invoice,
    InvoiceStatus,
    Order,
    OrderStatus,
    Product,
    Role,
    User,
)
from app.schemas import (
    CheckoutRequest,
    DailyOrders,
    DashboardStats,
    InvoiceOut,
    InvoiceSummary,
    OrderEvent,
    OrderItemOut,
    OrderOut,
    OrderStatusChange,
    OrderSummaryOut,
    Page,
)
from app.services import invoice_pdf
from app.services import orders as order_service

router = APIRouter(tags=["orders"])


def to_order_out(order: Order, user: User) -> OrderOut:
    return OrderOut(
        id=order.id,
        order_number=order.order_number,
        company_id=order.company_id,
        company_name=order.company.name,
        placed_by_id=order.placed_by_id,
        placed_by_email=order.placed_by.email,
        status=order.status,
        subtotal=order.subtotal,
        tax_amount=order.tax_amount,
        total=order.total,
        notes=order.notes,
        cancel_reason=order.cancel_reason,
        created_at=order.created_at,
        updated_at=order.updated_at,
        items=[OrderItemOut.model_validate(i) for i in order.items],
        invoice_id=order.invoice.id if order.invoice else None,
        allowed_transitions=order_service.allowed_transitions(order, user),
    )


def to_invoice_out(inv: Invoice) -> InvoiceOut:
    return InvoiceOut(
        id=inv.id,
        invoice_number=inv.invoice_number,
        order_id=inv.order_id,
        order_number=inv.order.order_number,
        company_id=inv.company_id,
        company_name=inv.company.name,
        amount=inv.amount,
        status=inv.status,
        issued_on=inv.issued_on,
        due_on=inv.due_on,
        paid_at=inv.paid_at,
        is_overdue=inv.status == InvoiceStatus.UNPAID and inv.due_on < date.today(),
    )


def _get_visible_order(db: Session, order_id: int, user: User) -> Order:
    order = db.get(Order, order_id)
    # 404 (not 403) for other companies' orders so IDs can't be probed.
    if order is None or (user.role == Role.CUSTOMER and order.company_id != user.company_id):
        raise NotFoundError("Order not found")
    return order


# ---------- Orders ----------
@router.post("/orders", response_model=OrderOut, status_code=201)
def place_order(body: CheckoutRequest, db: Session = Depends(get_db), user: User = Depends(customer_only)):
    order = order_service.checkout(db, user, body.notes)
    return to_order_out(order, user)


@router.get("/orders", response_model=Page[OrderSummaryOut])
def list_orders(
    status: OrderStatus | None = None,
    company_id: int | None = None,
    q: str | None = Query(default=None, max_length=30),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Order).options(selectinload(Order.company))
    if user.role == Role.CUSTOMER:
        stmt = stmt.where(Order.company_id == user.company_id)
    elif company_id:
        stmt = stmt.where(Order.company_id == company_id)
    if status:
        stmt = stmt.where(Order.status == status)
    if q:
        stmt = stmt.where(Order.order_number.ilike(f"%{q}%"))

    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(
        stmt.order_by(Order.created_at.desc(), Order.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    items = [
        OrderSummaryOut(
            id=o.id, order_number=o.order_number, company_id=o.company_id, company_name=o.company.name,
            status=o.status, total=o.total, created_at=o.created_at,
        )
        for o in rows
    ]
    return Page(items=items, total=total, page=page, page_size=page_size)


@router.get("/orders/{order_id}", response_model=OrderOut)
def get_order(order_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return to_order_out(_get_visible_order(db, order_id, user), user)


@router.get("/orders/{order_id}/history", response_model=list[OrderEvent])
def order_history(order_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """The order's audit trail, oldest first. Customers see the distributor's
    staff as "ArrowDistrib team" rather than individual staff emails."""
    order = _get_visible_order(db, order_id, user)
    rows = db.execute(
        select(AuditLog, User).outerjoin(User, AuditLog.actor_id == User.id)
        .where(AuditLog.entity_type == "order", AuditLog.entity_id == str(order.id))
        .order_by(AuditLog.id)
    ).all()
    events = []
    for log, actor in rows:
        if actor is None:
            name = "System"
        elif user.role == Role.CUSTOMER and actor.company_id != user.company_id:
            name = "ArrowDistrib team"
        else:
            name = actor.full_name
        events.append(OrderEvent(at=log.created_at, action=log.action, actor=name, details=log.details))
    return events


@router.post("/orders/{order_id}/status", response_model=OrderOut)
def change_order_status(
    order_id: int, body: OrderStatusChange, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    order = _get_visible_order(db, order_id, user)
    order = order_service.change_status(db, order, user, body.status, body.reason)
    return to_order_out(order, user)


# ---------- Invoices ----------
def _invoice_scope(user: User):
    return [Invoice.company_id == user.company_id] if user.role == Role.CUSTOMER else []


@router.get("/invoices", response_model=Page[InvoiceOut])
def list_invoices(
    status: InvoiceStatus | None = None,
    overdue: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    # Paginated: an unpaginated list was the main bottleneck at 10k orders
    # (see docs/performance.md).
    conds = _invoice_scope(user)
    if status:
        conds.append(Invoice.status == status)
    if overdue:
        conds += [Invoice.status == InvoiceStatus.UNPAID, Invoice.due_on < date.today()]
    total = db.scalar(select(func.count()).select_from(Invoice).where(*conds))
    rows = db.scalars(
        select(Invoice).where(*conds)
        .options(selectinload(Invoice.order), selectinload(Invoice.company))
        .order_by(Invoice.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return Page(items=[to_invoice_out(i) for i in rows], total=total, page=page, page_size=page_size)


@router.get("/invoices/summary", response_model=InvoiceSummary)
def invoice_summary(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Counts and outstanding amount, computed in one aggregate query."""
    unpaid = Invoice.status == InvoiceStatus.UNPAID
    row = db.execute(
        select(
            func.count(),
            func.count().filter(unpaid),
            func.count().filter(Invoice.status == InvoiceStatus.PAID),
            func.count().filter(Invoice.status == InvoiceStatus.VOID),
            func.count().filter(Invoice.status == InvoiceStatus.REFUND_DUE),
            func.count().filter(Invoice.status == InvoiceStatus.REFUNDED),
            func.count().filter(unpaid, Invoice.due_on < date.today()),
            func.coalesce(func.sum(Invoice.amount).filter(unpaid), 0),
        ).select_from(Invoice).where(*_invoice_scope(user))
    ).one()
    return InvoiceSummary(total=row[0], unpaid=row[1], paid=row[2], void=row[3], refund_due=row[4],
                          refunded=row[5], overdue=row[6], outstanding_amount=row[7])


@router.get("/invoices/{invoice_id}", response_model=InvoiceOut)
def get_invoice(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    inv = db.get(Invoice, invoice_id)
    if inv is None or (user.role == Role.CUSTOMER and inv.company_id != user.company_id):
        raise NotFoundError("Invoice not found")
    return to_invoice_out(inv)


@router.get("/invoices/{invoice_id}/pdf", response_class=Response)
def invoice_pdf_download(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    inv = db.get(Invoice, invoice_id)
    if inv is None or (user.role == Role.CUSTOMER and inv.company_id != user.company_id):
        raise NotFoundError("Invoice not found")
    return Response(invoice_pdf.render(inv), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{inv.invoice_number}.pdf"'})


@router.post("/invoices/{invoice_id}/pay", response_model=InvoiceOut)
def pay_invoice(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    inv = db.get(Invoice, invoice_id)
    if inv is None:
        raise NotFoundError("Invoice not found")
    return to_invoice_out(order_service.mark_invoice_paid(db, inv, user))


@router.post("/invoices/{invoice_id}/refund", response_model=InvoiceOut)
def refund_invoice(invoice_id: int, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    """Record a refund for an order that was cancelled after it was paid."""
    inv = db.get(Invoice, invoice_id)
    if inv is None:
        raise NotFoundError("Invoice not found")
    return to_invoice_out(order_service.mark_invoice_refunded(db, inv, user))


# ---------- Dashboard ----------
@router.get("/dashboard", response_model=DashboardStats)
def dashboard(db: Session = Depends(get_db), _: User = Depends(staff_or_admin)):
    by_status = {s.value: 0 for s in OrderStatus}
    for status, count in db.execute(select(Order.status, func.count()).group_by(Order.status)):
        by_status[status.value] = count
    active = Product.is_active.is_(True)
    return DashboardStats(
        orders_by_status=by_status,
        low_stock_products=db.scalar(
            select(func.count()).where(active, Product.stock_qty > 0, Product.stock_qty <= Product.low_stock_threshold)
        ),
        out_of_stock_products=db.scalar(select(func.count()).where(active, Product.stock_qty <= 0)),
        unpaid_invoice_total=db.scalar(
            select(func.coalesce(func.sum(Invoice.amount), 0)).where(Invoice.status == InvoiceStatus.UNPAID)
        ),
        overdue_invoices=db.scalar(
            select(func.count()).where(Invoice.status == InvoiceStatus.UNPAID, Invoice.due_on < date.today())
        ),
        pending_applications=db.scalar(
            select(func.count()).where(Company.approval_status == ApprovalStatus.PENDING)
        ),
        daily=_daily(db),
    )


def _daily(db: Session, days: int = 14) -> list[DailyOrders]:
    """Orders and revenue per day for the last `days` days (UTC), zero-filled."""
    # Use the UTC date on both sides; mixing the server's local date with UTC
    # timestamps dropped "today" from the chart for part of the day.
    start = datetime.now(timezone.utc).date() - timedelta(days=days - 1)
    day = func.date(func.timezone("UTC", Order.created_at))
    rows = db.execute(
        select(day, func.count(),
               func.coalesce(func.sum(Order.total).filter(Order.status != OrderStatus.CANCELLED), 0))
        .where(day >= start).group_by(day)
    ).all()
    by_day = {d: (n, rev) for d, n, rev in rows}
    return [
        DailyOrders(day=d, orders=by_day.get(d, (0, 0))[0], revenue=by_day.get(d, (0, 0))[1])
        for d in (start + timedelta(days=i) for i in range(days))
    ]
