"""Mail senders.

- `smtp`: real delivery (Mailpit sandbox locally, provider SMTP relay in cloud).
- `console`: local-only, prints the message body to stdout for developers.
- `memory`: tests; keeps messages in an in-process outbox.
"""

from __future__ import annotations

import asyncio
import logging
import sys
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

import aiosmtplib

from app.core.config import Settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class MailMessage:
    to: str
    subject: str
    body: str


class MailDeliveryError(Exception):
    pass


class MailSender(Protocol):
    async def send(self, message: MailMessage) -> None: ...


class ConsoleMailSender:
    async def send(self, message: MailMessage) -> None:
        # Development convenience only; refused outside local/test by build_mail_sender.
        sys.stdout.write(
            f"\n--- MAIL to={message.to} subject={message.subject}\n{message.body}\n---\n"
        )


class MemoryMailSender:
    def __init__(self) -> None:
        self.outbox: list[MailMessage] = []

    async def send(self, message: MailMessage) -> None:
        self.outbox.append(message)


class SmtpMailSender:
    def __init__(self, settings: Settings, timeout: float = 10.0, retries: int = 2) -> None:
        self._settings = settings
        self._timeout = timeout
        self._retries = retries

    async def send(self, message: MailMessage) -> None:
        email = EmailMessage()
        email["From"] = self._settings.mail_from
        email["To"] = message.to
        email["Subject"] = message.subject
        email.set_content(message.body)
        password = self._settings.smtp_password
        for attempt in range(self._retries + 1):
            try:
                await aiosmtplib.send(
                    email,
                    hostname=self._settings.smtp_host,
                    port=self._settings.smtp_port,
                    username=self._settings.smtp_username,
                    password=password.get_secret_value() if password else None,
                    start_tls=self._settings.smtp_use_tls,
                    timeout=self._timeout,
                )
                return
            except (aiosmtplib.SMTPException, OSError) as exc:
                logger.warning(
                    "mail_send_failed", extra={"attempt": attempt + 1, "error": type(exc).__name__}
                )
                if attempt == self._retries:
                    raise MailDeliveryError(type(exc).__name__) from exc
                await asyncio.sleep(0.5 * 2**attempt)


def build_mail_sender(settings: Settings) -> MailSender:
    if settings.mail_provider == "smtp":
        return SmtpMailSender(settings)
    if settings.mail_provider == "memory":
        return MemoryMailSender()
    if not settings.is_local_like and settings.app_env != "development":
        raise RuntimeError("console mail provider is only allowed for local/test/development")
    return ConsoleMailSender()
