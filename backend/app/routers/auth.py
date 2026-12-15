from datetime import datetime, timezone

import jwt
from fastapi import APIRouter, BackgroundTasks, Cookie, Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import (
    AccountPendingError,
    AccountRejectedError,
    AppError,
    ConflictError,
    EmailUnverifiedError,
    UnauthorizedError,
)
from app.core.ratelimit import limiter
from app.core.security import (
    create_access_token,
    create_purpose_token,
    decode_purpose_token,
    hash_password,
    verify_password,
)
from app.db import get_db
from app.deps import get_current_user
from app.models import ApprovalStatus, Company, Role, User
from app.schemas import (
    LoginRequest,
    RegisterRequest,
    RegisterResponse,
    ResendVerificationRequest,
    TokenResponse,
    UserOut,
    VerifyEmailRequest,
)
from app.services import audit, email, sessions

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


VERIFY_PURPOSE = "verify_email"


def _send_verification(bg: BackgroundTasks, user: User) -> None:
    s = get_settings()
    token = create_purpose_token(user.id, VERIFY_PURPOSE, s.email_verify_expire_hours)
    bg.add_task(email.send, *email.verification(user.email, user.full_name.split()[0],
                                                f"{s.app_url}/verify-email?token={token}"))


def _ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _issue_session(db: Session, user: User, response: Response, family_id: str | None = None) -> TokenResponse:
    refresh = sessions.issue(db, user, family_id)
    sessions.set_cookie(response, refresh)
    return TokenResponse(
        access_token=create_access_token(user.id, user.role.value),
        expires_in=get_settings().access_token_expire_minutes * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/register", response_model=RegisterResponse, status_code=201)
def register(body: RegisterRequest, request: Request, bg: BackgroundTasks, db: Session = Depends(get_db)):
    """Apply for a trade account. Creates a PENDING company and its first buyer.
    No token is returned: the buyer can sign in once an admin approves the company."""
    limiter.check_and_hit(f"signup:ip:{_ip(request)}", get_settings().signups_per_ip_per_hour, 3600,
                          "Too many applications from this network. Please try again later.")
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
    _send_verification(bg, user)
    return RegisterResponse(
        message="Application received. Check your inbox to confirm your email address.",
        company_id=company.id,
        approval_status=company.approval_status,
    )


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    s = get_settings()
    email = body.email.lower()
    fail_key = f"login:fail:{email}"
    limiter.check_and_hit(f"login:ip:{_ip(request)}", s.login_attempts_per_ip_per_minute, 60,
                          "Too many sign-in attempts. Please wait a minute and try again.")
    limiter.check(fail_key, s.login_failures_per_email_per_15min, 900,
                  "Too many failed sign-in attempts for this account. Please wait and try again.")

    user = db.scalar(select(User).where(func.lower(User.email) == email))
    # Same message for unknown email and wrong password: avoids account enumeration.
    if user is None or not verify_password(body.password, user.password_hash):
        limiter.hit(fail_key, 900)
        audit.record(db, None, "auth.login_failed", "user", None, {"email": email, "ip": _ip(request)})
        db.commit()
        raise UnauthorizedError("Invalid email or password")
    limiter.clear(fail_key)
    # Only reached with the right password, so these messages don't leak anything.
    if not user.email_verified:
        raise EmailUnverifiedError("Please confirm your email address first. We sent you a link when you applied.")
    check_company_access(user.company)
    if not user.is_active:
        raise UnauthorizedError("Account is inactive")

    out = _issue_session(db, user, response)
    audit.record(db, user, "auth.login", "user", user.id, {"ip": _ip(request)})
    db.commit()
    return out


@router.post("/verify-email", response_model=UserOut)
def verify_email(body: VerifyEmailRequest, bg: BackgroundTasks, db: Session = Depends(get_db)):
    try:
        user_id = decode_purpose_token(body.token, VERIFY_PURPOSE)
    except jwt.ExpiredSignatureError:
        raise AppError("This link has expired. Request a new one from the sign-in page.")
    except (jwt.PyJWTError, ValueError, KeyError):
        raise AppError("This link is not valid.")
    user = db.get(User, user_id)
    if user is None:
        raise AppError("This link is not valid.")
    if not user.email_verified:  # idempotent: clicking twice is fine
        user.email_verified_at = datetime.now(timezone.utc)
        audit.record(db, user, "user.email_verified", "user", user.id, {"email": user.email})
        db.commit()
        # Let admins know there's an application ready to review.
        if user.company and user.company.approval_status == ApprovalStatus.PENDING:
            link = f"{get_settings().app_url}/admin/accounts?tab=applications"
            for admin in db.scalars(select(User).where(User.role == Role.ADMIN, User.is_active.is_(True))):
                bg.add_task(email.send, *email.new_application(admin.email, user.company.name, user.full_name, link))
    return user


@router.post("/resend-verification", status_code=202)
def resend_verification(body: ResendVerificationRequest, request: Request, bg: BackgroundTasks,
                        db: Session = Depends(get_db)):
    """Always answers 202, whether or not the email exists, so it can't be used to discover accounts."""
    limiter.check_and_hit(f"resend:ip:{_ip(request)}", 5, 3600, "Too many requests. Please try again later.")
    user = db.scalar(select(User).where(func.lower(User.email) == body.email.lower()))
    if user is not None and not user.email_verified:
        _send_verification(bg, user)
    return {"message": "If that account needs confirming, we've sent a new link."}


@router.post("/refresh", response_model=TokenResponse)
def refresh(request: Request, response: Response, db: Session = Depends(get_db),
            token: str | None = Cookie(default=None, alias=get_settings().refresh_cookie_name)):
    """Swap the refresh cookie for a new access token (and a new refresh cookie)."""
    limiter.check_and_hit(f"refresh:ip:{_ip(request)}", 120, 60, "Too many requests")
    try:
        user, new_token = sessions.rotate(db, token)
        if not user.is_active:
            raise UnauthorizedError("Account is inactive")
        check_company_access(user.company)
    except Exception:
        sessions.clear_cookie(response)
        db.rollback()
        raise
    sessions.set_cookie(response, new_token)
    db.commit()
    return TokenResponse(
        access_token=create_access_token(user.id, user.role.value),
        expires_in=get_settings().access_token_expire_minutes * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/logout", status_code=204)
def logout(response: Response, db: Session = Depends(get_db),
           token: str | None = Cookie(default=None, alias=get_settings().refresh_cookie_name)):
    family = sessions.family_of(db, token)
    if family:
        sessions.revoke_family(db, family)
        db.commit()
    sessions.clear_cookie(response)
    response.status_code = 204
    return response


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
