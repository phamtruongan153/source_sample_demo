import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel

from app.shared.schemas import ORMReadModel


class AuditOutcome(StrEnum):
    SUCCESS = "success"
    FAILURE = "failure"
    DENIED = "denied"


class AuditLogRead(ORMReadModel):
    id: uuid.UUID
    actor_id: uuid.UUID | None
    actor_email: str | None
    action: str
    resource_type: str
    resource_id: str | None
    outcome: AuditOutcome
    request_id: str | None
    occurred_at: datetime
    metadata_redacted: dict[str, Any]


class AuditLogFilters(BaseModel):
    actor_id: uuid.UUID | None = None
    action: str | None = None
    resource_type: str | None = None
    resource_id: str | None = None
    outcome: AuditOutcome | None = None
    occurred_from: datetime | None = None
    occurred_to: datetime | None = None
