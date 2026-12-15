from collections.abc import Callable

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.db import get_db
from app.models import ApprovalStatus, Role, User

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise UnauthorizedError("Missing bearer token")
    try:
        payload = decode_access_token(creds.credentials)
        if "purpose" in payload:  # e.g. an email-verification token is not an access token
            raise jwt.InvalidTokenError("not an access token")
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("Token expired")
    except (jwt.PyJWTError, KeyError, ValueError):
        raise UnauthorizedError("Invalid token")

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("User not found or inactive")
    company = user.company
    if company is not None and (
        not company.is_active or company.approval_status != ApprovalStatus.APPROVED
    ):
        raise UnauthorizedError("Company account is not active")
    return user


def require_roles(*roles: Role) -> Callable[[User], User]:
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise ForbiddenError(
                "You do not have permission for this action",
                {"required_roles": [r.value for r in roles], "your_role": user.role.value},
            )
        return user

    return checker


staff_or_admin = require_roles(Role.ADMIN, Role.STAFF)
admin_only = require_roles(Role.ADMIN)
customer_only = require_roles(Role.CUSTOMER)
