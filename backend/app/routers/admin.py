"""Admin-only management of client companies and user accounts."""

from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import BusinessRuleError, ConflictError, NotFoundError
from app.core.security import hash_password
from app.db import get_db
from app.deps import admin_only, staff_or_admin
from app.models import ApprovalStatus, Company, Role, User
from app.schemas import (
    CompanyCreate,
    CompanyOut,
    CompanyReject,
    CompanyUpdate,
    UserCreate,
    UserOut,
    UserUpdate,
)
from app.core.config import get_settings
from app.services import audit, email, sessions

router = APIRouter(tags=["admin"])


# ---------- Companies ----------
@router.get("/companies", response_model=list[CompanyOut])
def list_companies(
    approval_status: ApprovalStatus | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(staff_or_admin),
):
    stmt = select(Company).order_by(Company.name)
    if approval_status:
        stmt = stmt.where(Company.approval_status == approval_status)
    return db.scalars(stmt).all()


def _pending_company(db: Session, company_id: int) -> Company:
    company = db.get(Company, company_id)
    if company is None:
        raise NotFoundError("Company not found")
    if company.approval_status != ApprovalStatus.PENDING:
        raise BusinessRuleError(
            f"Only pending applications can be reviewed (this one is {company.approval_status.value})"
        )
    return company


@router.post("/companies/{company_id}/approve", response_model=CompanyOut)
def approve_company(company_id: int, bg: BackgroundTasks, db: Session = Depends(get_db),
                    admin: User = Depends(admin_only)):
    company = _pending_company(db, company_id)
    if not any(u.email_verified for u in company.users):
        raise BusinessRuleError("The applicant hasn't confirmed their email address yet")
    company.approval_status = ApprovalStatus.APPROVED
    company.reviewed_at = datetime.now(timezone.utc)
    audit.record(db, admin, "company.approved", "company", company.id, {"company": company.name})
    db.commit()
    for u in company.users:
        bg.add_task(email.send, *email.approved(u.email, u.full_name.split()[0], company.name,
                                                f"{get_settings().app_url}/login"))
    return company


@router.post("/companies/{company_id}/reject", response_model=CompanyOut)
def reject_company(
    company_id: int, body: CompanyReject, bg: BackgroundTasks, db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    company = _pending_company(db, company_id)
    company.approval_status = ApprovalStatus.REJECTED
    company.reviewed_at = datetime.now(timezone.utc)
    company.rejection_reason = body.reason.strip()
    audit.record(db, admin, "company.rejected", "company", company.id,
                 {"company": company.name, "reason": company.rejection_reason})
    db.commit()
    for u in company.users:
        if u.email_verified:
            bg.add_task(email.send, *email.rejected(u.email, u.full_name.split()[0], company.name,
                                                    company.rejection_reason))
    return company


@router.post("/companies", response_model=CompanyOut, status_code=201)
def create_company(body: CompanyCreate, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    if db.scalar(select(Company).where(func.lower(Company.name) == body.name.lower())):
        raise ConflictError("A company with this name already exists")
    company = Company(**body.model_dump())
    db.add(company)
    db.flush()
    audit.record(db, user, "company.created", "company", company.id, body.model_dump())
    db.commit()
    return company


@router.patch("/companies/{company_id}", response_model=CompanyOut)
def update_company(
    company_id: int, body: CompanyUpdate, db: Session = Depends(get_db), user: User = Depends(admin_only)
):
    company = db.get(Company, company_id)
    if company is None:
        raise NotFoundError("Company not found")
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(company, k, v)
    audit.record(db, user, "company.updated", "company", company.id, changes)
    db.commit()
    db.refresh(company)  # return stored values (e.g. 7.50, not 7.5)
    return company


# ---------- Users ----------
@router.get("/users", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    return db.scalars(select(User).order_by(User.id)).all()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(body: UserCreate, db: Session = Depends(get_db), admin: User = Depends(admin_only)):
    if db.scalar(select(User).where(func.lower(User.email) == body.email.lower())):
        raise ConflictError("A user with this email already exists")
    if body.role == Role.CUSTOMER:
        if body.company_id is None:
            raise BusinessRuleError("Customer users must belong to a company")
        if db.get(Company, body.company_id) is None:
            raise NotFoundError("Company not found")
    elif body.company_id is not None:
        raise BusinessRuleError("Only CUSTOMER users can be linked to a company")

    new_user = User(
        email=body.email.lower(),
        full_name=body.full_name,
        password_hash=hash_password(body.password),
        role=body.role,
        company_id=body.company_id,
        email_verified_at=datetime.now(timezone.utc),  # created by an admin: trusted
    )
    db.add(new_user)
    db.flush()
    audit.record(db, admin, "user.created", "user", new_user.id,
                 {"email": new_user.email, "role": body.role.value, "company_id": body.company_id})
    db.commit()
    return new_user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int, body: UserUpdate, db: Session = Depends(get_db), admin: User = Depends(admin_only)
):
    target = db.get(User, user_id)
    if target is None:
        raise NotFoundError("User not found")
    if target.id == admin.id and body.is_active is False:
        raise BusinessRuleError("You cannot deactivate your own account")

    changes = body.model_dump(exclude_unset=True)
    if "password" in changes:
        target.password_hash = hash_password(changes.pop("password"))
        changes["password"] = "***changed***"
    for k, v in changes.items():
        if k != "password":
            setattr(target, k, v)
    if changes.get("is_active") is False or "password" in changes:
        sessions.revoke_all_for_user(db, target.id)  # sign them out everywhere
    audit.record(db, admin, "user.updated", "user", target.id, changes)
    db.commit()
    return target
