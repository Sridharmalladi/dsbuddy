"""Per-browser session id — this app has no user accounts.

There's no login, so "identity" here is a random id stored in a cookie on
first visit. It scopes Supabase rows and rate limits per visitor instead of
lumping every visitor into one shared bucket (which is what a fixed constant
here used to do — every analysis and chat message was readable by anyone,
and the analyze/chat rate limits were a single shared pool for the whole
site, not per visitor).
"""

import uuid

from fastapi import Request, Response

from app.core.config import settings

_COOKIE_NAME = "ds_session"
_COOKIE_MAX_AGE = 60 * 60 * 24 * 365  # 1 year


def get_current_user(request: Request, response: Response) -> str:
    session_id = request.cookies.get(_COOKIE_NAME)
    if not session_id:
        session_id = str(uuid.uuid4())

    # Cross-site cookies (frontend and backend on different domains) require
    # SameSite=None + Secure — browsers reject SameSite=None without Secure.
    # Local dev over plain http can't set Secure, so it falls back to Lax,
    # which still works since localhost requests are same-site in practice.
    response.set_cookie(
        key=_COOKIE_NAME,
        value=session_id,
        max_age=_COOKIE_MAX_AGE,
        httponly=True,
        secure=not settings.debug,
        samesite="none" if not settings.debug else "lax",
    )
    return session_id