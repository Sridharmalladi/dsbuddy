"""JWT authentication dependency for FastAPI routes.

Supabase signs its JWTs with the project JWT secret (HS256). We verify
locally without a network call — fast and doesn't hit Supabase on every
request. The user_id is extracted from the 'sub' claim.
"""

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from loguru import logger

from app.core.config import settings

# auto_error=False — a missing header must reach our code (not FastAPI's
# built-in 403) so the dev bypass below can decide whether that's fine.
_bearer = HTTPBearer(auto_error=False)

# Fixed dev-mode user id — only ever returned when the two-condition bypass
# below is active. Never a real Supabase user.
_DEV_USER_ID = "00000000-0000-0000-0000-000000000000"


def _dev_bypass_active() -> bool:
    """True only when Supabase is entirely unconfigured AND debug is on.

    Both conditions are required so this can never fire against a real
    deployment: production always sets DEBUG=false (docker-compose.yml,
    render.yaml), and any environment with real Supabase credentials fails
    the first check regardless of DEBUG.
    """
    return not settings.supabase_url and not settings.jwt_secret and settings.debug


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> str:
    """FastAPI dependency — verify Supabase JWT and return user_id (str uuid).

    Raises 401 if token is missing, expired, or has an invalid signature —
    unless the dev bypass is active (no Supabase configured + DEBUG=true),
    in which case a fixed dev user id is returned without a token.
    """
    if _dev_bypass_active():
        logger.warning("Dev auth bypass active — no Supabase configured + DEBUG=true")
        return _DEV_USER_ID

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": "Missing bearer token.", "code": "UNAUTHORIZED", "where": "auth"},
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            # Supabase sets audience to "authenticated" for logged-in users
            options={"verify_aud": False},
        )
    except JWTError as exc:
        logger.warning("JWT verification failed", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": "Invalid or expired token.", "code": "UNAUTHORIZED", "where": "auth"},
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user_id: str | None = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": "Token missing sub claim.", "code": "UNAUTHORIZED", "where": "auth"},
            headers={"WWW-Authenticate": "Bearer"},
        )

    logger.debug("JWT verified", user_id=user_id)
    return user_id
