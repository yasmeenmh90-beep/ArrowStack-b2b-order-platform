"""Refresh-token sessions: issue, rotate with reuse detection, revoke."""

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import UnauthorizedError
from app.models import RefreshToken, User

COOKIE_PATH = "/api/v1/auth"


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def set_cookie(response: Response, token: str) -> None:
    s = get_settings()
    response.set_cookie(
        s.refresh_cookie_name, token,
        max_age=s.refresh_token_expire_days * 86400,
        httponly=True,          # not readable from JavaScript
        secure=s.cookie_secure,  # HTTPS only in production
        samesite="strict",      # not sent on cross-site requests (CSRF protection)
        path=COOKIE_PATH,       # only sent to the auth endpoints
    )


def clear_cookie(response: Response) -> None:
    response.delete_cookie(get_settings().refresh_cookie_name, path=COOKIE_PATH)


def issue(db: Session, user: User, family_id: str | None = None) -> str:
    token = secrets.token_urlsafe(32)
    db.add(RefreshToken(
        user_id=user.id,
        family_id=family_id or str(uuid.uuid4()),
        token_hash=_hash(token),
        expires_at=_now() + timedelta(days=get_settings().refresh_token_expire_days),
    ))
    return token


def revoke_family(db: Session, family_id: str) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
               .values(revoked_at=_now()))


def revoke_all_for_user(db: Session, user_id: int) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
               .values(revoked_at=_now()))


def rotate(db: Session, token: str | None) -> tuple[User, str]:
    """Exchange a valid refresh token for a new one. Returns (user, new_token).

    If a token that was already rotated is presented again, someone has a copy
    of it: the whole family is revoked and the caller must sign in again."""
    if not token:
        raise UnauthorizedError("No session")
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == _hash(token)).with_for_update())
    if row is None:
        raise UnauthorizedError("Invalid session")
    if row.revoked_at is not None:
        revoke_family(db, row.family_id)
        db.commit()
        raise UnauthorizedError("Session was already used. Please sign in again.")
    if row.expires_at <= _now():
        raise UnauthorizedError("Session expired")
    row.revoked_at = _now()
    user = db.get(User, row.user_id)
    return user, issue(db, user, row.family_id)


def family_of(db: Session, token: str | None) -> str | None:
    if not token:
        return None
    return db.scalar(select(RefreshToken.family_id).where(RefreshToken.token_hash == _hash(token)))
