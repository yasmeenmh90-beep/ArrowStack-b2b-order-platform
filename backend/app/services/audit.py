from typing import Any

from sqlalchemy.orm import Session

from app.models import AuditLog, User


def _jsonable(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)  # Decimal, date, enum, ...


def record(
    db: Session,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: object | None = None,
    details: dict | None = None,
) -> AuditLog:
    """Add an audit entry to the current transaction.

    Committed together with the change it describes, so an action is never
    logged without happening (or happen without being logged)."""
    entry = AuditLog(
        actor_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        details=_jsonable(details) if details else None,
    )
    db.add(entry)
    return entry
