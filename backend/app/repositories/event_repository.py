"""Database access for admin event operations that need row locking.

Seat additions lock the Event row with ``SELECT ... FOR UPDATE`` -- the
same lock booking creation and cancellation take first -- so concurrent
increments (or a concurrent booking) can never lose an update. The
increment and its commit are atomic: if the commit fails, the whole
transaction rolls back and no partial change persists.
"""
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.event import Event


class EventNotFoundError(Exception):
    """Event does not exist, or has been soft-deleted."""


def add_seats_to_event(
    db: Session, *, event_id: UUID, additional_seats: int
) -> Event:
    """Atomically increment an event's available_seats.

    Raises EventNotFoundError for a missing or soft-deleted event
    (mirrors the events module's PUT/DELETE convention). Any database
    failure rolls the transaction back before propagating.
    """
    event = db.execute(
        select(Event).where(Event.id == event_id).with_for_update()
    ).scalar_one_or_none()

    if event is None or event.deleted_at is not None:
        raise EventNotFoundError("Event not found")

    event.available_seats += additional_seats

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(event)
    return event