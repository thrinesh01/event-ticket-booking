
'''
What this does:
- require_admin ensures only authenticated ADMIN users can create events.
- Duplicate event codes return HTTP 409 Conflict.
- Invalid event data is rejected by EventCreate.
- Successful creation returns HTTP 201 Created.
'''
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.event import Event
from app.models.user import User
from app.schemas.event import EventCreate, EventResponse, EventUpdate

router = APIRouter(
    prefix="/api/v1/events",
    tags=["Events"],
)


@router.post(
    "",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_event(
    event_data: EventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    existing_event = (
        db.query(Event)
        .filter(Event.event_code == event_data.event_code)
        .first()
    )

    if existing_event:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An event with this event code already exists",
        )

    event = Event(**event_data.model_dump())

    db.add(event)
    db.commit()
    db.refresh(event)

    return event


@router.get(
    "",
    response_model=list[EventResponse],
    status_code=status.HTTP_200_OK,
)
def list_upcoming_events(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_time = datetime.now(timezone.utc)

    events = (
        db.query(Event)
        .filter(
            Event.date_time > current_time,
            Event.deleted_at.is_(None),
        )
        .order_by(Event.date_time.asc())
        .all()
    )

    return events
@router.get(
    "/search",
    response_model=list[EventResponse],
    status_code=status.HTTP_200_OK,
)
def search_events(
    name: str | None = None,
    venue: str | None = None,
    category: str | None = None,
    min_price: Decimal | None = Query(default=None, ge=0),
    max_price: Decimal | None = Query(default=None, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if (
        min_price is not None
        and max_price is not None
        and min_price > max_price
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Minimum price cannot exceed maximum price",
        )

    current_time = datetime.now(timezone.utc)

    query = db.query(Event).filter(
        Event.date_time > current_time,
        Event.deleted_at.is_(None),
    )

    if name:
        query = query.filter(Event.name.ilike(f"%{name}%"))

    if venue:
        query = query.filter(Event.venue.ilike(f"%{venue}%"))

    if category:
        query = query.filter(Event.category.ilike(f"%{category}%"))

    if min_price is not None:
        query = query.filter(Event.ticket_price >= min_price)

    if max_price is not None:
        query = query.filter(Event.ticket_price <= max_price)

    events = query.order_by(Event.date_time.asc()).all()

    return events

@router.patch(
    "/{event_id}",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def update_event(
    event_id: str,
    event_data: EventUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    event = (
        db.query(Event)
        .filter(Event.id == event_id, Event.deleted_at.is_(None))
        .first()
    )

    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )

    update_data = event_data.model_dump(exclude_unset=True)

    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one field must be provided",
        )

    if "event_code" in update_data:
        existing_event = (
            db.query(Event)
            .filter(
                Event.event_code == update_data["event_code"],
                Event.id != event.id,
            )
            .first()
        )
        if existing_event:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An event with this event code already exists",
            )

    for field, value in update_data.items():
        setattr(event, field, value)

    db.commit()
    db.refresh(event)

    return event