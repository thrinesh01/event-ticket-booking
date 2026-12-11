from datetime import datetime, timedelta, timezone

from app.core.security import hash_password
from app.models.event import Event
from app.models.user import User, UserRole

def create_admin_token(client, db_session):
    admin = User(
        name="Event Admin",
        email="event-admin@example.com",
        password_hash=hash_password("AdminPassword123!"),
        role=UserRole.ADMIN,
    )
    db_session.add(admin)
    db_session.commit()

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "event-admin@example.com",
            "password": "AdminPassword123!",
        },
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def create_customer_token(client):
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Event Customer",
            "email": "event-customer@example.com",
            "password": "CustomerPassword123!",
        },
    )

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "event-customer@example.com",
            "password": "CustomerPassword123!",
        },
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def valid_event_payload():
    return {
        "event_code": "EVT-001",
        "name": "Python Conference",
        "venue": "Hyderabad Convention Centre",
        "category": "Technology",
        "date_time": "2030-06-15T10:00:00+05:30",
        "ticket_price": "250.00",
        "available_seats": 100,
    }


def test_unauthenticated_user_cannot_create_event(client):
    response = client.post(
        "/api/v1/events",
        json=valid_event_payload(),
    )

    assert response.status_code == 401


def test_customer_cannot_create_event(client):
    token = create_customer_token(client)

    response = client.post(
        "/api/v1/events",
        json=valid_event_payload(),
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 403


def test_admin_can_create_event(client, db_session):
    token = create_admin_token(client, db_session)

    response = client.post(
        "/api/v1/events",
        json=valid_event_payload(),
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 201
    data = response.json()
    assert data["event_code"] == "EVT-001"
    assert data["name"] == "Python Conference"
    assert data["venue"] == "Hyderabad Convention Centre"
    assert data["category"] == "Technology"
    assert data["available_seats"] == 100
    assert float(data["ticket_price"]) == 250.00


def test_admin_cannot_create_duplicate_event_code(client, db_session):
    token = create_admin_token(client, db_session)
    headers = {"Authorization": f"Bearer {token}"}
    payload = valid_event_payload()

    first_response = client.post(
        "/api/v1/events",
        json=payload,
        headers=headers,
    )
    second_response = client.post(
        "/api/v1/events",
        json=payload,
        headers=headers,
    )

    assert first_response.status_code == 201
    assert second_response.status_code == 409


def test_admin_cannot_create_event_with_negative_price(client, db_session):
    token = create_admin_token(client, db_session)
    payload = valid_event_payload()
    payload["ticket_price"] = "-10.00"

    response = client.post(
        "/api/v1/events",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422


def test_admin_cannot_create_event_with_negative_seats(client, db_session):
    token = create_admin_token(client, db_session)
    payload = valid_event_payload()
    payload["available_seats"] = -5

    response = client.post(
        "/api/v1/events",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422


def test_admin_cannot_create_event_in_the_past(client, db_session):
    token = create_admin_token(client, db_session)
    payload = valid_event_payload()
    payload["date_time"] = "2020-01-01T10:00:00+05:30"

    response = client.post(
        "/api/v1/events",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422


def create_event_in_db(db_session, event_code, date_time, deleted_at=None):
    event = Event(
        event_code=event_code,
        name=f"Event {event_code}",
        venue="Hyderabad Convention Centre",
        category="Technology",
        date_time=date_time,
        ticket_price=250.00,
        available_seats=100,
        deleted_at=deleted_at,
    )
    db_session.add(event)
    db_session.commit()
    return event


def test_unauthenticated_user_cannot_list_events(client):
    response = client.get("/api/v1/events")

    assert response.status_code == 401


def test_customer_can_list_upcoming_events(client, db_session):
    token = create_customer_token(client)

    upcoming_date = datetime.now(timezone.utc) + timedelta(days=10)
    create_event_in_db(db_session, "EVT-LIST-001", upcoming_date)

    response = client.get(
        "/api/v1/events",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["event_code"] == "EVT-LIST-001"


def test_admin_can_list_upcoming_events(client, db_session):
    token = create_admin_token(client, db_session)

    upcoming_date = datetime.now(timezone.utc) + timedelta(days=10)
    create_event_in_db(db_session, "EVT-LIST-002", upcoming_date)

    response = client.get(
        "/api/v1/events",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["event_code"] == "EVT-LIST-002"


def test_event_listing_excludes_past_and_deleted_events(client, db_session):
    token = create_customer_token(client)

    now = datetime.now(timezone.utc)

    create_event_in_db(
        db_session,
        "EVT-UPCOMING",
        now + timedelta(days=10),
    )
    create_event_in_db(
        db_session,
        "EVT-PAST",
        now - timedelta(days=10),
    )
    create_event_in_db(
        db_session,
        "EVT-DELETED",
        now + timedelta(days=20),
        deleted_at=now,
    )

    response = client.get(
        "/api/v1/events",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()

    event_codes = [event["event_code"] for event in data]

    assert "EVT-UPCOMING" in event_codes
    assert "EVT-PAST" not in event_codes
    assert "EVT-DELETED" not in event_codes
