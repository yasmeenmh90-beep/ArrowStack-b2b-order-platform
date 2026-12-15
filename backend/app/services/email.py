"""Outgoing email.

Backends (EMAIL_BACKEND):
- "console": logs the message and keeps it in `outbox` (development and tests).
- "smtp": sends via SMTP_HOST:SMTP_PORT. Docker Compose points this at Mailpit,
  whose web UI at http://localhost:8025 shows every message.

Sending runs as a FastAPI background task after the response, so a slow or
failing mail server never blocks or breaks the request itself.
"""

import logging
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage

from app.core.config import get_settings

log = logging.getLogger("email")


@dataclass
class SentEmail:
    to: str
    subject: str
    body: str


outbox: list[SentEmail] = []


def send(to: str, subject: str, body: str) -> None:
    s = get_settings()
    if s.email_backend == "smtp":
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = s.email_from, to, subject
        msg.set_content(body)
        try:
            with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=10) as smtp:
                smtp.send_message(msg)
        except OSError:
            log.exception("Failed to send email to %s (%s)", to, subject)
            return
    else:
        outbox.append(SentEmail(to, subject, body))
        log.info("EMAIL to=%s subject=%r\n%s", to, subject, body)


# ---------- Templates ----------
def _sign(body: str) -> str:
    return body.strip() + "\n\n— ArrowDistrib trade accounts\n"


def verification(to: str, name: str, link: str) -> tuple[str, str, str]:
    hours = get_settings().email_verify_expire_hours
    return to, "Confirm your email for ArrowDistrib", _sign(f"""
Hi {name},

Thanks for applying for an ArrowDistrib trade account. Please confirm your email address:

{link}

The link expires in {hours} hours. Once confirmed, our team will review your application.
If you didn't apply, you can ignore this email.""")


def new_application(to: str, company: str, applicant: str, link: str) -> tuple[str, str, str]:
    return to, f"New trade account application: {company}", _sign(f"""
{applicant} has applied for a trade account for {company} and confirmed their email.

Review it here: {link}""")


def approved(to: str, name: str, company: str, link: str) -> tuple[str, str, str]:
    return to, "Your ArrowDistrib trade account is approved", _sign(f"""
Hi {name},

Good news: the trade account for {company} has been approved. You can sign in and start ordering:

{link}""")


def rejected(to: str, name: str, company: str, reason: str) -> tuple[str, str, str]:
    return to, "Your ArrowDistrib trade account application", _sign(f"""
Hi {name},

We've reviewed the trade account application for {company} and aren't able to approve it at this time.

Reason: {reason}

If you think this is a mistake, reply to this email.""")
