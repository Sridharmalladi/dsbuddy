"""Jupyter notebook generator — Sonnet only, max_tokens = 1500.

Sends only the analysis summary and structured insights to Sonnet (no raw data).
Sonnet returns a complete .ipynb JSON string. We validate the envelope before
returning it to the caller so the client always gets a parseable notebook.
"""

import json
from typing import Any

import anthropic
from loguru import logger

from app.core.config import settings

_CLIENT = anthropic.Anthropic(api_key=settings.anthropic_api_key)
_MAX_TOKENS = 4096

_SYSTEM_PROMPT = """\
You are a Jupyter notebook generator for data science workflows.
Given a dataset analysis summary and optional structured insights, produce a complete,
runnable Jupyter notebook (.ipynb format) as a JSON string.

The notebook must:
1. Start with a markdown cell: title + one-paragraph dataset overview.
2. Include a "Setup" code cell: imports (pandas, numpy, matplotlib, seaborn, sklearn).
3. Include a "Load Data" code cell with a placeholder path: df = pd.read_csv("your_data.csv").
4. Include an "Exploratory Data Analysis" section with code cells for:
   - df.info(), df.describe()
   - Missing value heatmap (seaborn)
   - Target distribution plot
5. Include a "Feature Engineering" section based on the recommendations in the insights.
6. Include a "Modelling" section with code for each suggested model type.
7. End with a markdown cell summarising next steps.

Output ONLY valid JSON matching the .ipynb spec (nbformat=4, nbformat_minor=5).
No explanation, no markdown fences — raw JSON only."""


# ---------------------------------------------------------------------------
# Notebook skeleton helpers
# ---------------------------------------------------------------------------

def _make_markdown_cell(source: str) -> dict[str, Any]:
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": source,
    }


def _make_code_cell(source: str) -> dict[str, Any]:
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "outputs": [],
        "source": source,
    }


def _minimal_notebook(summary: str, insights_text: str) -> dict[str, Any]:
    """Fallback notebook used when Sonnet's output cannot be parsed."""
    cells = [
        _make_markdown_cell("# Data Science Buddy — Auto-generated Notebook\n\n"
                            "> ⚠️ Full generation failed. This is a minimal template."),
        _make_code_cell("import pandas as pd\nimport numpy as np\n"
                        "import matplotlib.pyplot as plt\nimport seaborn as sns"),
        _make_code_cell('df = pd.read_csv("your_data.csv")\ndf.head()'),
        _make_markdown_cell(f"## Dataset Summary\n\n```\n{summary}\n```"),
        _make_markdown_cell(f"## Insights\n\n```\n{insights_text}\n```"),
    ]
    return {
        "nbformat": 4,
        "nbformat_minor": 5,
        "metadata": {
            "kernelspec": {
                "display_name": "Python 3",
                "language": "python",
                "name": "python3",
            },
            "language_info": {"name": "python", "version": "3.10.0"},
        },
        "cells": cells,
    }


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------

def _validate_notebook(data: dict[str, Any]) -> None:
    """Raise ValueError if the notebook envelope is structurally invalid."""
    if data.get("nbformat") != 4:
        raise ValueError("Missing or wrong nbformat (expected 4).")
    if not isinstance(data.get("cells"), list) or len(data["cells"]) == 0:
        raise ValueError("Notebook has no cells.")
    if "metadata" not in data:
        raise ValueError("Notebook missing metadata key.")


def _ensure_kernelspec(nb: dict[str, Any]) -> dict[str, Any]:
    """Guarantee a kernelspec is present so Jupyter can open the file."""
    nb.setdefault("metadata", {})
    nb["metadata"].setdefault(
        "kernelspec",
        {"display_name": "Python 3", "language": "python", "name": "python3"},
    )
    nb["metadata"].setdefault(
        "language_info", {"name": "python", "version": "3.10.0"}
    )
    return nb


# ---------------------------------------------------------------------------
# Sonnet call
# ---------------------------------------------------------------------------

def _call_sonnet(prompt: str) -> str:
    """Call Sonnet and return the raw text response."""
    logger.debug("Calling Sonnet for notebook generation")
    response = _CLIENT.messages.create(
        model=settings.llm_reason,
        max_tokens=_MAX_TOKENS,
        temperature=0,
        system=[
            {
                "type": "text",
                "text": _SYSTEM_PROMPT,
                "cache_control": {"type": "ephemeral"},
            }
        ],
        messages=[{"role": "user", "content": prompt}],
    )
    return response.content[0].text if response.content else ""


def _strip_fences(raw: str) -> str:
    """Remove markdown code fences Sonnet sometimes wraps around JSON."""
    text = raw.strip()
    if text.startswith("```"):
        parts = text.split("```")
        # parts[1] is the fenced content (possibly starting with 'json\n')
        inner = parts[1] if len(parts) > 1 else text
        if inner.startswith("json"):
            inner = inner[4:]
        return inner.strip()
    return text


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def generate(
    context_summary: str,
    context_insights: str | None,
) -> tuple[str, int]:
    """Generate a Jupyter notebook from the analysis context.

    Returns (notebook_json_string, cell_count).
    Falls back to a minimal template notebook if Sonnet's output is unparseable.
    Raises anthropic.APIStatusError / APIConnectionError on hard LLM failures.
    """
    logger.info("Notebook generation started")

    insights_text = context_insights or "(no structured insights available)"
    prompt = (
        f"Dataset analysis summary:\n{context_summary}\n\n"
        f"Structured insights:\n{insights_text}\n\n"
        "Generate the complete Jupyter notebook JSON now."
    )

    raw = _call_sonnet(prompt)
    logger.debug("Sonnet raw output length", chars=len(raw))

    cleaned = _strip_fences(raw)

    try:
        nb_data: dict[str, Any] = json.loads(cleaned)
        _validate_notebook(nb_data)
        nb_data = _ensure_kernelspec(nb_data)
    except (json.JSONDecodeError, ValueError) as exc:
        logger.warning(
            "Sonnet notebook output invalid — using minimal fallback",
            error=str(exc),
        )
        nb_data = _minimal_notebook(context_summary, insights_text)

    cell_count = len(nb_data.get("cells", []))
    notebook_json = json.dumps(nb_data, indent=2)

    logger.info("Notebook generation complete", cells=cell_count)
    return notebook_json, cell_count
