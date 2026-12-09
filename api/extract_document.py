"""
POST /api/extract_document — run the standard extraction pipeline on one file.

Request  (JSON, Authorization: Bearer <Convex JWT>)
    { "fileUrl": "<Convex storage URL>", "fileName": "...", "mimeType": "...",
      "initiative": "<optional initiative name>" }
Response (JSON)
    { "extraction": {...structured output...}, "meta": {model, tokens},
      "pageCount": n | null, "pages": [{page, chars, ocr, image}] }

The browser saves the result onto the Vault document through the Convex
mutation `initiativeFiles.setExtraction`, which enforces documents.manage.

Runs on Vercel's Python runtime. For local development:
    npm run api:py      (serves this handler on http://127.0.0.1:3002)
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.request
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _docextract as pipeline  # noqa: E402

RATE_LIMIT = 6                  # extractions per user per window
RATE_WINDOW_SECONDS = 60
_recent: dict[str, deque] = defaultdict(deque)
_jwks_clients: dict = {}


def _convex_site_url() -> str | None:
    raw = os.environ.get("CONVEX_SITE_URL") or os.environ.get("VITE_CONVEX_SITE_URL")
    return raw.rstrip("/") if raw else None


def _convex_cloud_url() -> str | None:
    return os.environ.get("CONVEX_URL") or os.environ.get("VITE_CONVEX_URL")


def verify_token(auth_header: str) -> dict | None:
    """Verify the Convex Auth JWT the same way api/_verifyAuth.js does."""
    import jwt  # PyJWT

    token = auth_header.removeprefix("Bearer ").removeprefix("bearer ").strip()
    issuer = _convex_site_url()
    if not token or not issuer:
        return None
    try:
        client = _jwks_clients.get(issuer)
        if client is None:
            client = _jwks_clients[issuer] = jwt.PyJWKClient(f"{issuer}/.well-known/jwks.json")
        # Convex Auth publishes its key without a `kid`, and its tokens carry
        # none either, so PyJWT's get_signing_key_from_jwt() can never match
        # them. Match by kid when there is one; otherwise try each signing key,
        # as jose's createRemoteJWKSet does in api/_verifyAuth.js.
        kid = jwt.get_unverified_header(token).get("kid")
        keys = [k for k in client.get_signing_keys() if not kid or k.key_id == kid]
        last_error: Exception = jwt.InvalidTokenError("no matching signing key")
        for key in keys:
            try:
                return jwt.decode(token, key.key, algorithms=["RS256", "ES256"], issuer=issuer,
                                  options={"verify_aud": False})
            except jwt.InvalidSignatureError as exc:
                last_error = exc
        raise last_error
    except Exception as exc:  # invalid, expired, or JWKS unreachable
        print(f"[extract_document] token rejected: {type(exc).__name__}: {str(exc)[:120]}", file=sys.stderr)
        return None


def rate_limited(subject: str) -> bool:
    now = time.monotonic()
    window = _recent[subject]
    while window and now - window[0] > RATE_WINDOW_SECONDS:
        window.popleft()
    if len(window) >= RATE_LIMIT:
        return True
    window.append(now)
    return False


def download(file_url: str) -> bytes:
    with urllib.request.urlopen(file_url, timeout=60) as response:  # noqa: S310 - host checked by caller
        data = response.read(pipeline.MAX_BYTES + 1)
    if len(data) > pipeline.MAX_BYTES:
        raise pipeline.ExtractionError("The file is larger than 50 MB.")
    return data


def run(body: dict) -> dict:
    import anthropic

    file_url = str(body.get("fileUrl") or "")
    if not pipeline.is_allowed_file_url(file_url, _convex_cloud_url()):
        raise pipeline.ExtractionError("fileUrl must be a storage URL on this Vanta deployment.")
    api_key = os.environ.get("ANTHROPIC_KEY")
    if not api_key:
        raise RuntimeError("AI service not configured (ANTHROPIC_KEY is not set).")

    file_name = str(body.get("fileName") or "document")
    extracted = pipeline.extract(download(file_url), body.get("mimeType"), file_name)
    client = anthropic.Anthropic(api_key=api_key, timeout=280.0)
    output, meta = pipeline.interpret(client, extracted, file_name, body.get("initiative"))
    texts = pipeline.page_texts(extracted, output)
    # Transcriptions travel in pageTexts; keep the stored extraction compact.
    output.pop("scanned_pages", None)
    return {
        "extraction": output,
        "meta": meta,
        "pageCount": extracted.page_count,
        "pages": pipeline.page_report(extracted),
        "pageTexts": texts,
    }


class handler(BaseHTTPRequestHandler):  # noqa: N801 - Vercel looks for this name
    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        allowed = os.environ.get("ALLOWED_ORIGIN", "https://vanta.trium.ng")
        origin = self.headers.get("Origin")
        self.send_header("Access-Control-Allow-Origin", origin if origin == allowed else allowed)
        self.send_header("Access-Control-Allow-Methods", "POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type,Authorization")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._send(204, {})

    def do_POST(self) -> None:  # noqa: N802
        if not _convex_site_url():
            return self._send(503, {"error": "Server misconfiguration."})
        claims = verify_token(self.headers.get("Authorization", ""))
        if not claims:
            return self._send(401, {"error": "Unauthenticated."})
        if rate_limited(str(claims.get("sub") or claims.get("email") or "unknown")):
            return self._send(429, {"error": "Too many extractions; wait a minute and try again."})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(min(length, 64_000)) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self._send(400, {"error": "Body must be JSON."})
        try:
            return self._send(200, run(body))
        except pipeline.ExtractionError as exc:
            return self._send(422, {"error": str(exc)})
        except RuntimeError as exc:  # configuration problems, e.g. missing ANTHROPIC_KEY
            return self._send(503, {"error": str(exc)})
        except Exception as exc:  # upstream/API failures
            print(f"[extract_document] failed: {type(exc).__name__}: {exc}", file=sys.stderr)
            return self._send(502, {"error": "Extraction failed. Please try again."})

    def log_message(self, fmt: str, *args) -> None:  # quieter local logs
        sys.stderr.write("[extract_document] " + (fmt % args) + "\n")


def _load_env_local() -> None:
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env.local")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


if __name__ == "__main__":
    _load_env_local()
    os.environ.setdefault("ALLOWED_ORIGIN", "http://localhost:3000")
    port = int(os.environ.get("EXTRACT_PORT", "3002"))
    print(f"[extract_document] dev server on http://127.0.0.1:{port}")
    HTTPServer(("127.0.0.1", port), handler).serve_forever()
