from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core.security import create_access_token, hash_password
from app.db.session import get_db
from app.main import app
from app.models.event import Event
from app.models.user import User, UserRole


def create_admin_token(client, db_session, email="addseats-admin@example.com"):
    db_session.add(
        User(
            name="Add Seats Admin",
            email=email,
            password_hash=hash_password("AdminPassword123!"),
            role=UserRole.ADMIN,
        )
    )
    db_session.commit()
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "AdminPassword123!"},
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def create_customer_token(client, email="addseats-customer@example.com"):
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Add Seats Customer",
            "email": email,
            "password": "CustomerPassword123!",
        },
    )
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "CustomerPassword123!"},
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def create_event(
    db_session,
    event_code,
    *,
    available_seats=100,
    days_ahead=10,
    deleted_at=None,
):
    event = Event(
        event_code=event_code,
        name="Add Seats Event",
        venue="Hyderabad Convention Centre",
        category="Technology",
        date_time=datetime.now(timezone.utc) + timedelta(days=days_ahead),
        ticket_price=Decimal("250.00"),
        available_seats=available_seats,
        deleted_at=deleted_at,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def add_seats(client, token, event_id, additional_seats=50):
    return client.post(
        f"/api/v1/events/{event_id}/add-seats",
        json={"additional_seats": additional_seats},
        headers={"Authorization": f"Bearer {token}"},
    )


def test_admin_can_add_seats_and_response_shows_new_count(client, db_session):
    token = create_admin_token(client, db_session)
    event = create_event(db_session, "ADDSEATS001", available_seats=100)

    response = add_seats(client, token, event.id, additional_seats=50)

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == str(event.id)
    assert data["available_seats"] == 150


def test_add_seats_increments_existing_count_in_database(client, db_session):
    token = create_admin_token(client, db_session)
    event = create_event(db_session, "ADDSEATS002", available_seats=40)

    response = add_seats(client, token, event.id, additional_seats=15)

    assert response.status_code == 200
    db_session.refresh(event)
    assert event.available_seats == 55


def test_customer_cannot_add_seats(client, db_session):
    token = create_customer_token(client)
    event = create_event(db_session, "ADDSEATS003", available_seats=100)

    response = add_seats(client, token, event.id, additional_seats=50)

    assert response.status_code == 403
    db_session.refresh(event)
    assert event.available_seats == 100


def test_unauthenticated_user_cannot_add_seats(client, db_session):
    event = create_event(db_session, "ADDSEATS004", available_seats=100)

    response = client.post(
        f"/api/v1/events/{event.id}/add-seats",
        json={"additional_seats": 50},
    )

    assert response.status_code == 401
    db_session.refresh(event)
    assert event.available_seats == 100


def test_add_seats_rejects_zero(client, db_session):
    token = create_admin_token(client, db_session)
    event = create_event(db_session, "ADDSEATS005", available_seats=100)

    response = add_seats(client, token, event.id, additional_seats=0)

    assert response.status_code == 422
    db_session.refresh(event)
    assert event.available_seats == 100


def test_add_seats_rejects_negative(client, db_session):
    token = create_admin_token(client, db_session)
    event = create_event(db_session, "ADDSEATS006", available_seats=100)

    response = add_seats(client, token, event.id, additional_seats=-5)

    assert response.status_code == 422
    db_session.refresh(event)
    assert event.available_seats == 100


def test_add_seats_rejects_invalid_body(client, db_session):
    token = create_admin_token(client, db_session)
    event = create_event(db_session, "ADDSEATS007", available_seats=100)
    headers = {"Authorization": f"Bearer {token}"}

    missing = client.post(
        f"/api/v1/events/{event.id}/add-seats", json={}, headers=headers
    )
    not_a_number = client.post(
        f"/api/v1/events/{event.id}/add-seats",
        json={"additional_seats": "abc"},
        headers=headers,
    )
    float_value = client.post(
        f"/api/v1/events/{event.id}/add-seats",
        json={"additional_seats": 2.5},
        headers=headers,
    )

    assert missing.status_code == 422
    assert not_a_number.status_code == 422
    assert float_value.status_code == 422
    db_session.refresh(event)
    assert event.available_seats == 100


def test_add_seats_nonexistent_event_returns_404(client, db_session):
    token = create_admin_token(client, db_session)

    response = add_seats(client, token, uuid.UUID(int=0), 10)

    assert response.status_code == 404


def test_add_seats_to_deleted_event_returns_404(client, db_session):
    token = create_admin_token(client, db_session)
    event = create_event(
        db_session,
        "ADDSEATS008",
        available_seats=100,
        deleted_at=datetime.now(timezone.utc),
    )

    response = add_seats(client, token, event.id, additional_seats=50)

    assert response.status_code == 404
    db_session.refresh(event)
    assert event.available_seats == 100


def test_add_seats_after_booking_keeps_booked_seats_accounted(
    client, db_session
):
    """100 seats -> book 30 (70 left) -> add 50 -> 120 available."""
    admin_token = create_admin_token(client, db_session)
    customer_token = create_customer_token(client)
    event = create_event(db_session, "ADDSEATS009", available_seats=100)

    booked = client.post(
        f"/api/v1/events/{event.id}/book",
        json={"tickets": 30},
        headers={"Authorization": f"Bearer {customer_token}"},
    )
    assert booked.status_code == 201

    db_session.refresh(event)
    assert event.available_seats == 70

    response = add_seats(client, admin_token, event.id, additional_seats=50)

    assert response.status_code == 200
    assert response.json()["available_seats"] == 120
    db_session.refresh(event)
    assert event.available_seats == 120


def test_database_failure_leaves_no_partial_change(
    client, db_session, monkeypatch
):
    """If the commit fails, the seat increment must not persist.

    We force a real database failure by breaking the session's commit,
    then verify from a fresh read that available_seats is unchanged --
    not merely that the session attribute looks unchanged.
    """
    from sqlalchemy.exc import SQLAlchemyError

    token = create_admin_token(client, db_session)
    event = create_event(db_session, "ADDSEATS010", available_seats=100)

    def failing_commit():
        raise SQLAlchemyError("forced commit failure for test")

    monkeypatch.setattr(db_session, "commit", failing_commit)

    with pytest.raises(SQLAlchemyError):
        add_seats(client, token, event.id, additional_seats=50)

    monkeypatch.undo()
    db_session.rollback()
    db_session.expire_all()

    persisted = db_session.get(Event, event.id)
    assert persisted.available_seats == 100


# Concurrency integration test (real PostgreSQL, separate sessions).
# The shared db_session fixture wraps each test in one outer transaction
# (create_savepoint mode), which cannot observe true row-lock contention.
# This test uses its own engine-bound sessions with real commits and
# cleans up committed rows explicitly in `finally`. No mocks, no SQLite.


def test_concurrent_add_seats_do_not_lose_increments(standalone_engine):
    SessionMaker = sessionmaker(bind=standalone_engine, autoflush=False)
    admin_id = uuid.uuid4()
    event_id = uuid.uuid4()
    event_code = f"ADDCONC-{uuid.uuid4().hex[:8]}".upper()

    with SessionMaker() as setup:
        setup.add(
            User(
                id=admin_id,
                name="Concurrent Admin",
                email=f"addconc-{admin_id.hex[:8]}@example.com",
                password_hash=hash_password("AdminPassword123!"),
                role=UserRole.ADMIN,
            )
        )
        setup.add(
            Event(
                id=event_id,
                event_code=event_code,
                name="Concurrent Add Seats Event",
                venue="Hyderabad Convention Centre",
                category="Technology",
                date_time=datetime.now(timezone.utc) + timedelta(days=10),
                ticket_price=Decimal("100.00"),
                available_seats=10,
                deleted_at=None,
            )
        )
        setup.commit()
    try:
        token = create_access_token(
            data={"sub": str(admin_id), "role": "ADMIN"}
        )

        def override_get_db():
            db = SessionMaker()
            try:
                yield db
            finally:
                db.close()

        original_override = app.dependency_overrides.get(get_db)
        app.dependency_overrides[get_db] = override_get_db
        try:
            with TestClient(app) as thread_client:

                def attempt(_):
                    return thread_client.post(
                        f"/api/v1/events/{event_id}/add-seats",
                        json={"additional_seats": 25},
                        headers={
                            "Authorization": f"Bearer {token}"
                        },
                    )

                with ThreadPoolExecutor(max_workers=4) as pool:
                    responses = list(pool.map(attempt, range(4)))

            # 10 + 4 * 25 = 110; lost updates would show less.
            assert all(r.status_code == 200 for r in responses)
            seen = sorted(
                r.json()["available_seats"] for r in responses
            )
            assert seen == [35, 60, 85, 110]

            with SessionMaker() as verify:
                final_event = verify.get(Event, event_id)
                assert final_event.available_seats == 110
        finally:
            if original_override is None:
                app.dependency_overrides.pop(get_db, None)
            else:
                app.dependency_overrides[get_db] = original_override
    finally:
        with SessionMaker() as cleanup:
            cleanup.query(Event).filter(
                Event.id == event_id
            ).delete(synchronize_session=False)
            cleanup.query(User).filter(
                User.id == admin_id
            ).delete(synchronize_session=False)
            cleanup.commit()
