"""Provider factory — resolves settings.llm_provider to a concrete LLMProvider.

To add a new provider: implement LLMProvider (see anthropic_provider.py for
reference) and register a builder in _PROVIDERS below. No changes needed in
semantic_scanner, llm_client, or chat_client — they only depend on the
LLMProvider interface.
"""

from functools import lru_cache

from app.core.config import settings
from app.services.llm.anthropic_provider import AnthropicProvider
from app.services.llm.base import LLMProvider


def _build_anthropic() -> LLMProvider:
    return AnthropicProvider(
        api_key=settings.anthropic_api_key,
        timeout=settings.anthropic_timeout_seconds,
        max_retries=settings.anthropic_max_retries,
    )


_PROVIDERS = {
    "anthropic": _build_anthropic,
}


@lru_cache(maxsize=1)
def get_provider() -> LLMProvider:
    """Return the singleton provider instance selected by settings.llm_provider."""
    builder = _PROVIDERS.get(settings.llm_provider)
    if builder is None:
        raise RuntimeError(
            f"Unknown LLM provider '{settings.llm_provider}'. "
            f"Available: {', '.join(_PROVIDERS)}"
        )
    return builder()
