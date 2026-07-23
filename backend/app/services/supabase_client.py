"""Supabase client singleton.

Using the service key (not anon key) so backend can bypass RLS when needed.
All user-facing reads/writes still pass user_id explicitly to enforce data
isolation — we never query without a user_id filter.
"""

from functools import lru_cache

from loguru import logger
from supabase import Client, create_client

from app.core.config import settings


@lru_cache(maxsize=1)
def get_client() -> Client:
    """Return the shared Supabase service-role client (created once)."""
    if not settings.supabase_url or not settings.supabase_service_key:
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_SERVICE_KEY must be set in .env"
        )
    logger.info("Initialising Supabase client", url=settings.supabase_url)
    return create_client(settings.supabase_url, settings.supabase_service_key)
