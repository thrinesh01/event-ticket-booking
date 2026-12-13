"""Business rules for admin event seat management.

Translates the event repository's domain errors into HTTP responses.
Kept separate from the API layer so endpoints stay thin; only
seat-related workflows live here for now (the remaining event
endpoints keep their existing Phase 4 behaviour).
"""
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.event import Event
from app.repositories.event_repository import (
    EventNotFoundError,
    add_seats_to_event,
)


def add_event_seats(
    db: Session, *, event_id, additional_seats: int
) -> Event:
    try:
        return add_seats_to_event(
            db, event_id=event_id, additional_seats=additional_seats
        )
    except EventNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )