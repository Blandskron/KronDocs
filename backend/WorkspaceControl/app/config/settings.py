from functools import lru_cache

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")

    app_env: str = "local"
    app_name: str = "workspace-control-service"
    log_level: str = "INFO"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )

    database_url: str = "postgresql+psycopg://workspace_control_runtime@localhost:5432/documents_db"
    db_pool_min_size: int = Field(default=1, ge=1, le=100)
    db_pool_max_size: int = Field(default=10, ge=1, le=100)
    db_timeout_seconds: int = Field(default=30, ge=1, le=300)

    auth_http_timeout_seconds: int = Field(default=5, ge=1, le=30)
    # KronIAM is the only identity provider (OIDC / RFC 7662 introspection).
    kroniam_issuer: str = ""
    kroniam_internal_url: str = ""
    kroniam_audience: str = ""
    kroniam_client_id: str = ""
    kroniam_client_id_file: str = ""
    kroniam_client_secret: str = ""
    kroniam_client_secret_file: str = ""
    kroniam_introspect_cache_ttl_seconds: int = Field(default=30, ge=0, le=60)

    # First administrator: this KronIAM email, once, while no platform admin exists.
    initial_admin_email: str = ""
    initial_tenant_name: str = Field(default="Espacio principal", min_length=1, max_length=128)

    # AI Integrations settings (Groq + Ollama)
    groq_api_base_url: str = "https://api.groq.com/openai/v1"
    ollama_base_url: str = "http://ollama:11434"
    secrets_encryption_key: str = ""
    secrets_encryption_key_file: str = "/run/blandskron-secrets/secrets_encryption_key"
    secrets_key_id: str = "v1"
    secrets_previous_keys: str = ""

    @model_validator(mode="after")
    def validate_pool_bounds(self) -> "Settings":
        if self.db_pool_min_size > self.db_pool_max_size:
            raise ValueError("DB_POOL_MIN_SIZE cannot exceed DB_POOL_MAX_SIZE.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
