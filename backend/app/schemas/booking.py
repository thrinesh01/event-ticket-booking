from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class BookingCreateRequest(BaseModel):
    """Request body for POST /api/v1/events/{event_id}/book.

    Only `tickets` is accepted. Any user_id / price fields sent by a
    client are ignored: the user is taken from the JWT and the unit
    price is snapshotted from the Event row.
    """

    tickets: int = Field(ge=1)


class EventSummaryResponse(BaseModel):
    """Minimal event view embedded in booking history.

    Nested so a customer's booking history keeps working even after
    the event is soft-deleted (deleted events are hidden from event
    listings/search, but history must remain readable).
    """

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    event_code: str
    name: str
    venue: str
    category: str
    date_time: datetime
    ticket_price: Decimal


class BookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    event_id: UUID
    tickets: int
    unit_price: Decimal
    total_price: Decimal
    status: str
    booked_at: datetime
    cancelled_at: datetime | None
    event: EventSummaryResponse | None = None
