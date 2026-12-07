import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.domains.audit.dependencies import get_audit_service
from app.domains.audit.schemas import AuditLogFilters, AuditLogRead, AuditOutcome
from app.domains.audit.service import AuditService
from app.domains.auth import Principal, require_permission
from app.shared.pagination import Page, PageParams, page_params

router = APIRouter(prefix="/audit-logs", tags=["audit"])

Reader = Annotated[Principal, Depends(require_permission("audit:read"))]
Service = Annotated[AuditService, Depends(get_audit_service)]


@router.get("", response_model=Page[AuditLogRead])
async def list_audit_logs(
    _: Reader,
    service: Service,
    page: Annotated[PageParams, Depends(page_params)],
    actor_id: uuid.UUID | None = None,
    action: Annotated[str | None, Query(max_length=100)] = None,
    resource_type: Annotated[str | None, Query(max_length=50)] = None,
    resource_id: Annotated[str | None, Query(max_length=100)] = None,
    outcome: AuditOutcome | None = None,
    occurred_from: datetime | None = None,
    occurred_to: datetime | None = None,
) -> Page[AuditLogRead]:
    filters = AuditLogFilters(
        actor_id=actor_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        outcome=outcome,
        occurred_from=occurred_from,
        occurred_to=occurred_to,
    )
    return await service.list(filters, page)


@router.get("/{audit_log_id}", response_model=AuditLogRead)
async def get_audit_log(audit_log_id: uuid.UUID, _: Reader, service: Service) -> AuditLogRead:
    return await service.get(audit_log_id)
