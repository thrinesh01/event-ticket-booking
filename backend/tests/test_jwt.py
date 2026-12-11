
from datetime import timedelta

import jwt
import pytest

from app.core.security import create_access_token, decode_access_token


def test_create_and_decode_access_token():
    token = create_access_token(
        data={"sub": "test-user-id"}
    )

    payload = decode_access_token(token)

    assert payload["sub"] == "test-user-id"
    assert "exp" in payload


def test_expired_token_is_rejected():
    token = create_access_token(
        data={"sub": "test-user-id"},
        expires_delta=timedelta(seconds=-1),
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token)


def test_invalid_token_is_rejected():
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token("this-is-not-a-valid-token")
