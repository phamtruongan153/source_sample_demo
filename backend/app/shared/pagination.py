"""List envelope and pagination/sort parameters shared by all list endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import Query
from pydantic import BaseModel, Field

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100


class PaginationMeta(BaseModel):
    page: int
    page_size: int
    total: int


class Page[T](BaseModel):
    data: list[T]
    pagination: PaginationMeta


class PageParams(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


def page_params(
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
) -> PageParams:
    return PageParams(page=page, page_size=page_size)


def parse_sort(raw: str | None, allowed: set[str], default: str) -> tuple[str, bool]:
    """Parse `field` / `-field` against a whitelist. Returns (field, descending).

    Unknown fields raise ValueError so callers can map to a validation error.
    """
    value = raw or default
    descending = value.startswith("-")
    field = value.lstrip("-")
    if field not in allowed:
        raise ValueError(field)
    return field, descending
