from datetime import datetime, timedelta, timezone
from decimal import Decimal
from app.models.booking import Booking, BookingStatus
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



def create_event_in_db(
    db_session,
    event_code,
    date_time,
    deleted_at=None,
    name=None,
    venue="Hyderabad Convention Centre",
    category="Technology",
    ticket_price=250.00,
):
    event = Event(
        event_code=event_code,
        name=name or f"Event {event_code}",
        venue=venue,
        category=category,
        date_time=date_time,
        ticket_price=ticket_price,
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
    event_codes = [event["event_code"] for event in data]
    assert "EVT-LIST-001" in event_codes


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
    event_codes = [event["event_code"] for event in data]
    assert "EVT-LIST-002" in event_codes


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

def test_customer_can_search_events_by_name(client, db_session):
    customer_token = create_customer_token(client)
    from datetime import datetime, timedelta, timezone

    create_event_in_db(
        db_session,
        "SEARCH001",
        datetime.now(timezone.utc) + timedelta(days=5),
        name="Python Developer Conference",
    )
    create_event_in_db(
        db_session,
        "SEARCH002",
        datetime.now(timezone.utc) + timedelta(days=6),
        name="Music Festival",
    )

    response = client.get(
        "/api/v1/events/search?name=python",
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["event_code"] == "SEARCH001"


def test_customer_can_search_events_by_venue(client, db_session):
    customer_token = create_customer_token(client)
    from datetime import datetime, timedelta, timezone

    create_event_in_db(
        db_session,
        "SEARCH003",
        datetime.now(timezone.utc) + timedelta(days=5),
        name="Unique Venue Search Event",
        venue="Hyderabad Convention Centre",
    )
    create_event_in_db(
        db_session,
        "SEARCH004",
        datetime.now(timezone.utc) + timedelta(days=6),
        name="Unique Venue Search Event",
        venue="Warangal Auditorium",
    )

    response = client.get(
        "/api/v1/events/search?venue=hyderabad&name=Unique Venue Search Event",
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["event_code"] == "SEARCH003"


def test_customer_can_search_events_by_category(client, db_session):
    customer_token = create_customer_token(client)
    from datetime import datetime, timedelta, timezone

    create_event_in_db(
        db_session,
        "SEARCH005",
        datetime.now(timezone.utc) + timedelta(days=5),
        name="Unique Category Search Event",
        category="Technology",
    )
    create_event_in_db(
        db_session,
        "SEARCH006",
        datetime.now(timezone.utc) + timedelta(days=6),
        name="Unique Category Search Event",
        category="Music",
    )

    response = client.get(
        "/api/v1/events/search?category=Technology&name=Unique Category Search Event",
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["event_code"] == "SEARCH005"


def test_customer_can_search_events_by_price_range(client, db_session):
    customer_token = create_customer_token(client)
    from datetime import datetime, timedelta, timezone

    create_event_in_db(
        db_session,
        "SEARCH007",
        datetime.now(timezone.utc) + timedelta(days=5),
        name="Unique Price Search Event",
        ticket_price=100.00,
    )
    create_event_in_db(
        db_session,
        "SEARCH008",
        datetime.now(timezone.utc) + timedelta(days=6),
        name="Unique Price Search Event",
        ticket_price=500.00,
    )

    response = client.get(
        "/api/v1/events/search?min_price=100&max_price=200&name=Unique Price Search Event",
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["event_code"] == "SEARCH007"


def test_unauthenticated_user_cannot_search_events(client):
    response = client.get("/api/v1/events/search?name=python")

    assert response.status_code == 401


def test_search_rejects_invalid_price_range(client):
    customer_token = create_customer_token(client)
    response = client.get(
        "/api/v1/events/search?min_price=500&max_price=100",
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 422

def test_unauthenticated_user_cannot_update_event(client, db_session):
    event = create_event_in_db(
        db_session,
        "UPDATE001",
        datetime.now(timezone.utc) + timedelta(days=5),
    )

    response = client.put(
        f"/api/v1/events/{event.id}",
        json={"name": "Updated Event"},
    )

    assert response.status_code == 401


def test_customer_cannot_update_event(client, db_session):
    customer_token = create_customer_token(client)
    event = create_event_in_db(
        db_session,
        "UPDATE002",
        datetime.now(timezone.utc) + timedelta(days=5),
    )

    response = client.put(
        f"/api/v1/events/{event.id}",
        json={"name": "Updated Event"},
        headers={"Authorization": f"Bearer {customer_token}"},
    )

    assert response.status_code == 403


def test_admin_can_update_event(client, db_session):
    admin_token = create_admin_token(client, db_session)
    event = create_event_in_db(
        db_session,
        "UPDATE003",
        datetime.now(timezone.utc) + timedelta(days=5),
    )

    response = client.put(
        f"/api/v1/events/{event.id}",
        json={"name": "Updated Event"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    assert response.json()["name"] == "Updated Event"


def test_admin_cannot_update_nonexistent_event(client, db_session):
    admin_token = create_admin_token(client, db_session)

    response = client.put(
        "/api/v1/events/00000000-0000-0000-0000-000000000000",
        json={"name": "Updated Event"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


def test_admin_cannot_submit_empty_event_update(client, db_session):
    admin_token = create_admin_token(client, db_session)
    event = create_event_in_db(
        db_session,
        "UPDATE004",
        datetime.now(timezone.utc) + timedelta(days=5),
    )

    response = client.put(
        f"/api/v1/events/{event.id}",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


def test_event_update_preserves_available_seats(client, db_session):
    admin_token = create_admin_token(client, db_session)
    event = create_event_in_db(
        db_session,
        "UPDATE005",
        datetime.now(timezone.utc) + timedelta(days=5),
    )
    original_seats = event.available_seats

    response = client.put(
        f"/api/v1/events/{event.id}",
        json={"name": "Updated Event"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    assert response.json()["available_seats"] == original_seats


def test_event_update_rejects_past_date(client, db_session):
    admin_token = create_admin_token(client, db_session)
    event = create_event_in_db(
        db_session,
        "UPDATE006",
        datetime.now(timezone.utc) + timedelta(days=5),
    )

    response = client.put(
        f"/api/v1/events/{event.id}",
        json={
            "date_time": (
                datetime.now(timezone.utc) - timedelta(days=1)
            ).isoformat()
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


def test_updating_event_price_preserves_historical_booking_price(
    client, db_session
):
    admin_token = create_admin_token(client, db_session)

    event = create_event_in_db(
        db_session,
        "UPDATE007",
        datetime.now(timezone.utc) + timedelta(days=5),
        ticket_price=500.00,
    )



    # Use the registered customer from the existing test helper.
    from app.models.user import User

    customer = db_session.query(User).order_by(User.created_at.desc()).first()

    booking = Booking(
        user_id=customer.id,
        event_id=event.id,
        tickets=2,
        unit_price=500.00,
        total_price=1000.00,
        status=BookingStatus.CONFIRMED,
    )
    db_session.add(booking)
    db_session.commit()

    response = client.put(
        f"/api/v1/events/{event.id}",
        json={"ticket_price": 700.00},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    db_session.refresh(booking)

    assert response.status_code == 200
    assert float(response.json()["ticket_price"]) == 700.00
    assert float(booking.unit_price) == 500.00
    assert float(booking.total_price) == 1000.00
def test_admin_can_soft_delete_event(client, db_session):
    admin_token = create_admin_token(client, db_session)

    event = create_event_in_db(
        db_session,
        "DELETE001",
        datetime.now(timezone.utc) + timedelta(days=5),
    )

    response = client.delete(
        f"/api/v1/events/{event.id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    db_session.refresh(event)

    assert response.status_code == 204
    assert event.deleted_at is not None

def test_deleting_nonexistent_event_returns_404(client, db_session):
    admin_token = create_admin_token(client, db_session)

    response = client.delete(
        "/api/v1/events/00000000-0000-0000-0000-000000000000",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


def test_deleting_already_deleted_event_returns_404(client, db_session):
    admin_token = create_admin_token(client, db_session)

    event = create_event_in_db(
        db_session,
        "DELETE002",
        datetime.now(timezone.utc) + timedelta(days=5),
    )

    first_response = client.delete(
        f"/api/v1/events/{event.id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    second_response = client.delete(
        f"/api/v1/events/{event.id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert first_response.status_code == 204
    assert second_response.status_code == 404


def test_search_events_supports_date_range_and_pagination(client, db_session):
    token = create_customer_token(client)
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
    token = create_customer_token(client)
    now = datetime.now(timezone.utc)

    expensive = create_event_in_db(
        db_session, "SORT001", now + timedelta(days=2),
        name="Sortable Price Event", category="SortablePrice",
    )
    cheap = create_event_in_db(
        db_session, "SORT002", now + timedelta(days=3),
        name="Sortable Price Event", category="SortablePrice",
    )

    expensive.ticket_price = Decimal("500")
    cheap.ticket_price = Decimal("100")
    db_session.commit()

    response = client.get(
        "/api/v1/events/search",
        params={
            "name": "Sortable Price Event",
            "sort_by": "ticket_price",
            "sort_order": "asc",
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 2
    assert response.json()[0]["event_code"] == cheap.event_code
    assert response.json()[1]["event_code"] == expensive.event_code


def test_search_events_supports_descending_sorting(client, db_session):
    token = create_customer_token(client)
    now = datetime.now(timezone.utc)

    earlier = create_event_in_db(
        db_session, "DESC001", now + timedelta(days=2),
        name="Sortable Desc Event", category="SortableDesc",
    )
    later = create_event_in_db(
        db_session, "DESC002", now + timedelta(days=4),
        name="Sortable Desc Event", category="SortableDesc",
    )

    response = client.get(
        "/api/v1/events/search",
        params={"name": "Sortable Desc Event", "sort_order": "desc"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert len(response.json()) == 2
    assert response.json()[0]["event_code"] == later.event_code
    assert response.json()[1]["event_code"] == earlier.event_code


def test_search_events_rejects_invalid_date_range(client, db_session):
    token = create_customer_token(client)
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
    token = create_customer_token(client)

    response = client.get(
        "/api/v1/events/search",
        params={"sort_by": "invalid_field"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422


def test_search_events_rejects_invalid_sort_order(client, db_session):
    token = create_customer_token(client)

    response = client.get(
        "/api/v1/events/search",
        params={"sort_order": "invalid"},
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422
