
'''
What this does:
- require_admin ensures only authenticated ADMIN users can create events.
- Duplicate event codes return HTTP 409 Conflict.
- Invalid event data is rejected by EventCreate.
- Successful creation returns HTTP 201 Created.
'''
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.db.session import get_db
from app.models.event import Event
from app.models.user import User
from app.schemas.event import EventCreate, EventResponse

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
