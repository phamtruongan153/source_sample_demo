"""Helpers to translate whitelisted sort params into validation errors."""

from app.core.exceptions import AppError
from app.shared.pagination import parse_sort


class InvalidSortError(AppError):
    status_code = 422
    code = "VALIDATION_ERROR"
    message = "Dữ liệu không hợp lệ"


def resolve_sort(raw: str | None, allowed: set[str], default: str) -> tuple[str, bool]:
    try:
        return parse_sort(raw, allowed, default)
    except ValueError:
        raise InvalidSortError(
            details=[{"field": "sort", "code": "INVALID_SORT", "allowed": sorted(allowed)}]
        ) from None
