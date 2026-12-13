"""Configuration must load from the repository-root .env.

Both the application settings and the test settings resolve the root
.env relative to their own source files, so configuration works no
matter which directory the backend or pytest is launched from.
"""

from app.core.config import ROOT_ENV_FILE as APP_ENV_FILE
from tests.conftest import ROOT_ENV_FILE as TEST_ENV_FILE


def test_app_settings_point_at_repo_root_env():
    assert APP_ENV_FILE.name == ".env"
    assert APP_ENV_FILE.parent.name == "event-ticket-booking"
    assert APP_ENV_FILE.exists()


def test_test_settings_point_at_same_repo_root_env():
    assert TEST_ENV_FILE == APP_ENV_FILE
