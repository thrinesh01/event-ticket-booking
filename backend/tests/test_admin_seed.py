
import pytest

from app.models.user import User, UserRole
from app.core.security import verify_password
from scripts.seed_admin import create_admin


def test_create_admin_successfully(db_session):
    admin = create_admin(
        db=db_session,
        name="Initial Admin",
        email="admin@example.com",
        password="SecureAdmin123!",
    )

    assert admin.name == "Initial Admin"
    assert admin.email == "admin@example.com"
    assert admin.role == UserRole.ADMIN
    assert verify_password(
        "SecureAdmin123!",
        admin.password_hash,
    )


def test_admin_creation_rejects_duplicate_email(db_session):
    create_admin(
        db=db_session,
        name="Initial Admin",
        email="duplicate-admin@example.com",
        password="SecureAdmin123!",
    )

    with pytest.raises(ValueError):
        create_admin(
            db=db_session,
            name="Another Admin",
            email="duplicate-admin@example.com",
            password="AnotherSecure123!",
        )
