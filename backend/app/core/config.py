"""Application configuration loaded from environment variables."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Central config; all values overridable via env or .env file."""

    app_name: str = "Data Science Buddy API"
    app_version: str = "0.1.0"
    debug: bool = False

    # API versioning — all business routes are mounted under this prefix.
    # /health and /health/ready stay unversioned (standard for infra probes).
    api_prefix: str = "/v1"

    # Comma-separated list of allowed browser origins. Required for CORS to work
    # with allow_credentials=True — the wildcard "*" is rejected by browsers
    # once credentials are involved, so this must be explicit.
    cors_origins: str = "http://localhost:3000"

    # LLM provider selection — the provider factory (app.services.llm.factory)
    # reads this to pick an implementation. New providers register themselves
    # there; call sites never branch on provider name.
    llm_provider: str = "anthropic"

    anthropic_api_key: str = ""
    anthropic_timeout_seconds: float = 30.0
    anthropic_max_retries: int = 2

    redis_url: str = "redis://redis:6379/0"

    max_file_size_mb: int = 100
    max_columns: int = 200
    sample_rows: int = 100_000

    llm_class: str = "claude-haiku-4-5-20251001"
    llm_reason: str = "claude-sonnet-4-6"

    # Rate limits — requests allowed per user (or IP, if unauthenticated) per window.
    rate_limit_analyze_per_minute: int = 5
    rate_limit_chat_per_minute: int = 20

    supabase_url: str = ""
    supabase_service_key: str = ""
    # Supabase signs JWTs with this secret — verify locally to avoid network round-trip
    jwt_secret: str = ""

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "protected_namespaces": ("settings_",),
    }

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse the comma-separated cors_origins env value into a list."""
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
