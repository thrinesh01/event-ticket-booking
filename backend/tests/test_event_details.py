from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid

from app.core.security import hash_password
from app.models.event import Event
from app.models.user import User, UserRole


def customer_token(client):
    client.post("/api/v1/auth/register", json={
        "name": "Detail Customer", "email": "detail-customer@example.com",
        "password": "CustomerPassword123!"})
    r = client.post("/api/v1/auth/login", json={
        "email": "detail-customer@example.com",
        "password": "CustomerPassword123!"})
    assert r.status_code == 200
    return r.json()["access_token"]


def make_event(db_session, code="DETAIL001", *, deleted_at=None, days=10):
    e = Event(event_code=code, name="Detail Event", venue="Arena",
              category="Technology",
              date_time=datetime.now(timezone.utc) + timedelta(days=days),
              ticket_price=Decimal("250.00"), available_seats=100,
              deleted_at=deleted_at)
    db_session.add(e); db_session.commit(); db_session.refresh(e)
    return e


def test_authenticated_user_can_get_event_details(client, db_session):
    token = customer_token(client)
    event = make_event(db_session)
    r = client.get(f"/api/v1/events/{event.id}",
                   headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.json()["event_code"] == "DETAIL001"
    assert r.json()["available_seats"] == 100


def test_event_details_requires_authentication(client, db_session):
    event = make_event(db_session, "DETAIL002")
    assert client.get(f"/api/v1/events/{event.id}").status_code == 401


def test_event_details_nonexistent_returns_404(client):
    token = customer_token(client)
    r = client.get(f"/api/v1/events/{uuid.UUID(int=0)}",
                   headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 404


def test_event_details_soft_deleted_returns_404(client, db_session):
    token = customer_token(client)
    event = make_event(db_session, "DETAIL003",
                       deleted_at=datetime.now(timezone.utc))
    r = client.get(f"/api/v1/events/{event.id}",
                   headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 404


def test_cors_preflight_allows_frontend_origin():
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app, raise_server_exceptions=False)
    response = client.options(
        "/api/v1/events",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code in (200, 204)
    assert response.headers.get("access-control-allow-origin") == \
        "http://localhost:5173"
