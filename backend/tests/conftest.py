
from pathlib import Path
from urllib.parse import urlsplit
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import get_db
import pytest
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models import User, Event, Booking


# TEST_DATABASE_URL lives in the repository-root .env (same file the
# backend reads); resolve it relative to this file, not the CWD, so the
# suite works no matter where pytest is invoked from.
ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class TestSettings(BaseSettings):
    test_database_url: str

    model_config = SettingsConfigDict(
        env_file=ROOT_ENV_FILE,
        extra="ignore",
    )


@pytest.fixture(scope="session")
def standalone_engine():
    """Real engine for concurrency tests.

    Sessions bound to ``test_engine`` join the fixture connection's
    outer transaction (create_savepoint), so their commits never truly
    persist and their cleanup deletes roll back with the fixture —
    leaking committed-looking rows into later tests. Concurrency tests
    need genuinely independent connections/transactions.
    """
    settings = TestSettings()
    engine = create_engine(settings.test_database_url, pool_pre_ping=True)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture(scope="session")
def test_engine():
    settings = TestSettings()

    database_name = urlsplit(
        settings.test_database_url
    ).path.lstrip("/")

    # Safety check: never allow tests to use the development database.
    if database_name != "event_ticket_booking_test_db":
        raise RuntimeError(
            "Tests must use event_ticket_booking_test_db"
        )

    engine = create_engine(
        settings.test_database_url,
        pool_pre_ping=True,
    )

    # Create missing tables using our existing SQLAlchemy models.
    Base.metadata.create_all(bind=engine)

    yield engine

    engine.dispose()


@pytest.fixture
def db_session(test_engine):
    connection = test_engine.connect()
    transaction = connection.begin()

    session = Session(
        bind=connection,
        join_transaction_mode="create_savepoint",
    )

    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()
@pytest.fixture
def client(db_session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()