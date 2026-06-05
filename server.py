"""Transla 웹 서버 — 정적 파일 + Gemini 요약 API."""

from __future__ import annotations

import json
import sys
import threading
import webbrowser
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse

from gemini_client import MODEL, summarize_three_lines, translate_text

ROOT = Path(__file__).resolve().parent
PORT = 8765


class TranslaHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format: str, *args) -> None:
        if args and str(args[0]).startswith("POST /api/"):
            sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), format % args))

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        if urlparse(self.path).path == "/api/health":
            data = json.dumps({"status": "ok"}, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._cors()
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        if path not in ("/api/summarize", "/api/translate"):
            self.send_error(404, "Not Found")
            return

        length = int(self.headers.get("Content-Length", 0))
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            if path == "/api/summarize":
                text = body.get("text", "")
                lang = body.get("lang", "ko")
                summary = summarize_three_lines(text, lang_hint=lang)
                payload = {"summary": summary, "model": MODEL}
            else:
                text = body.get("text", "")
                source = body.get("from", "auto")
                target = body.get("to", "ko")
                translated = translate_text(text, source, target)
                payload = {"text": translated, "model": MODEL}
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._cors()
            self.end_headers()
            self.wfile.write(data)
        except (json.JSONDecodeError, ValueError) as exc:
            self._json_error(400, str(exc))
        except Exception as exc:
            self._json_error(500, str(exc))

    def _json_error(self, code: int, message: str) -> None:
        data = json.dumps({"error": message}, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self._cors()
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    server = ThreadingHTTPServer(("127.0.0.1", PORT), TranslaHandler)
    url = f"http://127.0.0.1:{PORT}"
    print(f"Transla 서버 실행: {url}")
    print("번역, 3줄 요약, TTS 모두 이 주소로 접속하세요.")
    threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n서버 종료")
        server.server_close()


if __name__ == "__main__":
    main()
