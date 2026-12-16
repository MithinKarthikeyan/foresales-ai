"""Thin Gemini client (reads the same .env settings as ai_agent.py)."""
import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def _settings():
    import ai_agent  # loads ../.env on import
    return ai_agent.GOOGLE_API_KEY, ai_agent.GOOGLE_MODEL, ai_agent.GOOGLE_FALLBACK_MODELS


def available() -> bool:
    return bool(_settings()[0])


def call(system: str, user: str, max_tokens: int = 700, temperature: float = 0.2, json_mode: bool = False, timeout: int = 45) -> str:
    key, model, fallbacks = _settings()
    if not key:
        raise RuntimeError("GOOGLE_API_KEY is not configured.")
    payload = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {"maxOutputTokens": max_tokens, "temperature": temperature,
                             **({"responseMimeType": "application/json"} if json_mode else {})},
    }
    models = [model] + [m for m in fallbacks if m != model]
    for i, m in enumerate(models):
        req = Request(f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent",
                      data=json.dumps(payload).encode(), headers={"x-goog-api-key": key, "Content-Type": "application/json"}, method="POST")
        try:
            with urlopen(req, timeout=timeout) as r:
                data = json.loads(r.read().decode())
            return data["candidates"][0]["content"]["parts"][0]["text"].strip()
        except HTTPError as exc:
            if exc.code == 404 and i < len(models) - 1:
                continue
            raise RuntimeError(f"Gemini returned HTTP {exc.code}") from exc
        except URLError as exc:
            raise RuntimeError(f"Could not reach Gemini: {exc.reason}") from exc
        except (KeyError, IndexError, TypeError) as exc:
            raise RuntimeError("Gemini returned an unexpected response.") from exc
    raise RuntimeError("No Gemini model available.")
