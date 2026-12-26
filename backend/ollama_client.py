"""Local Ollama HTTP client with clear diagnostics and graceful fallback."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

import httpx


@dataclass(frozen=True)
class OllamaStatus:
    available: bool
    url: str
    models: list[str]
    selected_model: str
    model_ready: bool
    message: str


@dataclass(frozen=True)
class OllamaResult:
    ok: bool
    text: str
    model: str | None
    error_message: str | None = None


def check_ollama(
    base_url: str, selected_model: str, timeout_seconds: float = 3.0
) -> OllamaStatus:
    url = base_url.rstrip("/")
    try:
        with httpx.Client(timeout=timeout_seconds) as client:
            resp = client.get(f"{url}/api/tags")
            resp.raise_for_status()
            payload: dict[str, Any] = resp.json()
    except httpx.ConnectError:
        return OllamaStatus(
            available=False,
            url=url,
            models=[],
            selected_model=selected_model,
            model_ready=False,
            message=(
                f"Ollama is not reachable at {url}. "
                "Install and start Ollama locally to enable free-form answers and custom code generation. "
                "Built-in summaries and starter code templates still work offline."
            ),
        )
    except httpx.TimeoutException:
        return OllamaStatus(
            available=False,
            url=url,
            models=[],
            selected_model=selected_model,
            model_ready=False,
            message=(
                f"Timed out waiting for Ollama at {url}. "
                "Confirm the local service is responsive and try again."
            ),
        )
    except Exception as exc:
        return OllamaStatus(
            available=False,
            url=url,
            models=[],
            selected_model=selected_model,
            model_ready=False,
            message=(
                f"Could not inspect Ollama at {url} ({exc.__class__.__name__}). "
                "Check the URL in Admin Settings or start the local Ollama service."
            ),
        )

    raw_models = payload.get("models") or []
    models = sorted(
        {
            str(item.get("name", "")).strip()
            for item in raw_models
            if isinstance(item, dict) and item.get("name")
        }
    )

    if not models:
        return OllamaStatus(
            available=True,
            url=url,
            models=[],
            selected_model=selected_model,
            model_ready=False,
            message=(
                f"Ollama is running at {url}, but no models are installed yet. "
                f"Run `ollama pull {selected_model}` in your terminal to download one."
            ),
        )

    model_ready = any(
        m == selected_model or m.split(":")[0] == selected_model.split(":")[0]
        for m in models
    )
    if not model_ready:
        return OllamaStatus(
            available=True,
            url=url,
            models=models,
            selected_model=selected_model,
            model_ready=False,
            message=(
                f"Ollama is running, but model '{selected_model}' is not installed. "
                f"Run `ollama pull {selected_model}` or choose an installed model."
            ),
        )

    return OllamaStatus(
        available=True,
        url=url,
        models=models,
        selected_model=selected_model,
        model_ready=True,
        message=f"Connected to Ollama at {url}. Model '{selected_model}' is ready.",
    )


def generate_with_ollama(
    *,
    base_url: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    timeout_seconds: float = 90.0,
) -> OllamaResult:
    url = base_url.rstrip("/")
    payload = {
        "model": model,
        "stream": False,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }

    try:
        with httpx.Client(timeout=timeout_seconds) as client:
            resp = client.post(f"{url}/api/chat", json=payload)
            if resp.status_code == 404:
                return OllamaResult(
                    ok=False,
                    text="",
                    model=model,
                    error_message=(
                        f"Model '{model}' was not found in Ollama. "
                        f"Download it with `ollama pull {model}` or pick another installed model."
                    ),
                )
            resp.raise_for_status()
            data = resp.json()
            content = (data.get("message") or {}).get("content", "").strip()
            if not content:
                return OllamaResult(
                    ok=False,
                    text="",
                    model=model,
                    error_message="Ollama returned an empty response. Showing a local fallback instead.",
                )
            return OllamaResult(ok=True, text=content, model=data.get("model") or model)
    except httpx.ConnectError:
        return OllamaResult(
            ok=False,
            text="",
            model=model,
            error_message=(
                f"Ollama is unavailable at {url}. "
                "Showing a local fallback result instead. Start Ollama when you want model-generated output."
            ),
        )
    except httpx.TimeoutException:
        return OllamaResult(
            ok=False,
            text="",
            model=model,
            error_message=(
                f"Ollama took longer than {int(timeout_seconds)} seconds to respond. "
                "Showing a local fallback result instead."
            ),
        )
    except Exception:
        return OllamaResult(
            ok=False,
            text="",
            model=model,
            error_message="Could not complete the request to local Ollama. Showing a local fallback result instead.",
        )


def extract_code_block(text: str, language: str) -> tuple[str, str]:
    """Separate fenced code block from surrounding explanation text."""
    pattern = re.compile(r"```(?:[a-zA-Z0-9_+-]+)?\s*\n(.*?)```", re.DOTALL)
    match = pattern.search(text)
    if match:
        code = match.group(1).strip()
        explanation = pattern.sub("", text, count=1).strip()
        if not explanation:
            explanation = f"Generated {language.upper()} code for review. It has not been executed."
        return code, explanation
    return text.strip(), f"Generated {language.upper()} output for review. It has not been executed."
