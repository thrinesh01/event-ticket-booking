
'''
- Reads DATABASE_URL from your root .env file.
- Keeps database credentials outside your Python code.
- Makes the settings available to the rest of the backend
'''

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# The single .env file lives at the repository root (next to
# docker-compose.yml). Resolve it from this file's location instead of
# the process working directory so the backend starts the same way
# whether it is launched from backend/ or from the repository root.
ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    database_url: str
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    frontend_origin: str = "http://localhost:5173"

    model_config = SettingsConfigDict(
        env_file=ROOT_ENV_FILE,
        extra="ignore",
    )


settings = Settings()
