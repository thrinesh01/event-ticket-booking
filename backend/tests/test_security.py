
from app.core.security import hash_password, verify_password


def test_password_is_stored_as_a_hash():
    password = "StrongPassword123!"

    hashed_password = hash_password(password)

    assert hashed_password != password
    assert verify_password(password, hashed_password) is True


def test_wrong_password_is_rejected():
    password = "StrongPassword123!"
    hashed_password = hash_password(password)

    assert verify_password("WrongPassword123!", hashed_password) is False
