"""Gemini API — 번역 및 3줄 요약."""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

MODEL = "gemini-2.5-flash"


def _app_dirs() -> list[Path]:
    dirs = [Path(__file__).resolve().parent]
    if getattr(sys, "frozen", False):
        dirs.insert(0, Path(sys.executable).resolve().parent)
    dirs.append(dirs[0].parent)
    return dirs


def _env_paths() -> list[Path]:
    seen: set[Path] = set()
    paths: list[Path] = []
    for directory in _app_dirs():
        candidate = directory / ".env"
        if candidate not in seen:
            seen.add(candidate)
            paths.append(candidate)
    return paths


ENV_PATHS = _env_paths()
MAX_INPUT_CHARS = 12000
MAX_TRANSLATE_CHARS = 8000

LANG_NAMES = {
    "auto": "원문 언어",
    "ko": "한국어",
    "en": "영어",
    "ja": "일본어",
    "zh-CN": "중국어(간체)",
    "zh-TW": "중국어(번체)",
    "es": "스페인어",
    "fr": "프랑스어",
    "de": "독일어",
    "vi": "베트남어",
    "th": "태국어",
    "ru": "러시아어",
}


def _parse_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def _find_env_file() -> Path | None:
    for path in ENV_PATHS:
        if path.exists() and path.stat().st_size > 0:
            return path
    for path in ENV_PATHS:
        if path.exists():
            return path
    return None


def get_api_key() -> str:
    for name in ("GEMINI_API_KEY", "GEMINI_API_KEy"):
        value = os.environ.get(name, "").strip()
        if value:
            return value

    env_file = _find_env_file()
    if env_file is None:
        paths = "\n".join(f"  - {p}" for p in ENV_PATHS)
        raise RuntimeError(f".env 파일이 없습니다. 아래 경로 중 하나에 만들어 주세요:\n{paths}")

    if env_file.stat().st_size == 0:
        raise RuntimeError(
            f".env 파일이 비어 있습니다: {env_file}\n"
            "GEMINI_API_KEY=키값 형식으로 입력하고 저장해 주세요."
        )

    env = _parse_env_file(env_file)
    for name in ("GEMINI_API_KEY", "GEMINI_API_KEy"):
        value = env.get(name, "").strip()
        if value:
            return value

    raise RuntimeError(
        f".env 파일에 API 키가 없습니다: {env_file}\n"
        "GEMINI_API_KEY=키값 형식으로 추가해 주세요."
    )


def _gemini_generate(prompt: str, max_output_tokens: int = 1024) -> str:
    api_key = get_api_key()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.3,
            "maxOutputTokens": max_output_tokens,
        },
    }

    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Gemini API 오류 ({exc.code}): {body[:200]}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError("Gemini API에 연결할 수 없습니다.") from exc

    try:
        return data["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (KeyError, IndexError, TypeError) as exc:
        raise RuntimeError("Gemini 응답을 해석하지 못했습니다.") from exc


def translate_text(text: str, source: str, target: str) -> str:
    content = text.strip()
    if not content:
        raise ValueError("번역할 텍스트가 없습니다.")
    if len(content) > MAX_TRANSLATE_CHARS:
        content = content[:MAX_TRANSLATE_CHARS]

    target_name = LANG_NAMES.get(target, target)
    if source == "auto":
        prompt = (
            f"다음 텍스트를 {target_name}로 번역하세요.\n"
            f"- 번역문만 출력\n"
            f"- 설명, 따옴표, 번호 없이 출력\n\n"
            f"{content}"
        )
    else:
        source_name = LANG_NAMES.get(source, source)
        prompt = (
            f"다음 텍스트를 {source_name}에서 {target_name}로 번역하세요.\n"
            f"- 번역문만 출력\n"
            f"- 설명, 따옴표, 번호 없이 출력\n\n"
            f"{content}"
        )

    result = _gemini_generate(prompt, max_output_tokens=4096)
    if not result:
        raise RuntimeError("번역 결과가 비어 있습니다.")
    return result


def summarize_three_lines(text: str, lang_hint: str = "ko") -> str:
    content = text.strip()
    if not content:
        raise ValueError("요약할 텍스트가 없습니다.")
    if len(content) > MAX_INPUT_CHARS:
        content = content[:MAX_INPUT_CHARS]

    lang_name = LANG_NAMES.get(lang_hint, lang_hint)
    prompt = (
        f"다음 텍스트의 핵심만 담아 정확히 3줄로 요약하세요.\n"
        f"- 각 줄은 한 문장\n"
        f"- 번호, 불릿, 따옴표 없이 출력\n"
        f"- {lang_name}로 작성\n"
        f"- 반드시 3줄만 출력\n\n"
        f"{content}"
    )

    summary = _gemini_generate(prompt, max_output_tokens=512)
    lines = [line.strip() for line in summary.strip().splitlines() if line.strip()]
    if len(lines) > 3:
        lines = lines[:3]
    while len(lines) < 3 and lines:
        break
    if not lines:
        raise RuntimeError("요약 결과가 비어 있습니다.")

    return "\n".join(lines)
