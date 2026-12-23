from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "local"
    app_name: str = "document-search-service"
    log_level: str = "INFO"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"],
    )

    database_url: str = "postgresql+psycopg://document_search_runtime@localhost:5432/documents_db"

    db_pool_min_size: int = Field(default=1, ge=1, le=300)
    db_pool_max_size: int = Field(default=10, ge=1, le=300)
    db_timeout_seconds: int = Field(default=30, ge=1, le=300)



@lru_cache
def get_settings() -> Settings:
    return Settings()
