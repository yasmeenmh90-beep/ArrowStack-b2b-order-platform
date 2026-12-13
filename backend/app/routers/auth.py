from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import UnauthorizedError
from app.core.security import create_access_token, verify_password
from app.db import get_db
from app.deps import get_current_user
from app.models import User
from app.schemas import LoginRequest, TokenResponse, UserOut
from app.services import audit

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(func.lower(User.email) == body.email.lower()))
    # Same message for unknown email and wrong password: avoids account enumeration.
    if user is None or not verify_password(body.password, user.password_hash):
        audit.record(db, None, "auth.login_failed", "user", None, {"email": body.email.lower()})
        db.commit()
        raise UnauthorizedError("Invalid email or password")
    if not user.is_active or (user.company is not None and not user.company.is_active):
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
