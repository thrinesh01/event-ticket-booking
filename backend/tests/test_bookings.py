from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid

from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core.security import create_access_token, hash_password
from app.db.session import get_db
from app.main import app
from app.models.booking import Booking, BookingStatus
from app.models.event import Event
from app.models.user import User


def create_customer(client, db_session, email):
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Booking Customer",
            "email": email,
            "password": "CustomerPassword123!",
        },
    )
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "CustomerPassword123!"},
    )
    assert response.status_code == 200
    token = response.json()["access_token"]
    customer = db_session.query(User).filter(User.email == email).one()
    return token, customer


def create_event(
    db_session,
    event_code,
    *,
    name="Bookable Event",
    venue="Hyderabad Convention Centre",
    category="Technology",
    days_ahead=10,
    ticket_price="500.00",
    available_seats=100,
    deleted_at=None,
):
    event = Event(
        event_code=event_code,
        name=name,
        venue=venue,
        category=category,
        date_time=datetime.now(timezone.utc) + timedelta(days=days_ahead),
        ticket_price=Decimal(ticket_price),
        available_seats=available_seats,
        deleted_at=deleted_at,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event


def book(client, token, event_id, tickets=2):
    return client.post(
        f"/api/v1/events/{event_id}/book",
        json={"tickets": tickets},
        headers={"Authorization": f"Bearer {token}"},
    )


def test_customer_can_book_tickets(client, db_session):
    token, customer = create_customer(
        client, db_session, "book-ok@example.com"
    )
    event = create_event(db_session, "BK-OK-001", available_seats=10)

    response = book(client, token, event.id, tickets=3)

    assert response.status_code == 201
    data = response.json()
    assert data["user_id"] == str(customer.id)
    assert data["event_id"] == str(event.id)
    assert data["tickets"] == 3
    assert float(data["unit_price"]) == 500.00
    assert float(data["total_price"]) == 1500.00
    assert data["status"] == "CONFIRMED"

    db_session.refresh(event)
    assert event.available_seats == 7


def test_unauthenticated_user_cannot_book(client, db_session):
    event = create_event(db_session, "BK-UNAUTH-001")

    response = client.post(
        f"/api/v1/events/{event.id}/book", json={"tickets": 1}
    )

    assert response.status_code == 401


def test_customer_supplied_user_id_and_price_are_ignored(
    client, db_session
):
    """user_id always comes from the JWT; unit_price from the Event row."""
    token, customer = create_customer(
        client, db_session, "book-spoof@example.com"
    )
    event = create_event(
        db_session, "BK-SPOOF-001", ticket_price="250.00"
    )

    response = client.post(
        f"/api/v1/events/{event.id}/book",
        json={
            "tickets": 2,
            "user_id": str(uuid.uuid4()),
            "unit_price": "1.00",
            "ticket_price": "1.00",
            "total_price": "2.00",
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 201
    data = response.json()
    assert data["user_id"] == str(customer.id)
    assert float(data["unit_price"]) == 250.00
    assert float(data["total_price"]) == 500.00



def test_booking_rejects_zero_or_negative_tickets(client, db_session):
    token, _ = create_customer(client, db_session, "book-qty@example.com")
    event = create_event(db_session, "BK-QTY-001")

    assert book(client, token, event.id, tickets=0).status_code == 422
    assert book(client, token, event.id, tickets=-3).status_code == 422


def test_booking_rejects_more_tickets_than_available(
    client, db_session
):
    token, _ = create_customer(
        client, db_session, "book-seats@example.com"
    )
    event = create_event(db_session, "BK-SEATS-001", available_seats=2)

    response = book(client, token, event.id, tickets=5)

    assert response.status_code == 422
    db_session.refresh(event)
    assert event.available_seats == 2
    assert (
        db_session.query(Booking)
        .filter_by(event_id=event.id)
        .count()
        == 0
    )


def test_booking_rejects_past_event(client, db_session):
    token, _ = create_customer(client, db_session, "book-past@example.com")
    event = create_event(db_session, "BK-PAST-001", days_ahead=-1)

    response = book(client, token, event.id, tickets=1)

    assert response.status_code == 422


def test_booking_rejects_deleted_event(client, db_session):
    token, _ = create_customer(
        client, db_session, "book-deleted@example.com"
    )
    event = create_event(
        db_session,
        "BK-DELETED-001",
        deleted_at=datetime.now(timezone.utc),
    )

    response = book(client, token, event.id, tickets=1)

    assert response.status_code == 422


def test_booking_nonexistent_event_returns_404(client, db_session):
    token, _ = create_customer(
        client, db_session, "book-nonexistent@example.com"
    )

    response = book(client, token, uuid.UUID(int=0), tickets=1)

    assert response.status_code == 404


def test_booking_uses_price_at_booking_time_snapshot(
    client, db_session
):
    """Booking keeps the price at booking time even after price changes."""
    token, _ = create_customer(
        client, db_session, "book-price@example.com"
    )
    event = create_event(
        db_session, "BK-PRICE-001", ticket_price="500.00"
    )

    response = book(client, token, event.id, tickets=2)
    assert response.status_code == 201
    booking_id = response.json()["id"]

    event.ticket_price = Decimal("700.00")
    db_session.commit()

    booking = db_session.get(Booking, uuid.UUID(booking_id))
    assert booking is not None
    assert float(booking.unit_price) == 500.00
    assert float(booking.total_price) == 1000.00


def test_failed_booking_rolls_back_seat_decrement(client, db_session):
    """Failed validation persists neither booking nor seat change."""
    token, _ = create_customer(
        client, db_session, "book-rollback@example.com"
    )
    event = create_event(
        db_session, "BK-ROLLBACK-001", available_seats=3
    )

    response = book(client, token, event.id, tickets=4)

    assert response.status_code == 422
    db_session.refresh(event)
    assert event.available_seats == 3
    assert (
        db_session.query(Booking)
        .filter_by(event_id=event.id)
        .count()
        == 0
    )


def test_my_bookings_returns_only_own_bookings(client, db_session):
    token_a, customer_a = create_customer(
        client, db_session, "book-owner-a@example.com"
    )
    token_b, _ = create_customer(
        client, db_session, "book-owner-b@example.com"
    )
    event = create_event(db_session, "BK-MINE-001")

    assert book(client, token_a, event.id, tickets=1).status_code == 201
    assert book(client, token_b, event.id, tickets=2).status_code == 201

    response = client.get(
        "/api/v1/bookings/me",
        headers={"Authorization": f"Bearer {token_a}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["user_id"] == str(customer_a.id)
    assert data[0]["tickets"] == 1


def test_my_bookings_requires_authentication(client):
    response = client.get("/api/v1/bookings/me")

    assert response.status_code == 401


def test_my_bookings_preserves_history_for_deleted_event(
    client, db_session
):
    """Soft-deleted event details stay visible via booking history."""
    token, _ = create_customer(
        client, db_session, "book-history@example.com"
    )
    event = create_event(db_session, "BK-HISTORY-001")

    assert book(client, token, event.id, tickets=2).status_code == 201

    event.deleted_at = datetime.now(timezone.utc)
    db_session.commit()

    response = client.get(
        "/api/v1/bookings/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["event_id"] == str(event.id)
    assert data[0]["event"]["name"] == "Bookable Event"
    assert data[0]["event"]["event_code"] == "BK-HISTORY-001"


def test_owner_can_cancel_booking_and_seats_restored(
    client, db_session
):
    token, _ = create_customer(
        client, db_session, "book-cancel@example.com"
    )
    event = create_event(db_session, "BK-CANCEL-001", available_seats=10)

    created = book(client, token, event.id, tickets=4)
    assert created.status_code == 201
    booking_id = created.json()["id"]

    db_session.refresh(event)
    assert event.available_seats == 6

    response = client.post(
        f"/api/v1/bookings/{booking_id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "CANCELLED"
    assert response.json()["cancelled_at"] is not None

    db_session.refresh(event)
    assert event.available_seats == 10


def test_double_cancellation_rejected_and_seats_not_restored_twice(
    client, db_session
):
    token, _ = create_customer(
        client, db_session, "book-double@example.com"
    )
    event = create_event(db_session, "BK-DOUBLE-001", available_seats=10)

    created = book(client, token, event.id, tickets=3)
    booking_id = created.json()["id"]

    first = client.post(
        f"/api/v1/bookings/{booking_id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert first.status_code == 200

    db_session.refresh(event)
    assert event.available_seats == 10

    second = client.post(
        f"/api/v1/bookings/{booking_id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert second.status_code in (400, 409, 422)

    db_session.refresh(event)
    assert event.available_seats == 10


def test_other_customer_cannot_cancel_someone_elses_booking(
    client, db_session
):
    token_a, _ = create_customer(
        client, db_session, "book-other-a@example.com"
    )
    token_b, _ = create_customer(
        client, db_session, "book-other-b@example.com"
    )
    event = create_event(db_session, "BK-OTHER-001", available_seats=10)

    created = book(client, token_a, event.id, tickets=2)
    booking_id = created.json()["id"]

    response = client.post(
        f"/api/v1/bookings/{booking_id}/cancel",
        headers={"Authorization": f"Bearer {token_b}"},
    )

    assert response.status_code == 403

    booking = db_session.get(Booking, uuid.UUID(booking_id))
    assert booking.status == BookingStatus.CONFIRMED
    db_session.refresh(event)
    assert event.available_seats == 8


def test_cancellation_rejected_after_event_started(client, db_session):
    token, _ = create_customer(
        client, db_session, "book-late@example.com"
    )
    event = create_event(db_session, "BK-LATE-001", available_seats=10)

    created = book(client, token, event.id, tickets=2)
    booking_id = created.json()["id"]

    event.date_time = datetime.now(timezone.utc) - timedelta(hours=1)
    db_session.commit()

    response = client.post(
        f"/api/v1/bookings/{booking_id}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 422

    booking = db_session.get(Booking, uuid.UUID(booking_id))
    assert booking.status == BookingStatus.CONFIRMED
    db_session.refresh(event)
    assert event.available_seats == 8


def test_cancel_nonexistent_booking_returns_404(client, db_session):
    token, _ = create_customer(
        client, db_session, "book-cancel404@example.com"
    )

    response = client.post(
        f"/api/v1/bookings/{uuid.UUID(int=0)}/cancel",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 404


def test_unauthenticated_user_cannot_cancel(client, db_session):
    token, _ = create_customer(
        client, db_session, "book-cancelunauth@example.com"
    )
    event = create_event(db_session, "BK-CANCELUNAUTH-001")

    created = book(client, token, event.id, tickets=1)
    booking_id = created.json()["id"]

    response = client.post(f"/api/v1/bookings/{booking_id}/cancel")

    assert response.status_code == 401


# Concurrency integration test (real PostgreSQL, separate sessions).
# The shared db_session fixture wraps each test in one outer transaction
# (create_savepoint mode), which cannot observe true row-lock contention.
# This test uses its own engine-bound sessions with real commits and
# cleans up committed rows explicitly in `finally`. No mocks, no SQLite.


def test_concurrent_bookings_cannot_overbook(standalone_engine):
    SessionMaker = sessionmaker(bind=standalone_engine, autoflush=False)
    user_ids = [uuid.uuid4(), uuid.uuid4()]
    event_id = uuid.uuid4()
    event_code = f"BK-CONC-{uuid.uuid4().hex[:8]}".upper()

    with SessionMaker() as setup:
        for uid in user_ids:
            setup.add(
                User(
                    id=uid,
                    name="Concurrent Customer",
                    email=f"conc-{uid.hex[:8]}@example.com",
                    password_hash=hash_password("CustomerPassword123!"),
                    role="CUSTOMER",
                )
            )
        setup.add(
            Event(
                id=event_id,
                event_code=event_code,
                name="Concurrent Event",
                venue="Hyderabad Convention Centre",
                category="Technology",
                date_time=datetime.now(timezone.utc) + timedelta(days=10),
                ticket_price=Decimal("100.00"),
                available_seats=3,
                deleted_at=None,
            )
        )
        setup.commit()
    try:
        tokens = {
            uid: create_access_token(
                data={"sub": str(uid), "role": "CUSTOMER"}
            )
            for uid in user_ids
        }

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

                def attempt(uid):
                    return thread_client.post(
                        f"/api/v1/events/{event_id}/book",
                        json={"tickets": 2},
                        headers={
                            "Authorization": f"Bearer {tokens[uid]}"
                        },
                    )

                attempts = user_ids * 2  # 4 requests, 3 seats, 2 each
                with ThreadPoolExecutor(max_workers=4) as pool:
                    responses = list(pool.map(attempt, attempts))

            statuses = sorted(r.status_code for r in responses)
            # Exactly one 2-ticket request can succeed (3 seats total);
            # the rest must be rejected (never 500), seats never negative.
            assert statuses.count(201) == 1
            assert all(s in (201, 400, 409, 422) for s in statuses)

            with SessionMaker() as verify:
                final_event = verify.get(Event, event_id)
                assert final_event.available_seats == 1
                confirmed = (
                    verify.query(Booking)
                    .filter(
                        Booking.event_id == event_id,
                        Booking.status == BookingStatus.CONFIRMED,
                    )
                    .count()
                )
                assert confirmed == 1
        finally:
            if original_override is None:
                app.dependency_overrides.pop(get_db, None)
            else:
                app.dependency_overrides[get_db] = original_override
    finally:
        with SessionMaker() as cleanup:
            cleanup.query(Booking).filter(
                Booking.event_id == event_id
            ).delete(synchronize_session=False)
            cleanup.query(Event).filter(
                Event.id == event_id
            ).delete(synchronize_session=False)
            cleanup.query(User).filter(
                User.id.in_(user_ids)
            ).delete(synchronize_session=False)
            cleanup.commit()


def test_concurrent_cancel_and_book_is_serializable(standalone_engine):
    """Cancel (restoring 1 seat) races a new 1-ticket booking.

    Both operations lock the same Event row FOR UPDATE, so the result
    must equal one of two serial executions:
    - book first: 422 (no seats), cancel succeeds -> 1 seat, booking2 absent
    - cancel first: 200, then book succeeds -> 0 seats, booking2 CONFIRMED
    """
    SessionMaker = sessionmaker(bind=standalone_engine, autoflush=False)
    owner_id, buyer_id = uuid.uuid4(), uuid.uuid4()
    event_id, existing_booking_id = uuid.uuid4(), uuid.uuid4()
    event_code = f"BK-RACE-{uuid.uuid4().hex[:8]}".upper()

    with SessionMaker() as setup:
        for uid in (owner_id, buyer_id):
            setup.add(User(
                id=uid, name="Race Customer",
                email=f"race-{uid.hex[:8]}@example.com",
                password_hash=hash_password("CustomerPassword123!"),
                role="CUSTOMER",
            ))
        setup.add(Event(
            id=event_id, event_code=event_code, name="Race Event",
            venue="Hyderabad Convention Centre", category="Technology",
            date_time=datetime.now(timezone.utc) + timedelta(days=10),
            ticket_price=Decimal("100.00"), available_seats=0,
            deleted_at=None,
        ))
        setup.add(Booking(
            id=existing_booking_id, user_id=owner_id, event_id=event_id,
            tickets=1, unit_price=Decimal("100.00"),
            total_price=Decimal("100.00"), status=BookingStatus.CONFIRMED,
        ))
        setup.commit()
    try:
        tokens = {
            uid: create_access_token(
                data={"sub": str(uid), "role": "CUSTOMER"})
            for uid in (owner_id, buyer_id)
        }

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
                barrier = Barrier(2)

                def do_cancel():
                    barrier.wait()
                    return thread_client.post(
                        f"/api/v1/bookings/{existing_booking_id}/cancel",
                        headers={"Authorization":
                                 f"Bearer {tokens[owner_id]}"},
                    )

                def do_book():
                    barrier.wait()
                    return thread_client.post(
                        f"/api/v1/events/{event_id}/book",
                        json={"tickets": 1},
                        headers={"Authorization":
                                 f"Bearer {tokens[buyer_id]}"},
                    )

                with ThreadPoolExecutor(max_workers=2) as pool:
                    cancel_future = pool.submit(do_cancel)
                    book_future = pool.submit(do_book)
                    cancel_resp = cancel_future.result(timeout=60)
                    book_resp = book_future.result(timeout=60)
        finally:
            if original_override is None:
                app.dependency_overrides.pop(get_db, None)
            else:
                app.dependency_overrides[get_db] = original_override

        # Cancel of a future confirmed booking by its owner must succeed
        # in either serial ordering; never 500.
        assert cancel_resp.status_code == 200, cancel_resp.text
        assert book_resp.status_code in (201, 422), book_resp.text

        with SessionMaker() as verify:
            final_event = verify.get(Event, event_id)
            assert final_event.available_seats >= 0
            existing = verify.get(Booking, existing_booking_id)
            assert existing.status == BookingStatus.CANCELLED
            assert existing.cancelled_at is not None

            new_bookings = (
                verify.query(Booking)
                .filter(Booking.event_id == event_id,
                        Booking.id != existing_booking_id)
                .all()
            )
            confirmed_new = [
                b for b in new_bookings
                if b.status == BookingStatus.CONFIRMED
            ]
            if book_resp.status_code == 201:
                # Serial: cancel, then book.
                assert len(confirmed_new) == 1
                assert final_event.available_seats == 0
            else:
                # Serial: book failed (422), then cancel.
                assert len(confirmed_new) == 0
                assert final_event.available_seats == 1
    finally:
        with SessionMaker() as cleanup:
            cleanup.query(Booking).filter(
                Booking.event_id == event_id
            ).delete(synchronize_session=False)
            cleanup.query(Event).filter(
                Event.id == event_id
            ).delete(synchronize_session=False)
            cleanup.query(User).filter(
                User.id.in_([owner_id, buyer_id])
            ).delete(synchronize_session=False)
            cleanup.commit()
