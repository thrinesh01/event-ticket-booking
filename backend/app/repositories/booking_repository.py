"""Database access for bookings.

Booking creation and cancellation each run in a single transaction and
lock the Event row with ``SELECT ... FOR UPDATE`` so concurrent
requests can never overbook or restore seats twice. The seat change
and the booking row change are committed together (or not at all).
"""
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.booking import Booking, BookingStatus
from app.models.event import Event


class BookingError(Exception):
    """Base class for booking domain errors."""


class EventNotFoundError(BookingError):
    pass


class BookingNotFoundError(BookingError):
    pass


class EventDeletedError(BookingError):
    pass


class EventInPastError(BookingError):
    pass


class InsufficientSeatsError(BookingError):
    pass


class BookingOwnershipError(BookingError):
    pass


class BookingNotCancellableError(BookingError):
    """Already cancelled, or the event has already started."""


def create_booking(
    db: Session,
    *,
    user_id: UUID,
    event_id: UUID,
    tickets: int,
) -> Booking:
    """Atomically create a booking and decrement available seats.

    Locks the Event row (FOR UPDATE), validates it, snapshots the
    current ticket price, then inserts the booking and decrements
    seats before one commit. Any failure rolls back everything.
    """
    event = db.execute(
        select(Event).where(Event.id == event_id).with_for_update()
    ).scalar_one_or_none()

    if event is None:
        raise EventNotFoundError("Event not found")

    if event.deleted_at is not None:
        raise EventDeletedError("Cannot book a deleted event")

    now = datetime.now(timezone.utc)
    if event.date_time <= now:
        raise EventInPastError("Cannot book a past event")

    if event.available_seats < tickets:
        raise InsufficientSeatsError("Not enough available seats")

    unit_price = event.ticket_price
    booking = Booking(
        user_id=user_id,
        event_id=event.id,
        tickets=tickets,
        unit_price=unit_price,
        total_price=unit_price * tickets,
        status=BookingStatus.CONFIRMED,
    )

    event.available_seats -= tickets
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return booking


def get_booking_by_id(db: Session, booking_id: UUID) -> Booking | None:
    return db.execute(
        select(Booking).where(Booking.id == booking_id)
    ).scalar_one_or_none()


def get_bookings_by_user(db: Session, user_id: UUID) -> list[Booking]:
    return (
        db.execute(
            select(Booking)
            .where(Booking.user_id == user_id)
            .order_by(Booking.booked_at.desc())
        )
        .scalars()
        .all()
    )


def cancel_booking(
    db: Session, *, booking_id: UUID, user_id: UUID
) -> Booking:
    """Cancel a booking and restore seats atomically.

    Lock order is event-first, then booking (same order as creation),
    read booking.event_id first without a lock. Ownership and status
    are verified after locking, before any seat/status change. If the
    booking is already cancelled we reject before touching seats, so
    seats are never restored twice.
    """
    probe = db.execute(
        select(Booking.event_id).where(Booking.id == booking_id)
    ).scalar_one_or_none()

    if probe is None:
        raise BookingNotFoundError("Booking not found")

    event = db.execute(
        select(Event).where(Event.id == probe).with_for_update()
    ).scalar_one_or_none()

    if event is None:
        raise EventNotFoundError("Event not found")

    booking = db.execute(
        select(Booking).where(Booking.id == booking_id).with_for_update()
    ).scalar_one()

    if booking.user_id != user_id:
        raise BookingOwnershipError(
            "You can only cancel your own bookings"
        )

    if booking.status == BookingStatus.CANCELLED:
        raise BookingNotCancellableError(
            "Booking has already been cancelled"
        )

    now = datetime.now(timezone.utc)
    if event.date_time <= now:
        raise BookingNotCancellableError(
            "Cannot cancel a booking for an event that has started"
        )

    booking.status = BookingStatus.CANCELLED
    booking.cancelled_at = now
    event.available_seats += booking.tickets

    db.commit()
    db.refresh(booking)
    return booking
