"""Generic schema helpers."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, PlainSerializer

# Money/precise decimals travel as strings to preserve precision on the wire.
DecimalString = Annotated[Decimal, PlainSerializer(lambda v: format(v, "f"), return_type=str)]


class ORMReadModel(BaseModel):
    """Base for response DTOs built from ORM objects (explicit field list only)."""

    model_config = ConfigDict(from_attributes=True)


class TimestampedRead(ORMReadModel):
    created_at: datetime
    updated_at: datetime
