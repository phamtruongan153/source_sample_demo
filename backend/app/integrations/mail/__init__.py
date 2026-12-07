"""Outbound e-mail adapter (public interface)."""

from app.integrations.mail.client import (
    ConsoleMailSender,
    MailDeliveryError,
    MailMessage,
    MailSender,
    MemoryMailSender,
    SmtpMailSender,
    build_mail_sender,
)

__all__ = [
    "ConsoleMailSender",
    "MailDeliveryError",
    "MailMessage",
    "MailSender",
    "MemoryMailSender",
    "SmtpMailSender",
    "build_mail_sender",
]
