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

_bearer = HTTPBearer()

# Routes that skip JWT verification
PUBLIC_PATHS: frozenset[str] = frozenset({"/health", "/docs", "/openapi.json", "/redoc"})


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer),
) -> str:
    """FastAPI dependency — verify Supabase JWT and return user_id (str uuid).

    Raises 401 if token is missing, expired, or has an invalid signature.
    """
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
