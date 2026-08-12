"""No-login placeholder — this app has no user accounts.

Every request is scoped to the same fixed id so downstream storage
(analyses, chat history) still has a user_id to key rows on.
"""

_ANON_USER_ID = "00000000-0000-0000-0000-000000000000"


def get_current_user() -> str:
    return _ANON_USER_ID