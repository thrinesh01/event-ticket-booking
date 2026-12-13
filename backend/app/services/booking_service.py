"""Business rules for booking and cancellation.

Translates repository domain errors into HTTP responses. The user
identity always comes from the authenticated JWT (``current_user``);
no user-supplied user_id or price is ever trusted.
"""
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.user import User
from app.repositories.booking_repository import (
    BookingNotCancellableError,
    BookingNotFoundError,
    BookingOwnershipError,
    EventDeletedError,
    EventInPastError,
    EventNotFoundError,
    InsufficientSeatsError,
    create_booking,
    get_bookings_by_user,
    cancel_booking as repository_cancel_booking,
)


def _event_unavailable(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail=detail,
    )


def book_tickets(
    db: Session, *, user: User, event_id, tickets: int
) -> Booking:
    try:
        return create_booking(
            db, user_id=user.id, event_id=event_id, tickets=tickets
        )
    except EventNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )
    except EventDeletedError as exc:
        raise _event_unavailable(str(exc))
    except EventInPastError as exc:
        raise _event_unavailable(str(exc))
    except InsufficientSeatsError as exc:
        raise _event_unavailable(str(exc))


def list_my_bookings(db: Session, *, user: User) -> list[Booking]:
    return get_bookings_by_user(db, user.id)


def cancel_booking(
    db: Session, *, user: User, booking_id
) -> Booking:
    try:
        return repository_cancel_booking(
            db, booking_id=booking_id, user_id=user.id
        )
    except BookingNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )
    except EventNotFoundError:
        # Booking exists but its event row is gone; booked history is
        # preserved by design, so this should not normally happen.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )
    except BookingOwnershipError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    except BookingNotCancellableError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )
