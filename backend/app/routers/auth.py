from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AccountPendingError, AccountRejectedError, ConflictError, UnauthorizedError
from app.core.security import create_access_token, hash_password, verify_password
from app.db import get_db
from app.deps import get_current_user
from app.models import ApprovalStatus, Company, Role, User
from app.schemas import LoginRequest, RegisterRequest, RegisterResponse, TokenResponse, UserOut
from app.services import audit

router = APIRouter(prefix="/auth", tags=["auth"])


def check_company_access(company: Company | None) -> None:
    """Raise if the user's company can't use the platform yet (or any more)."""
    if company is None:
        return
    if company.approval_status == ApprovalStatus.PENDING:
        raise AccountPendingError(
            "Your trade account is waiting for approval. We'll email you once it's reviewed."
        )
    if company.approval_status == ApprovalStatus.REJECTED:
        raise AccountRejectedError(
            "Your trade account application was not approved.",
            {"reason": company.rejection_reason},
        )
    if not company.is_active:
        raise UnauthorizedError("Company account is inactive")


@router.post("/register", response_model=RegisterResponse, status_code=201)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    """Apply for a trade account. Creates a PENDING company and its first buyer.
    No token is returned: the buyer can sign in once an admin approves the company."""
    email = body.email.lower()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise ConflictError("An account with this email already exists", {"field": "email"})
    if db.scalar(select(Company).where(func.lower(Company.name) == body.company_name.lower())):
        raise ConflictError(
            "This business already has a trade account. Ask your account admin to add you.",
            {"field": "company_name"},
        )

    company = Company(
        name=body.company_name,
        tax_id=body.tax_id or None,
        billing_address=body.billing_address or None,
        approval_status=ApprovalStatus.PENDING,
    )
    db.add(company)
    db.flush()
    user = User(
        email=email,
        full_name=body.full_name,
        password_hash=hash_password(body.password),
        role=Role.CUSTOMER,
        company_id=company.id,
    )
    db.add(user)
    db.flush()
    audit.record(db, user, "company.registered", "company", company.id,
                 {"company": company.name, "applicant": email})
    db.commit()
    return RegisterResponse(
        message="Application received. You can sign in once your account is approved.",
        company_id=company.id,
        approval_status=company.approval_status,
    )


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(func.lower(User.email) == body.email.lower()))
    # Same message for unknown email and wrong password: avoids account enumeration.
    if user is None or not verify_password(body.password, user.password_hash):
        audit.record(db, None, "auth.login_failed", "user", None, {"email": body.email.lower()})
        db.commit()
        raise UnauthorizedError("Invalid email or password")
    # Only reached with the right password, so these messages don't leak anything.
    check_company_access(user.company)
    if not user.is_active:
        raise UnauthorizedError("Account is inactive")

    audit.record(db, user, "auth.login", "user", user.id)
    db.commit()
    return TokenResponse(
        access_token=create_access_token(user.id, user.role.value),
        user=UserOut.model_validate(user),
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
