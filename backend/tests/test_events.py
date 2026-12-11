
from app.core.security import hash_password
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
