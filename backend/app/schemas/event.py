
'''
What this does:
- EventCreate validates incoming event data.
- Negative prices and seat counts are rejected.
- Event dates must be timezone-aware and in the future.
- EventResponse defines the fields returned after successful creation.
'''
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class EventCreate(BaseModel):
    event_code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=200)
    venue: str = Field(min_length=1, max_length=200)
    category: str = Field(min_length=1, max_length=100)
    date_time: datetime
    ticket_price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    available_seats: int = Field(ge=0)

    @field_validator("date_time")
    @classmethod
    def validate_event_date_time(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Event date and time must include a timezone")

        if value <= datetime.now(timezone.utc):
            raise ValueError("Event date and time must be in the future")

        return value


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    event_code: str
    name: str
    venue: str
    category: str
    date_time: datetime
    ticket_price: Decimal
    available_seats: int
    created_at: datetime
    updated_at: datetime


class AddSeatsRequest(BaseModel):
    """Request body for POST /api/v1/events/{event_id}/add-seats.

    Only positive additions are accepted; the count is added to the
    event's current available_seats, never used to replace it.
    """

    additional_seats: int = Field(ge=1)


class EventUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    venue: str | None = Field(default=None, min_length=1, max_length=200)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    date_time: datetime | None = None
    ticket_price: Decimal | None = Field(
        default=None, ge=0, max_digits=10, decimal_places=2
    )

    @field_validator("date_time")
    @classmethod
    def validate_event_date_time(cls, value: datetime | None) -> datetime | None:
        if value is not None:
            if value.tzinfo is None or value.utcoffset() is None:
                raise ValueError("Event date and time must include a timezone")
            if value <= datetime.now(timezone.utc):
                raise ValueError("Event date and time must be in the future")
        return value
