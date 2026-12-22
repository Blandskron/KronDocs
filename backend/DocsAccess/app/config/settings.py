from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "local"
    app_name: str = "document-access-service"
    log_level: str = "INFO"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"],
    )

    database_url: str = "postgresql+psycopg://document_access_runtime@localhost:5432/documents_db"
    document_storage_base_path: str = "./documents"

    db_pool_min_size: int = 1
    db_pool_max_size: int = 10
    db_timeout_seconds: int = 30

    auth_jwt_public_key_path: str = "../Auth/public.pem"
    auth_jwt_algorithm: str = "RS256"
    auth_identity_url: str = "http://127.0.0.1:8001/api/users/me/"


@lru_cache
def get_settings() -> Settings:
    return Settings()
