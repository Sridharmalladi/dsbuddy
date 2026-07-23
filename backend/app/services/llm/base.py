"""Provider-agnostic interface for LLM completion and streaming calls.

Every prompt is expressed as an optional system string plus an ordered list
of user PromptBlocks. `cacheable` is a hint — providers that support prompt
caching (e.g. Anthropic) use it to mark stable prefixes; providers that don't
support it are free to ignore it.

Call sites (semantic_scanner, llm_client, chat_client) depend only on this
module, never on a concrete SDK. Adding a new provider means implementing
LLMProvider and registering it in app.services.llm.factory — no call site
changes required.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Iterator, Optional


@dataclass(frozen=True)
class PromptBlock:
    """One block of user-turn content. Cacheable blocks are stable, repeated
    prefixes (e.g. a dataset summary reused across a chat session)."""

    text: str
    cacheable: bool = False


class LLMError(Exception):
    """Base for all provider-agnostic LLM failures."""


class LLMRateLimitError(LLMError):
    """The provider rejected the request due to rate limiting — retryable later."""


class LLMConnectionError(LLMError):
    """Network-level failure reaching the provider."""


class LLMStatusError(LLMError):
    """The provider returned a non-2xx response."""

    def __init__(self, message: str, status_code: Optional[int] = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class LLMProvider(ABC):
    """Common surface every model provider must implement."""

    @abstractmethod
    def complete(
        self,
        *,
        model: str,
        blocks: list[PromptBlock],
        max_tokens: int,
        system: Optional[str] = None,
        system_cacheable: bool = True,
        temperature: float = 0.0,
    ) -> str:
        """Return the full text response for one non-streaming call."""

    @abstractmethod
    def stream(
        self,
        *,
        model: str,
        blocks: list[PromptBlock],
        max_tokens: int,
        system: Optional[str] = None,
        system_cacheable: bool = True,
        temperature: float = 0.0,
    ) -> Iterator[str]:
        """Yield text chunks as they arrive from the model."""
