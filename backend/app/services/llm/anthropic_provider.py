"""Anthropic Claude implementation of LLMProvider.

Only this module imports the `anthropic` SDK. All Anthropic-specific
mechanics — prompt caching via cache_control, exception types, client
construction — are translated to/from the provider-agnostic interface here.
"""

from typing import Iterator, Optional

import anthropic

from app.services.llm.base import (
    LLMConnectionError,
    LLMProvider,
    LLMRateLimitError,
    LLMStatusError,
    PromptBlock,
)


class AnthropicProvider(LLMProvider):
    def __init__(self, api_key: str, timeout: float, max_retries: int) -> None:
        self._client = anthropic.Anthropic(
            api_key=api_key, timeout=timeout, max_retries=max_retries
        )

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
        try:
            response = self._client.messages.create(
                model=model,
                max_tokens=max_tokens,
                temperature=temperature,
                messages=[{"role": "user", "content": self._content(blocks)}],
                **self._system_kwargs(system, system_cacheable),
            )
        except anthropic.RateLimitError as exc:
            raise LLMRateLimitError(str(exc)) from exc
        except anthropic.APIConnectionError as exc:
            raise LLMConnectionError(str(exc)) from exc
        except anthropic.APIStatusError as exc:
            raise LLMStatusError(str(exc), status_code=exc.status_code) from exc

        for block in response.content:
            if hasattr(block, "text"):
                return block.text
        return ""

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
        try:
            with self._client.messages.stream(
                model=model,
                max_tokens=max_tokens,
                temperature=temperature,
                messages=[{"role": "user", "content": self._content(blocks)}],
                **self._system_kwargs(system, system_cacheable),
            ) as stream:
                yield from stream.text_stream
        except anthropic.RateLimitError as exc:
            raise LLMRateLimitError(str(exc)) from exc
        except anthropic.APIConnectionError as exc:
            raise LLMConnectionError(str(exc)) from exc
        except anthropic.APIStatusError as exc:
            raise LLMStatusError(str(exc), status_code=exc.status_code) from exc

    @staticmethod
    def _system_kwargs(system: Optional[str], cacheable: bool) -> dict:
        if system is None:
            return {}
        if cacheable:
            return {
                "system": [
                    {"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}
                ]
            }
        return {"system": system}

    @staticmethod
    def _content(blocks: list[PromptBlock]) -> str | list[dict]:
        if len(blocks) == 1 and not blocks[0].cacheable:
            return blocks[0].text
        return [
            {
                "type": "text",
                "text": b.text,
                **({"cache_control": {"type": "ephemeral"}} if b.cacheable else {}),
            }
            for b in blocks
        ]
