from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL, make_url

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "DANANGACY API"
    environment: str = "development"
    db_host: str = "127.0.0.1"
    db_port: int = Field(default=5432, ge=1, le=65535)
    db_name: str = "danangacy"
    db_user: str = "postgres"
    db_password: SecretStr = SecretStr("")
    db_sslmode: str | None = None
    database_url_override: SecretStr = Field(default=SecretStr(""), validation_alias="DATABASE_URL")
    cors_origins: list[str] = [
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:5173",  # admin SPA (Vite dev server)
        "http://127.0.0.1:5173",
    ]
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-2.5-flash"
    ai_rate_limit_per_minute: int = Field(default=20, ge=1, le=1000)
    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    google_redirect_uri: str = ""
    # Empty means a random per-process secret in development; required in production.
    jwt_secret_key: SecretStr = SecretStr("")
    access_token_expire_minutes: int = Field(default=60 * 24 * 7, ge=5, le=60 * 24 * 30)
    open_meteo_url: str = "https://api.open-meteo.com/v1/forecast"
    geocoding_enabled: bool = False
    geocoding_provider: str = "nominatim"
    geocoding_upstream_url: str = "https://nominatim.openstreetmap.org/search"
    geocoding_user_agent: str = (
        "DANANGACY-GeocodingProxy/1.0 (+https://github.com/couhPcogN/DANANGACY)"
    )
    geocoding_timeout_seconds: float = Field(default=4.5, ge=1.0, le=7.0)
    geocoding_min_interval_ms: int = Field(default=1100, ge=1100, le=60000)
    geocoding_cache_ttl_seconds: int = Field(default=86400, ge=60, le=604800)
    geocoding_negative_cache_ttl_seconds: int = Field(default=300, ge=10, le=3600)
    geocoding_cache_max_entries: int = Field(default=1000, ge=10, le=50000)
    geocoding_client_rate_limit_per_minute: int = Field(default=15, ge=1, le=300)
    geocoding_client_limit_max_entries: int = Field(default=5000, ge=100, le=100000)
    geocoding_max_response_bytes: int = Field(default=262144, ge=4096, le=1048576)
    # Supabase Storage — for admin image uploads
    supabase_url: str = ""
    supabase_service_key: SecretStr = SecretStr("")
    supabase_bucket: str = "danangacy-assets"
    # Admin panel secret — if set, all /api/admin/* routes require X-Admin-Secret header
    admin_secret: SecretStr = SecretStr("")

    geocoding_country_code: str = "vn"
    geocoding_trust_proxy_headers: bool = False
    geocoding_trusted_proxy_cidrs: list[str] = Field(default_factory=list)

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() == "production"

    @property
    def database_url(self) -> URL:
        override = self.database_url_override.get_secret_value().strip()
        if override:
            if override.startswith("postgres://"):
                override = "postgresql+psycopg://" + override[len("postgres://") :]
            elif override.startswith("postgresql://"):
                override = "postgresql+psycopg://" + override[len("postgresql://") :]
            return make_url(override)

        query = {"sslmode": self.db_sslmode.strip()} if self.db_sslmode else {}
        # URL.create handles special characters in passwords without manual URL encoding.
        return URL.create(
            "postgresql+psycopg",
            username=self.db_user,
            password=self.db_password.get_secret_value(),
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
            query=query,
        )


def validate_production_settings(settings: Settings) -> None:
    """Enforce mandatory security configuration when running in production."""
    if not settings.is_production:
        return
    if not settings.jwt_secret_key.get_secret_value().strip():
        raise RuntimeError("JWT_SECRET_KEY phải được cấu hình khi ENVIRONMENT=production.")
    for origin in settings.cors_origins:
        cleaned = origin.strip()
        if cleaned == "*":
            raise RuntimeError("CORS_ORIGINS không được chứa '*' khi ENVIRONMENT=production.")
        if not cleaned.startswith("https://"):
            raise RuntimeError(
                "CORS_ORIGINS trong môi trường production chỉ được phép dùng HTTPS origins cụ thể."
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()
