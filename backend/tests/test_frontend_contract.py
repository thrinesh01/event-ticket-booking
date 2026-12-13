"""Frontend <-> backend contract (integration) tests.

These tests replay the exact JSON shapes the React frontend sends
(services in frontend/src/services/*, types in frontend/src/types/api.ts):

- ticket_price as a JSON *number* (JS `Number(...)` in EventForm),
  not the Decimal strings the older backend unit tests use;
- date_time as `Date.toISOString()` output (UTC, trailing "Z");
- booking bodies containing only {"tickets": n};
- search query params exactly as ExploreEventsPage.buildParams builds
  them (min_price/max_price numbers, sort_by/sort_order strings).

They run against the real FastAPI app and the real PostgreSQL test
database via the shared `client`/`db_session` fixtures (savepoint
rollback isolation, so nothing is left behind). Response assertions
mirror the TypeScript interfaces so a contract drift on either side
fails here. Frontend-mocked UI tests live in frontend/src/__tests__/
and remain the right place for isolated UI behaviour; this file covers
the wire.
"""

import json
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.core.security import create_access_token, hash_password
from app.models.event import Event
from app.models.user import User, UserRole


def js_number(value):  # JS Number("19.99") -> JSON number -> Python float
    return json.loads(json.dumps(value))


def iso_z(days_ahead=30):
    """Date#toISOString() shape: '2030-06-15T10:00:00.000Z'."""
    dt = datetime.now(timezone.utc) + timedelta(days=days_ahead)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + "000Z"


def register_customer(client, email, password="CustomerPassword123!"):
    response = client.post(
        "/api/v1/auth/register",
        json={"name": "Contract Customer", "email": email, "password": password},
    )
    assert response.status_code == 201, response.text
    return response.json()


def login_token(client, email, password="CustomerPassword123!"):
    response = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["token_type"] == "bearer"
    return body["access_token"]


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


def make_admin(client, db_session, email):
    admin = User(
        name="Contract Admin",
        email=email,
        password_hash=hash_password("AdminPassword123!"),
        role=UserRole.ADMIN,
    )
    db_session.add(admin)
    db_session.commit()
    db_session.refresh(admin)
    return admin, login_token(client, email, "AdminPassword123!")


def browser_event_payload(event_code, **overrides):
    """EventCreatePayload as EventForm submits it (numbers, ISO-Z dates)."""
    payload = {
        "event_code": event_code,
        "name": "Contract Concert",
        "venue": "Contract Hall",
        "category": "Music",
        "date_time": iso_z(),
        "ticket_price": js_number(19.99),
        "available_seats": 10,
    }
    payload.update(overrides)
    return payload


EVENT_KEYS = {
    "id", "event_code", "name", "venue", "category", "date_time",
    "ticket_price", "available_seats", "created_at", "updated_at",
}

BOOKING_KEYS = {
    "id", "user_id", "event_id", "tickets", "unit_price", "total_price",
    "status", "booked_at", "cancelled_at", "event",
}


# ---------------------------------------------------------------------------
# A. Authentication contract
# ---------------------------------------------------------------------------

def test_register_login_me_round_trip_matches_frontend_types(client):
    email = "contract-auth-cycle@example.com"
    created = register_customer(client, email)
    assert set(created) == {"id", "name", "email", "role"}
    assert created["role"] == "CUSTOMER"  # TS UserRole union is stringly typed

    token = login_token(client, email)
    me = client.get("/api/v1/auth/me", headers=auth_headers(token))
    assert me.status_code == 200
    assert me.json()["id"] == created["id"]
    assert me.json()["email"] == email


def test_register_duplicate_email_conflict_body_matches_frontend_error_shape(client):
    email = "contract-auth-dup@example.com"
    register_customer(client, email)
    again = client.post(
        "/api/v1/auth/register",
        json={"name": "Contract Customer", "email": email,
              "password": "CustomerPassword123!"},
    )
    # errors.ts reads data.detail as a string.
    assert again.status_code == 409
    assert again.json()["detail"] == "Email is already registered"


def test_login_invalid_credentials_401_detail(client):
    register_customer(client, "contract-auth-bad@example.com")
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "contract-auth-bad@example.com",
              "password": "WrongPassword123!"},
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_me_without_token_and_with_expired_token_are_401(client):
    assert client.get("/api/v1/auth/me").status_code == 401

    expired = create_access_token(
        data={"sub": str(uuid.uuid4()), "role": "CUSTOMER"},
        expires_delta=timedelta(seconds=-1),
    )
    response = client.get("/api/v1/auth/me", headers=auth_headers(expired))
    assert response.status_code == 401
    assert response.json()["detail"] == "Could not validate credentials"

# ---------------------------------------------------------------------------
# E. Admin event management with browser-shaped payloads
# ---------------------------------------------------------------------------

def test_admin_create_event_with_js_number_price_and_iso_z_date(client, db_session):
    _, admin_token = make_admin(client, db_session, "contract-admin-create@example.com")

    response = client.post(
        "/api/v1/events",
        json=browser_event_payload("CONTRACT-CREATE-1"),
        headers=auth_headers(admin_token),
    )

    # The float 19.99 must survive as Decimal("19.99") and serialize back
    # as the string the TS EventItem.ticket_price: string expects.
    assert response.status_code == 201, response.text
    data = response.json()
    assert set(data) == EVENT_KEYS
    assert data["ticket_price"] == "19.99"
    assert data["date_time"].endswith("Z")
    assert data["available_seats"] == 10


def test_customer_cannot_create_event_403(client, db_session):
    register_customer(client, "contract-customer-create@example.com")
    token = login_token(client, "contract-customer-create@example.com")

    response = client.post(
        "/api/v1/events",
        json=browser_event_payload("CONTRACT-FORBIDDEN-1"),
        headers=auth_headers(token),
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Admin access required"


def test_admin_create_event_duplicate_code_409(client, db_session):
    _, admin_token = make_admin(client, db_session, "contract-admin-dup@example.com")
    headers = auth_headers(admin_token)

    first = client.post("/api/v1/events", json=browser_event_payload("CONTRACT-DUP-1"), headers=headers)
    assert first.status_code == 201
    second = client.post("/api/v1/events", json=browser_event_payload("CONTRACT-DUP-1"), headers=headers)
    assert second.status_code == 409
    assert second.json()["detail"] == "An event with this event code already exists"


def test_admin_create_event_invalid_data_422_detail_array_shape(client, db_session):
    _, admin_token = make_admin(client, db_session, "contract-admin-invalid@example.com")

    payload = browser_event_payload(
        "CONTRACT-INVALID-1",
        ticket_price=js_number(-5),          # schema ge=0 rejects
        date_time=iso_z(days_ahead=-1),      # past date rejected by validator
    )
    response = client.post("/api/v1/events", json=payload, headers=auth_headers(admin_token))

    # errors.ts joins data.detail[].msg for array details — lock that shape in.
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert isinstance(detail, list) and detail
    assert all("msg" in item and "loc" in item for item in detail)


def test_admin_update_event_put_partial_payload(client, db_session):
    _, admin_token = make_admin(client, db_session, "contract-admin-put@example.com")
    headers = auth_headers(admin_token)
    created = client.post(
        "/api/v1/events", json=browser_event_payload("CONTRACT-PUT-1"), headers=headers
    ).json()

    # EventForm edit payload: only the five updatable fields, all present.
    update = {
        "name": "Renamed Gala",
        "venue": "New Venue",
        "category": "Arts",
        "date_time": iso_z(days_ahead=45),
        "ticket_price": js_number(25.5),
    }
    response = client.put(f"/api/v1/events/{created['id']}", json=update, headers=headers)

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["name"] == "Renamed Gala"
    assert data["ticket_price"] == "25.50"  # Decimal serializes with 2dp
    assert data["event_code"] == "CONTRACT-PUT-1"  # not updatable via PUT
    assert data["available_seats"] == 10


def test_admin_add_seats_and_soft_delete_flow(client, db_session):
    _, admin_token = make_admin(client, db_session, "contract-admin-seats@example.com")
    headers = auth_headers(admin_token)
    created = client.post(
        "/api/v1/events", json=browser_event_payload("CONTRACT-SEATS-1"), headers=headers
    ).json()
    event_id = created["id"]

    register_customer(client, "contract-seats-customer@example.com")
    customer_token = login_token(client, "contract-seats-customer@example.com")

    # Customer is forbidden from add-seats.
    forbidden = client.post(
        f"/api/v1/events/{event_id}/add-seats",
        json={"additional_seats": 5},
        headers=auth_headers(customer_token),
    )
    assert forbidden.status_code == 403

    added = client.post(
        f"/api/v1/events/{event_id}/add-seats",
        json={"additional_seats": 5},
        headers=auth_headers(admin_token),
    )
    assert added.status_code == 200
    assert added.json()["available_seats"] == 15

    deleted = client.delete(f"/api/v1/events/{event_id}", headers=headers)
    assert deleted.status_code == 204

    # Soft-deleted: gone from detail and listing, rejects new bookings/seats.
    assert client.get(f"/api/v1/events/{event_id}", headers=headers).status_code == 404
    listing = client.get("/api/v1/events", headers=headers).json()
    assert all(e["id"] != event_id for e in listing)
    assert client.post(
        f"/api/v1/events/{event_id}/book", json={"tickets": 1},
        headers=auth_headers(customer_token),
    ).status_code == 422
    assert client.post(
        f"/api/v1/events/{event_id}/add-seats", json={"additional_seats": 1},
        headers=headers,
    ).status_code == 404



# ---------------------------------------------------------------------------
# B. Discovery: listing + search params exactly as the frontend sends them
# ---------------------------------------------------------------------------

def _seed_event(db_session, code, *, name, category, price, days_ahead=20, seats=50):
    event = Event(
        event_code=code, name=name, venue="Contract Hall", category=category,
        date_time=datetime.now(timezone.utc) + timedelta(days=days_ahead),
        ticket_price=Decimal(price), available_seats=seats,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def test_discovery_listing_search_and_detail_contract(client, db_session):
    register_customer(client, "contract-discovery@example.com")
    token = login_token(client, "contract-discovery@example.com")
    headers = auth_headers(token)

    cheap = _seed_event(db_session, "CONTRACT-DISC-CHEAP", name="Cheap Jazz Night",
                        category="Music", price="10.00")
    pricey = _seed_event(db_session, "CONTRACT-DISC-PRICEY", name="Gala Opera",
                         category="Arts", price="80.00")
    _seed_event(db_session, "CONTRACT-DISC-PAST", name="Past Jazz", category="Music",
                price="10.00", days_ahead=-2)

    # Listing (HomePage/AdminPage): upcoming only, EventItem shape.
    listing = client.get("/api/v1/events", headers=headers)
    assert listing.status_code == 200
    ids = [e["id"] for e in listing.json()]
    assert str(cheap.id) in ids and str(pricey.id) in ids
    assert all(set(e) == EVENT_KEYS for e in listing.json())

    # Search (ExploreEventsPage.buildParams): name + max_price as numbers.
    found = client.get(
        "/api/v1/events/search",
        params={"name": "jazz", "max_price": 50},
        headers=headers,
    )
    assert found.status_code == 200
    assert [e["event_code"] for e in found.json()] == ["CONTRACT-DISC-CHEAP"]

    # Category + price window + sort desc, exactly buildParams' output fields.
    filtered = client.get(
        "/api/v1/events/search",
        params={"category": "Arts", "min_price": 50, "max_price": 100,
                "sort_by": "ticket_price", "sort_order": "desc"},
        headers=headers,
    )
    assert [e["event_code"] for e in filtered.json()] == ["CONTRACT-DISC-PRICEY"]

    # Empty result set is a 200 [] (frontend renders EmptyState), not an error.
    empty = client.get("/api/v1/events/search", params={"name": "no-such-thing"}, headers=headers)
    assert empty.status_code == 200 and empty.json() == []

    # Detail: unknown ids are a string-detail 404 the frontend can render.
    assert client.get(f"/api/v1/events/{cheap.id}", headers=headers).status_code == 200
    missing = client.get(f"/api/v1/events/{uuid.uuid4()}", headers=headers)
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Event not found"

    # Discovery endpoints require auth (frontend guards routes show login).
    assert client.get("/api/v1/events").status_code == 401
    assert client.get("/api/v1/events/search").status_code == 401


def test_search_rejects_inverted_price_window_like_frontend_error_path(client, db_session):
    register_customer(client, "contract-search-422@example.com")
    headers = auth_headers(login_token(client, "contract-search-422@example.com"))

    response = client.get(
        "/api/v1/events/search",
        params={"min_price": 100, "max_price": 10},
        headers=headers,
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "Minimum price cannot exceed maximum price"



# ---------------------------------------------------------------------------
# C/D. Booking + cancellation through the frontend's exact calls
# ---------------------------------------------------------------------------

def test_booking_lifecycle_matches_frontend_types_and_seat_math(client, db_session):
    owner = register_customer(client, "contract-book-owner@example.com")
    token = login_token(client, "contract-book-owner@example.com")
    headers = auth_headers(token)
    event = _seed_event(db_session, "CONTRACT-BOOK-1", name="Bookable Gala",
                        category="Arts", price="19.99", seats=10)

    # EventDetailsPage submits ONLY { tickets }.
    created = client.post(f"/api/v1/events/{event.id}/book", json={"tickets": 2}, headers=headers)
    assert created.status_code == 201, created.text
    booking = created.json()
    assert set(booking) == BOOKING_KEYS            # TS Booking interface
    assert booking["user_id"] == owner["id"]       # from JWT, not the client
    assert booking["unit_price"] == "19.99"        # server-side snapshot (string)
    assert booking["total_price"] == "39.98"
    assert booking["status"] == "CONFIRMED"
    assert booking["cancelled_at"] is None
    assert booking["event"]["name"] == "Bookable Gala"  # nested EventSummary

    refreshed = client.get(f"/api/v1/events/{event.id}", headers=headers).json()
    assert refreshed["available_seats"] == 8

    # A spoofed price/user in the body is ignored (contract: never trusted).
    spoofed = client.post(
        f"/api/v1/events/{event.id}/book",
        json={"tickets": 1, "unit_price": "0.01", "total_price": "0.01",
              "user_id": str(uuid.uuid4())},
        headers=headers,
    )
    assert spoofed.status_code == 201
    assert spoofed.json()["unit_price"] == "19.99"
    assert spoofed.json()["user_id"] == owner["id"]

    # Booking history (MyBookingsPage): both bookings, snapshot prices intact.
    mine = client.get("/api/v1/bookings/me", headers=headers)
    assert mine.status_code == 200
    assert len(mine.json()) == 2
    assert all(b["unit_price"] == "19.99" for b in mine.json())

    # Schema-invalid quantity (0) -> 422 with the array detail errors.ts joins.
    zero = client.post(f"/api/v1/events/{event.id}/book", json={"tickets": 0}, headers=headers)
    assert zero.status_code == 422
    assert isinstance(zero.json()["detail"], list)

    # Oversell (business rule) -> 422 with a string detail the UI can show.
    oversell = client.post(f"/api/v1/events/{event.id}/book", json={"tickets": 99}, headers=headers)
    assert oversell.status_code == 422
    assert isinstance(oversell.json()["detail"], str)


def test_cancellation_contract_owner_only_and_seats_restored_once(client, db_session):
    register_customer(client, "contract-cancel-owner@example.com")
    owner_headers = auth_headers(login_token(client, "contract-cancel-owner@example.com"))
    register_customer(client, "contract-cancel-other@example.com")
    other_headers = auth_headers(login_token(client, "contract-cancel-other@example.com"))
    event = _seed_event(db_session, "CONTRACT-CANCEL-1", name="Cancellable Show",
                        category="Music", price="30.00", seats=5)

    booking = client.post(
        f"/api/v1/events/{event.id}/book", json={"tickets": 2}, headers=owner_headers
    ).json()
    booking_id = booking["id"]

    # Another customer: 403 with the ownership detail the UI surfaces.
    intruder = client.post(f"/api/v1/bookings/{booking_id}/cancel", headers=other_headers)
    assert intruder.status_code == 403

    cancelled = client.post(f"/api/v1/bookings/{booking_id}/cancel", headers=owner_headers)
    assert cancelled.status_code == 200
    body = cancelled.json()
    assert body["status"] == "CANCELLED"
    assert body["cancelled_at"] is not None

    # Seats restored exactly once: re-cancel is rejected, count stays put.
    again = client.post(f"/api/v1/bookings/{booking_id}/cancel", headers=owner_headers)
    assert again.status_code == 422
    after = client.get(f"/api/v1/events/{event.id}", headers=owner_headers).json()
    assert after["available_seats"] == 5

    # History reflects the cancellation.
    mine = client.get("/api/v1/bookings/me", headers=owner_headers).json()
    assert mine[0]["status"] == "CANCELLED"
    assert mine[0]["cancelled_at"] is not None


def test_full_frontend_customer_journey_end_to_end(client, db_session):
    """Register -> login -> me -> discover -> book -> history -> cancel.

    Mirrors the real UI flow with the exact calls its services make.
    """
    _, admin_token = make_admin(client, db_session, "contract-journey-admin@example.com")
    created_event = client.post(
        "/api/v1/events",
        json=browser_event_payload("CONTRACT-JOURNEY-1", available_seats=4),
        headers=auth_headers(admin_token),
    ).json()

    customer = register_customer(client, "contract-journey-customer@example.com")
    assert customer["role"] == "CUSTOMER"
    headers = auth_headers(login_token(client, "contract-journey-customer@example.com"))
    assert client.get("/api/v1/auth/me", headers=headers).json()["id"] == customer["id"]

    listing = client.get("/api/v1/events", headers=headers).json()
    assert any(e["id"] == created_event["id"] for e in listing)

    detail = client.get(f"/api/v1/events/{created_event['id']}", headers=headers).json()
    assert detail["available_seats"] == 4

    booked = client.post(
        f"/api/v1/events/{created_event['id']}/book", json={"tickets": 3}, headers=headers
    )
    assert booked.status_code == 201
    assert booked.json()["total_price"] == "59.97"  # 3 x 19.99, server-computed

    mine = client.get("/api/v1/bookings/me", headers=headers).json()
    assert len(mine) == 1 and mine[0]["event"]["event_code"] == "CONTRACT-JOURNEY-1"

    cancelled = client.post(f"/api/v1/bookings/{booked.json()['id']}/cancel", headers=headers)
    assert cancelled.json()["status"] == "CANCELLED"
    final = client.get(f"/api/v1/events/{created_event['id']}", headers=headers).json()
    assert final["available_seats"] == 4

