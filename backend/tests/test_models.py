
'''
What these tests check:
- All three tables are registered with SQLAlchemy.
- Emails and event codes are unique.
- Events cannot have negative seats or ticket prices.
- Bookings must have positive ticket quantities and nonnegative prices
'''
from sqlalchemy import CheckConstraint, UniqueConstraint

from app.db.base import Base


def test_all_three_models_are_registered():
    from app.models.user import User
    from app.models.event import Event
    from app.models.booking import Booking

    assert User.__tablename__ == "users"
    assert Event.__tablename__ == "events"
    assert Booking.__tablename__ == "bookings"

    assert {"users", "events", "bookings"}.issubset(
        Base.metadata.tables.keys()
    )


def test_user_email_and_event_code_are_unique():
    from app.models.user import User
    from app.models.event import Event

    user_constraints = {
        constraint.name
        for constraint in User.__table__.constraints
        if isinstance(constraint, UniqueConstraint)
    }
    event_constraints = {
        constraint.name
        for constraint in Event.__table__.constraints
        if isinstance(constraint, UniqueConstraint)
    }

    assert "uq_users_email" in user_constraints
    assert "uq_events_event_code" in event_constraints


def test_event_and_booking_business_constraints_exist():
    from app.models.event import Event
    from app.models.booking import Booking

    event_checks = {
        constraint.name
        for constraint in Event.__table__.constraints
        if isinstance(constraint, CheckConstraint)
    }
    booking_checks = {
        constraint.name
        for constraint in Booking.__table__.constraints
        if isinstance(constraint, CheckConstraint)
    }

    assert "ck_events_available_seats_nonnegative" in event_checks
    assert "ck_events_ticket_price_nonnegative" in event_checks
    assert "ck_bookings_tickets_positive" in booking_checks
    assert "ck_bookings_unit_price_nonnegative" in booking_checks
    assert "ck_bookings_total_price_nonnegative" in booking_checks
