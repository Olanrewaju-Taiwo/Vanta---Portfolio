"""Tests for the document extraction pipeline (api/_docextract.py).

Run with:  npm run test:py
No network or API calls: the Opus 5.5 client is a fake.
"""

import io
import json
import os
import sys
from types import SimpleNamespace

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "api"))

import _docextract as pipeline  # noqa: E402
import extract_document  # noqa: E402

CONVEX_URL = "https://bold-crow-754.eu-west-1.convex.cloud"


# ── fixtures ──────────────────────────────────────────────────────────────────

def make_pdf(text_pages=("Revenue for October 2026 was NGN 12.4m, up 8% month on month.",), blank_pages=1):
    import fitz

    doc = fitz.open()
    for text in text_pages:
        page = doc.new_page()
        page.insert_text((72, 72), text)
    for _ in range(blank_pages):
        page = doc.new_page()
        page.draw_rect(fitz.Rect(72, 72, 300, 200), color=(0, 0, 0), fill=(0.8, 0.8, 0.8))
    data = doc.tobytes()
    doc.close()
    return data


def make_docx():
    import docx

    document = docx.Document()
    document.add_heading("Fiducia investor update", level=1)
    document.add_paragraph("Burn fell to NGN 3.1m in Q3 2026.")
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Metric"
    table.cell(0, 1).text = "Value"
    table.cell(1, 0).text = "Runway"
    table.cell(1, 1).text = "14 months"
    document.add_paragraph("Closing note after the table.")
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


VALID_OUTPUT = {
    "document_type": "investor_update",
    "title": "October update",
    "company": "Fiducia",
    "period": "2026-10",
    "summary": "Revenue grew.",
    "key_metrics": [{"name": "Revenue", "value": "NGN 12.4m", "unit": "NGN", "period": "2026-10", "page": 1}],
    "risks": [],
    "idea_fields": {"problem": "", "solution": "", "target_customer": "", "go_to_market": "",
                    "monetization": "", "sector": ""},
    "confidence": "high",
    "scanned_pages": [{"page": 2, "text": "Scanned page: runway 14 months."}],
}


class FakeMessages:
    def __init__(self, text, stop_reason="end_turn"):
        self.text, self.stop_reason, self.calls = text, stop_reason, []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(
            stop_reason=self.stop_reason,
            model="claude-opus-5-5",
            content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=self.text)],
            usage=SimpleNamespace(input_tokens=1200, output_tokens=300),
        )


def fake_client(text=json.dumps(VALID_OUTPUT), stop_reason="end_turn"):
    messages = FakeMessages(text, stop_reason)
    return SimpleNamespace(beta=SimpleNamespace(messages=messages)), messages


# ── 1. input checks ───────────────────────────────────────────────────────────

@pytest.mark.parametrize("url,ok", [
    (f"{CONVEX_URL}/api/storage/abc-123", True),
    ("http://bold-crow-754.eu-west-1.convex.cloud/api/storage/abc", False),   # not https
    ("https://evil.example.com/api/storage/abc", False),                      # other host
    ("https://bold-crow-754.eu-west-1.convex.cloud.evil.com/api/storage/a", False),
    (f"{CONVEX_URL}/api/query", False),                                       # not storage
    ("https://169.254.169.254/latest/meta-data", False),
    ("not a url", False),
    ("https://trium.sharepoint.com/sites/Ventures/_layouts/15/download.aspx?UniqueId=x&tempauth=y", True),
    ("http://trium.sharepoint.com/sites/x", False),                          # SharePoint must be https
    ("https://sharepoint.com.evil.example/x", False),
    ("https://evilsharepoint.com/x", False),
])
def test_only_this_deployments_storage_urls_are_fetched(url, ok):
    assert pipeline.is_allowed_file_url(url, CONVEX_URL) is ok


def test_no_convex_url_configured_rejects_everything():
    assert not pipeline.is_allowed_file_url(f"{CONVEX_URL}/api/storage/a", None)


def test_detect_kind():
    assert pipeline.detect_kind("application/pdf", "x", b"") == "pdf"
    assert pipeline.detect_kind(None, "deck.PDF", b"") == "pdf"
    assert pipeline.detect_kind(None, None, b"%PDF-1.7 ...") == "pdf"
    assert pipeline.detect_kind(pipeline.DOCX_MIME, "x", b"") == "docx"
    with pytest.raises(pipeline.ExtractionError):
        pipeline.detect_kind("application/vnd.ms-powerpoint", "deck.pptx", b"PK")


# ── 2. extraction ─────────────────────────────────────────────────────────────

def test_pdf_text_pages_and_scanned_pages():
    result = pipeline.extract(make_pdf(), "application/pdf", "update.pdf")
    assert result.kind == "pdf" and result.page_count == 2
    text_page, scanned = result.pages
    assert text_page.number == 1 and "NGN 12.4m" in text_page.text and not text_page.ocr
    assert scanned.number == 2 and scanned.ocr and scanned.image_png.startswith(b"\x89PNG")


def test_pdf_ocr_image_cap(monkeypatch):
    monkeypatch.setattr(pipeline, "MAX_OCR_PAGES", 1)
    result = pipeline.extract(make_pdf(blank_pages=3), "application/pdf", "scan.pdf")
    assert sum(1 for p in result.pages if p.image_png) == 1
    assert result.skipped_ocr_pages == [3, 4]


def test_docx_keeps_headings_and_tables_in_order():
    result = pipeline.extract(make_docx(), pipeline.DOCX_MIME, "update.docx")
    assert result.kind == "docx" and result.page_count is None
    text = result.pages[0].text
    assert text.startswith("# Fiducia investor update")
    assert text.index("Burn fell") < text.index("Runway | 14 months") < text.index("Closing note")


def test_empty_and_oversized_files_are_refused(monkeypatch):
    import docx

    buffer = io.BytesIO()
    docx.Document().save(buffer)
    with pytest.raises(pipeline.ExtractionError, match="No text"):
        pipeline.extract(buffer.getvalue(), pipeline.DOCX_MIME, "empty.docx")
    monkeypatch.setattr(pipeline, "MAX_TEXT_CHARS", 10)
    with pytest.raises(pipeline.ExtractionError, match="too long"):
        pipeline.extract(make_docx(), pipeline.DOCX_MIME, "long.docx")


def test_corrupt_pdf_is_a_clean_error():
    with pytest.raises(pipeline.ExtractionError, match="Could not open PDF"):
        pipeline.extract(b"%PDF-1.7 garbage", "application/pdf", "bad.pdf")


# ── 3. interpretation request ─────────────────────────────────────────────────

def walk_objects(schema):
    if isinstance(schema, dict):
        if schema.get("type") == "object":
            yield schema
        for value in schema.values():
            yield from walk_objects(value)
    elif isinstance(schema, list):
        for value in schema:
            yield from walk_objects(value)


def test_schema_is_strict_everywhere():
    for obj in walk_objects(pipeline.EXTRACTION_SCHEMA):
        assert obj["additionalProperties"] is False
        assert set(obj["required"]) == set(obj["properties"])


def test_content_marks_pages_and_attaches_scans():
    blocks = pipeline.build_content(pipeline.extract(make_pdf(), "application/pdf", "u.pdf"), "u.pdf", "Fiducia")
    assert [b["type"] for b in blocks] == ["text", "image", "text"]
    assert "=== Page 1 ===" in blocks[0]["text"] and "Filed under initiative: Fiducia" in blocks[0]["text"]
    assert "Page 2 (scanned" in blocks[0]["text"]
    assert blocks[1]["source"]["media_type"] == "image/png"


def test_interpret_calls_opus_55_with_structured_output():
    client, messages = fake_client()
    output, meta = pipeline.interpret(client, pipeline.extract(make_docx(), pipeline.DOCX_MIME, "u.docx"), "u.docx")
    assert output == VALID_OUTPUT and meta["model"] == "claude-opus-5-5"
    call = messages.calls[0]
    assert call["model"] == "claude-opus-5-5"
    assert call["thinking"] == {"type": "adaptive"}
    assert call["output_config"]["format"] == {"type": "json_schema", "schema": pipeline.EXTRACTION_SCHEMA}
    assert call["fallbacks"] == "default" and "server-side-fallback-2026-07-01" in call["betas"]
    assert "temperature" not in call and "budget_tokens" not in json.dumps(call["thinking"])


@pytest.mark.parametrize("stop_reason,text,match", [
    ("refusal", "", "declined"),
    ("max_tokens", "{", "cut off"),
    ("end_turn", "not json", "not valid JSON"),
])
def test_interpret_failures_surface_as_extraction_errors(stop_reason, text, match):
    client, _ = fake_client(text=text, stop_reason=stop_reason)
    with pytest.raises(pipeline.ExtractionError, match=match):
        pipeline.interpret(client, pipeline.extract(make_docx(), pipeline.DOCX_MIME, "u.docx"), "u.docx")


# ── handler ───────────────────────────────────────────────────────────────────

def test_run_rejects_foreign_urls_before_downloading(monkeypatch):
    monkeypatch.setenv("VITE_CONVEX_URL", CONVEX_URL)
    monkeypatch.setattr(extract_document, "download", lambda url: pytest.fail("must not download"))
    with pytest.raises(pipeline.ExtractionError, match="storage URL"):
        extract_document.run({"fileUrl": "https://example.com/api/storage/x"})


def test_run_end_to_end_with_fake_model(monkeypatch):
    import anthropic

    monkeypatch.setenv("VITE_CONVEX_URL", CONVEX_URL)
    monkeypatch.setenv("ANTHROPIC_KEY", "test-key-not-real")
    monkeypatch.setattr(extract_document, "download", lambda url: make_pdf())
    client, _ = fake_client()
    monkeypatch.setattr(anthropic, "Anthropic", lambda **kwargs: client)
    result = extract_document.run({"fileUrl": f"{CONVEX_URL}/api/storage/abc", "fileName": "u.pdf",
                                   "mimeType": "application/pdf", "initiative": "Fiducia"})
    assert result["extraction"]["company"] == "Fiducia"
    assert result["pageCount"] == 2
    assert result["pages"][1] == {"page": 2, "chars": 0, "ocr": True, "image": True}
    # Search index text: page 1 from PyMuPDF, page 2 from Opus's transcription.
    assert [p["page"] for p in result["pageTexts"]] == [1, 2]
    assert "NGN 12.4m" in result["pageTexts"][0]["text"]
    assert result["pageTexts"][1]["text"] == "Scanned page: runway 14 months."
    assert "scanned_pages" not in result["extraction"]


def test_page_texts_for_docx_and_missing_transcriptions():
    docx_result = pipeline.extract(make_docx(), pipeline.DOCX_MIME, "u.docx")
    texts = pipeline.page_texts(docx_result, {"scanned_pages": []})
    assert len(texts) == 1 and texts[0]["page"] is None and "Runway | 14 months" in texts[0]["text"]
    pdf_result = pipeline.extract(make_pdf(), "application/pdf", "u.pdf")
    assert [p["page"] for p in pipeline.page_texts(pdf_result, {})] == [1]  # scanned page untranscribed → skipped


def test_rate_limit():
    subject = "rate-limit-test-user"
    assert not any(extract_document.rate_limited(subject) for _ in range(extract_document.RATE_LIMIT))
    assert extract_document.rate_limited(subject)


def _rsa_jwk_and_signer():
    import jwt
    from cryptography.hazmat.primitives.asymmetric import rsa

    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(private.public_key()))
    public_jwk.pop("kid", None)  # Convex Auth publishes its key without a kid
    return private, jwt.PyJWK(public_jwk, algorithm="RS256")


def test_convex_tokens_without_kid_verify(monkeypatch):
    """Regression: Convex tokens and JWKS carry no kid; PyJWT's kid lookup failed."""
    import jwt

    site = "https://bold-crow-754.eu-west-1.convex.site"
    monkeypatch.setenv("VITE_CONVEX_SITE_URL", site)
    private, public = _rsa_jwk_and_signer()
    other_private, _ = _rsa_jwk_and_signer()

    class FakeClient:
        def get_signing_keys(self):
            return [public]

    extract_document._jwks_clients.clear()
    extract_document._jwks_clients[site] = FakeClient()

    good = jwt.encode({"sub": "user|1", "iss": site, "aud": "convex", "exp": 4102444800}, private, algorithm="RS256")
    assert "kid" not in jwt.get_unverified_header(good)
    assert extract_document.verify_token(f"Bearer {good}")["sub"] == "user|1"

    forged = jwt.encode({"sub": "user|1", "iss": site, "exp": 4102444800}, other_private, algorithm="RS256")
    assert extract_document.verify_token(f"Bearer {forged}") is None
    wrong_issuer = jwt.encode({"sub": "user|1", "iss": "https://evil.example", "exp": 4102444800}, private, algorithm="RS256")
    assert extract_document.verify_token(f"Bearer {wrong_issuer}") is None
    expired = jwt.encode({"sub": "user|1", "iss": site, "exp": 1}, private, algorithm="RS256")
    assert extract_document.verify_token(f"Bearer {expired}") is None
    extract_document._jwks_clients.clear()


def test_unsigned_token_is_rejected(monkeypatch):
    monkeypatch.setenv("VITE_CONVEX_SITE_URL", "https://bold-crow-754.eu-west-1.convex.site")
    assert extract_document.verify_token("") is None
    assert extract_document.verify_token("Bearer not.a.jwt") is None
