
def test_register_customer_successfully(client):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Test Customer",
            "email": "customer@example.com",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 201

    data = response.json()
    assert data["name"] == "Test Customer"
    assert data["email"] == "customer@example.com"
    assert data["role"] == "CUSTOMER"
    assert "password" not in data
    assert "password_hash" not in data


def test_register_rejects_duplicate_email(client):
    payload = {
        "name": "Test Customer",
        "email": "duplicate@example.com",
        "password": "StrongPassword123!",
    }

    first_response = client.post("/api/v1/auth/register", json=payload)
    second_response = client.post("/api/v1/auth/register", json=payload)

    assert first_response.status_code == 201
    assert second_response.status_code == 409


def test_registration_cannot_create_admin(client):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Attempted Admin",
            "email": "attempted-admin@example.com",
            "password": "StrongPassword123!",
            "role": "ADMIN",
        },
    )

    assert response.status_code == 201
    assert response.json()["role"] == "CUSTOMER"


def test_login_successfully(client):
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Login Customer",
            "email": "login@example.com",
            "password": "StrongPassword123!",
        },
    )

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "login@example.com",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


def test_login_rejects_wrong_password(client):
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Login Customer",
            "email": "wrong-password@example.com",
            "password": "StrongPassword123!",
        },
    )

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "wrong-password@example.com",
            "password": "WrongPassword123!",
        },
    )

    assert response.status_code == 401


def test_login_rejects_unknown_email(client):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "unknown@example.com",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 401


def test_protected_route_rejects_missing_token(client):
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401


def test_customer_cannot_access_admin_route(client):
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Regular Customer",
            "email": "rbac-customer@example.com",
            "password": "StrongPassword123!",
        },
    )

    login_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "rbac-customer@example.com",
            "password": "StrongPassword123!",
        },
    )

    token = login_response.json()["access_token"]

    response = client.get(
        "/api/v1/admin/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 403


def test_admin_can_access_admin_route(client, db_session):
    from app.core.security import hash_password
    from app.models.user import User, UserRole

    admin = User(
        name="Test Admin",
        email="test-admin@example.com",
        password_hash=hash_password("AdminPassword123!"),
        role=UserRole.ADMIN,
    )

    db_session.add(admin)
    db_session.commit()

    login_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "test-admin@example.com",
            "password": "AdminPassword123!",
        },
    )

    token = login_response.json()["access_token"]

    response = client.get(
        "/api/v1/admin/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()["role"] == "ADMIN"


def test_protected_route_rejects_expired_token(client):
    from datetime import timedelta

    from app.core.security import create_access_token

    token = create_access_token(
        data={"sub": "00000000-0000-0000-0000-000000000001"},
        expires_delta=timedelta(seconds=-1),
    )

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 401


def test_protected_route_rejects_invalid_token(client):
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401
