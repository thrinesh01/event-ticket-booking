from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.booking import (
    BookingCreateRequest,
    BookingResponse,
)
from app.services.booking_service import (
    book_tickets,
    cancel_booking,
    list_my_bookings,
)

router = APIRouter(tags=["Bookings"])


@router.post(
    "/api/v1/events/{event_id}/book",
    response_model=BookingResponse,
    status_code=status.HTTP_201_CREATED,
)
def book_event_tickets(
    event_id: UUID,
    payload: BookingCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return book_tickets(
        db, user=current_user, event_id=event_id, tickets=payload.tickets
    )


@router.get(
    "/api/v1/bookings/me",
    response_model=list[BookingResponse],
    status_code=status.HTTP_200_OK,
)
def get_my_bookings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return list_my_bookings(db, user=current_user)


@router.post(
    "/api/v1/bookings/{booking_id}/cancel",
    response_model=BookingResponse,
    status_code=status.HTTP_200_OK,
)
def cancel_my_booking(
    booking_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return cancel_booking(db, user=current_user, booking_id=booking_id)
