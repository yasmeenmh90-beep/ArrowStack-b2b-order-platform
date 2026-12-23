from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings, loaded from environment variables or a .env file."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "B2B Order Management API"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://b2b:b2b@localhost:5432/b2b_orders"

    jwt_secret: str = "change-me-in-production-please-use-a-long-random-string"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    refresh_cookie_name: str = "b2b_refresh"
    # Set to true when served over HTTPS so the refresh cookie is never sent in clear text.
    cookie_secure: bool = False

    # Rate limits (per process; see docs/security.md). Set rate_limit_enabled=false to disable.
    rate_limit_enabled: bool = True
    login_attempts_per_ip_per_minute: int = 20
    login_failures_per_email_per_15min: int = 5
    signups_per_ip_per_hour: int = 5

    # Email: "console" logs emails, "smtp" sends them (e.g. to Mailpit in Docker).
    email_backend: str = "console"
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    email_from: str = "ArrowDistrib <no-reply@arrowdistrib.test>"
    app_url: str = "http://localhost:8080"
    email_verify_expire_hours: int = 48

    cors_origins: str = "http://localhost:5173,http://localhost:8080"

    invoice_due_days: int = 30
    max_line_quantity: int = 10_000

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def validate_for_production(self) -> None:
        """Refuse to start with a guessable signing key: anyone who knows it can forge an admin token."""
        placeholder = self.jwt_secret.lower().startswith(("change-me", "replace-with", "dev-only"))
        if self.environment == "production" and (placeholder or len(self.jwt_secret) < 32):
            raise RuntimeError("JWT_SECRET must be a random value of at least 32 characters in production")


@lru_cache
def get_settings() -> Settings:
    return Settings()
