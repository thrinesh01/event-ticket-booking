
'''
What this does:
- require_admin ensures only authenticated ADMIN users can create events.
- Duplicate event codes return HTTP 409 Conflict.
- Invalid event data is rejected by EventCreate.
- Successful creation returns HTTP 201 Created.
'''
from uuid import UUID
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.event import Event
from app.models.user import User
from app.schemas.event import (
    AddSeatsRequest,
    EventCreate,
    EventResponse,
    EventUpdate,
)
from app.services.event_service import add_event_seats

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
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    sort_by: str = Query(default="date_time"),
    sort_order: str = Query(default="asc"),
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

    if start_date is not None and (
        start_date.tzinfo is None or start_date.utcoffset() is None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Start date must include a timezone",
        )

    if end_date is not None and (
        end_date.tzinfo is None or end_date.utcoffset() is None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="End date must include a timezone",
        )

    if (
        start_date is not None
        and end_date is not None
        and start_date > end_date
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Start date cannot be after end date",
        )

    allowed_sort_fields = {
        "date_time": Event.date_time,
        "ticket_price": Event.ticket_price,
        "name": Event.name,
    }

    if sort_by not in allowed_sort_fields:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid sort field",
        )

    if sort_order not in {"asc", "desc"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Sort order must be 'asc' or 'desc'",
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

    if start_date is not None:
        query = query.filter(Event.date_time >= start_date)

    if end_date is not None:
        query = query.filter(Event.date_time <= end_date)

    sort_column = allowed_sort_fields[sort_by]

    if sort_order == "desc":
        query = query.order_by(sort_column.desc())
    else:
        query = query.order_by(sort_column.asc())

    events = query.offset(skip).limit(limit).all()

    return events


@router.get(
    "/{event_id}",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def get_event_details(
    event_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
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

    return event

@router.put(
    "/{event_id}",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def update_event(
    event_id: UUID,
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

@router.delete(
    "/{event_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_event(
    event_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    event = (
        db.query(Event)
        .filter(
            Event.id == event_id,
            Event.deleted_at.is_(None),
        )
        .first()
    )

    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found",
        )

    event.deleted_at = datetime.now(timezone.utc)
    db.commit()

    return None


@router.post(
    "/{event_id}/add-seats",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def add_seats(
    event_id: UUID,
    payload: AddSeatsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    return add_event_seats(
        db, event_id=event_id, additional_seats=payload.additional_seats
    )

def test_search_events_supports_date_range_and_pagination(client, db_session):
    token = create_customer_token(client, db_session)
    now = datetime.now(timezone.utc)

    first = create_event_in_db(
        db_session, "RANGE001", now + timedelta(days=2)
    )
    second = create_event_in_db(
        db_session, "RANGE002", now + timedelta(days=3)
    )
    third = create_event_in_db(
        db_session, "RANGE003", now + timedelta(days=4)
    )

    response = client.get(
        "/api/v1/events/search",
        params={
            "start_date": (now + timedelta(days=2)).isoformat(),
            "end_date": (now + timedelta(days=4)).isoformat(),
            "skip": 1,
            "limit": 1,
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["event_code"] == second.event_code


def test_search_events_supports_price_sorting(client, db_session):
    token = create_customer_token(client, db_session)
    now = datetime.now(timezone.utc)

    expensive = create_event_in_db(
        db_session, "SORT001", now + timedelta(days=2)
    )
    cheap = create_event_in_db(
        db_session, "SORT002", now + timedelta(days=3)
    )

    expensive.ticket_price = Decimal("500")
    cheap.ticket_price = Decimal("100")
    db_session.commit()

    response = client.get(
        "/api/v1/events/search",
        params={
            "sort_by": "ticket_price",
            "sort_order": "asc",
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()[0]["event_code"] == cheap.event_code
    assert response.json()[1]["event_code"] == expensive.event_code


def test_search_events_supports_descending_sorting(client, db_session):
    token = create_customer_token(client, db_session)
    now = datetime.now(timezone.utc)

    earlier = create_event_in_db(
        db_session, "DESC001", now + timedelta(days=2)
    )
    later = create_event_in_db(
        db_session, "DESC002", now + timedelta(days=4)
    )

    response = client.get(
        "/api/v1/events/search",
        params={"sort_order": "desc"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()[0]["event_code"] == later.event_code
    assert response.json()[1]["event_code"] == earlier.event_code


def test_search_events_rejects_invalid_date_range(client, db_session):
    token = create_customer_token(client, db_session)
    now = datetime.now(timezone.utc)

    response = client.get(
        "/api/v1/events/search",
        params={
            "start_date": (now + timedelta(days=5)).isoformat(),
            "end_date": (now + timedelta(days=2)).isoformat(),
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422


def test_search_events_rejects_invalid_sort_field(client, db_session):
    token = create_customer_token(client, db_session)

    response = client.get(
        "/api/v1/events/search",
        params={"sort_by": "invalid_field"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422


def test_search_events_rejects_invalid_sort_order(client, db_session):
    token = create_customer_token(client, db_session)

    response = client.get(
        "/api/v1/events/search",
        params={"sort_order": "invalid"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422
