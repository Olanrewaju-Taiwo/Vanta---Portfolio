"""
_docextract.py — Vanta's standard document extraction pipeline (PRD FR-1.1).

    1. Document upload       PDF or DOCX (fetched from Convex storage)
    2. Extraction            PDF  → PyMuPDF, page by page; a page with no text
                                    layer is rendered to an image for OCR
                             DOCX → python-docx, paragraphs and tables in order
    3. Interpretation        Opus 5.5 (claude-opus-5-5) reads the text and the
                             page images, reasons over them and extracts
    4. Structured output     JSON validated against EXTRACTION_SCHEMA

OCR note: PyMuPDF's own OCR needs a Tesseract install, which serverless hosts
do not have. Scanned pages are therefore rendered with PyMuPDF and read by
Opus 5.5's vision instead; if Tesseract is present (TESSDATA_PREFIX set),
PyMuPDF OCR is tried first.

The leading underscore keeps Vercel from exposing this module as a route.
"""

from __future__ import annotations

import base64
import io
import json
import os
from dataclasses import dataclass, field
from urllib.parse import urlparse

MODEL = "claude-opus-5-5"
PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

MAX_BYTES = 50 * 1024 * 1024          # 50 MB per file
MAX_PDF_PAGES = 600                   # API document page ceiling
MAX_OCR_PAGES = 20                    # page images sent per request
MAX_TEXT_CHARS = 2_000_000            # ~500k tokens; larger files are refused, not truncated
MIN_TEXT_CHARS_PER_PAGE = 25          # below this a PDF page is treated as scanned
OCR_DPI = 150


class ExtractionError(Exception):
    """A problem the caller should see (bad input, unsupported file, refusal)."""


@dataclass
class Page:
    number: int | None                # 1-based; None for DOCX (no fixed pages)
    text: str = ""
    image_png: bytes | None = None    # set when the page needs OCR
    ocr: bool = False


@dataclass
class Extracted:
    kind: str                         # "pdf" | "docx"
    pages: list[Page] = field(default_factory=list)
    page_count: int | None = None
    skipped_ocr_pages: list[int] = field(default_factory=list)


# ── 1. Input checks ──────────────────────────────────────────────────────────

def is_allowed_file_url(file_url: str, convex_url: str | None) -> bool:
    """Only https URLs on this deployment's own Convex host may be fetched.

    The browser hands us a signed storage URL; anything else would let a caller
    point the server at arbitrary hosts (SSRF).
    """
    try:
        target = urlparse(file_url)
    except ValueError:
        return False
    # SharePoint files (convex/sharepoint.ts) arrive as Graph's short-lived,
    # pre-authenticated download URLs on the tenant's *.sharepoint.com host.
    host = (target.hostname or "").lower()
    if target.scheme == "https" and host.endswith(".sharepoint.com") and host.count(".") >= 2:
        return True
    if not convex_url:
        return False
    try:
        allowed = urlparse(convex_url)
    except ValueError:
        return False
    return (
        target.scheme == "https"
        and bool(target.hostname)
        and target.hostname == allowed.hostname
        and target.path.startswith("/api/storage/")
    )


def detect_kind(mime_type: str | None, file_name: str | None, data: bytes) -> str:
    name = (file_name or "").lower()
    if mime_type == PDF_MIME or name.endswith(".pdf") or data[:5] == b"%PDF-":
        return "pdf"
    if mime_type == DOCX_MIME or name.endswith(".docx"):
        return "docx"
    raise ExtractionError("Only PDF and DOCX files can be extracted.")


# ── 2. Extraction ────────────────────────────────────────────────────────────

def _tesseract_ocr(page) -> str:
    """PyMuPDF OCR when Tesseract is installed; empty string otherwise."""
    if not os.environ.get("TESSDATA_PREFIX"):
        return ""
    try:
        return page.get_textpage_ocr(dpi=300, full=True).extractText().strip()
    except Exception:  # Tesseract missing or failed: fall back to vision
        return ""


def extract_pdf(data: bytes) -> Extracted:
    import fitz  # PyMuPDF

    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise ExtractionError(f"Could not open PDF: {exc}") from exc
    if doc.needs_pass:
        raise ExtractionError("The PDF is password-protected.")
    if doc.page_count > MAX_PDF_PAGES:
        raise ExtractionError(f"The PDF has {doc.page_count} pages; the limit is {MAX_PDF_PAGES}.")

    out = Extracted(kind="pdf", page_count=doc.page_count)
    ocr_used = 0
    for index, page in enumerate(doc):
        number = index + 1
        text = page.get_text("text").strip()
        if len(text) >= MIN_TEXT_CHARS_PER_PAGE:
            out.pages.append(Page(number=number, text=text))
            continue
        tesseract_text = _tesseract_ocr(page)
        if len(tesseract_text) >= MIN_TEXT_CHARS_PER_PAGE:
            out.pages.append(Page(number=number, text=tesseract_text, ocr=True))
            continue
        if ocr_used >= MAX_OCR_PAGES:
            out.skipped_ocr_pages.append(number)
            out.pages.append(Page(number=number, text=text))
            continue
        png = page.get_pixmap(dpi=OCR_DPI).tobytes("png")
        out.pages.append(Page(number=number, text=text, image_png=png, ocr=True))
        ocr_used += 1
    return out


def extract_docx(data: bytes) -> Extracted:
    import docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    try:
        document = docx.Document(io.BytesIO(data))
    except Exception as exc:
        raise ExtractionError(f"Could not open DOCX: {exc}") from exc

    lines: list[str] = []
    # Walk the body in order so tables stay where they sit between paragraphs.
    for child in document.element.body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            paragraph = Paragraph(child, document)
            text = paragraph.text.strip()
            if not text:
                continue
            style = (paragraph.style.name if paragraph.style is not None else "") or ""
            if style.startswith("Heading"):
                level = "".join(ch for ch in style if ch.isdigit()) or "1"
                lines.append(f"{'#' * min(int(level), 6)} {text}")
            else:
                lines.append(text)
        elif tag == "tbl":
            table = Table(child, document)
            for row in table.rows:
                cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
                lines.append(" | ".join(cells))
            lines.append("")
    return Extracted(kind="docx", pages=[Page(number=None, text="\n".join(lines).strip())], page_count=None)


def extract(data: bytes, mime_type: str | None, file_name: str | None) -> Extracted:
    if len(data) > MAX_BYTES:
        raise ExtractionError("The file is larger than 50 MB.")
    kind = detect_kind(mime_type, file_name, data)
    result = extract_pdf(data) if kind == "pdf" else extract_docx(data)
    total = sum(len(p.text) for p in result.pages)
    if total > MAX_TEXT_CHARS:
        raise ExtractionError("The document is too long to interpret in one pass; split it and upload the parts.")
    if total == 0 and not any(p.image_png for p in result.pages):
        raise ExtractionError("No text could be read from the document.")
    return result


# ── 3. Interpretation request ────────────────────────────────────────────────

_PAGE_REF = {"type": "integer", "description": "1-based page number; 0 when unknown or the file has no pages (DOCX)"}

EXTRACTION_SCHEMA: dict = {
    "type": "object",
    "properties": {
        "document_type": {
            "type": "string",
            "enum": ["board_deck", "investor_update", "financial_report", "pitch_deck",
                     "legal", "mpr_input", "other"],
        },
        "title": {"type": "string"},
        "company": {"type": "string", "description": "Company or initiative the document is about; empty if unclear"},
        "period": {"type": "string", "description": "Reporting period as YYYY-MM, YYYY-Qn or YYYY; empty if none"},
        "summary": {"type": "string", "description": "3-5 sentence plain-English summary"},
        "key_metrics": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "value": {"type": "string", "description": "As written in the document, with currency"},
                    "unit": {"type": "string"},
                    "period": {"type": "string"},
                    "page": _PAGE_REF,
                },
                "required": ["name", "value", "unit", "period", "page"],
                "additionalProperties": False,
            },
        },
        "risks": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"description": {"type": "string"}, "page": _PAGE_REF},
                "required": ["description", "page"],
                "additionalProperties": False,
            },
        },
        "idea_fields": {
            "type": "object",
            "description": "Venture-idea fields; empty strings when the document is not an idea or pitch",
            "properties": {
                "problem": {"type": "string"},
                "solution": {"type": "string"},
                "target_customer": {"type": "string"},
                "go_to_market": {"type": "string"},
                "monetization": {"type": "string"},
                "sector": {"type": "string"},
            },
            "required": ["problem", "solution", "target_customer", "go_to_market", "monetization", "sector"],
            "additionalProperties": False,
        },
        "confidence": {"type": "string", "enum": ["low", "medium", "high"]},
        "scanned_pages": {
            "type": "array",
            "description": "Plain-text transcription of every page marked as scanned (provided as an image); empty list when there are none",
            "items": {
                "type": "object",
                "properties": {"page": {"type": "integer"}, "text": {"type": "string"}},
                "required": ["page", "text"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["document_type", "title", "company", "period", "summary",
                 "key_metrics", "risks", "idea_fields", "confidence", "scanned_pages"],
    "additionalProperties": False,
}

SYSTEM_PROMPT = (
    "You read documents filed against initiatives in Vanta, the venture portfolio platform of "
    "Trium Limited (Nigeria). Interpret the document, reason about what it says, and extract it into "
    "the required structure.\n"
    "- Use only what the document states. Never invent figures, names or dates.\n"
    "- Copy metric values exactly as written, including currency (e.g. NGN, USD) and units.\n"
    "- Cite the page each metric or risk came from using the page markers. Use 0 when the "
    "document has no page markers or the page is unclear.\n"
    "- Pages marked as scanned are provided as images: read them as you would the text, and "
    "transcribe each one into scanned_pages so it can be searched later.\n"
    "- Use empty strings or empty lists for anything the document does not contain."
)


def build_content(extracted: Extracted, file_name: str, initiative: str | None) -> list[dict]:
    """Messages-API content blocks: page-marked text, with scanned pages as images."""
    header = [f"File: {file_name or 'untitled'}", f"Format: {extracted.kind.upper()}"]
    if extracted.page_count:
        header.append(f"Pages: {extracted.page_count}")
    if initiative:
        header.append(f"Filed under initiative: {initiative}")
    if extracted.skipped_ocr_pages:
        header.append("Scanned pages not included (image limit reached): "
                      + ", ".join(map(str, extracted.skipped_ocr_pages)))

    blocks: list[dict] = []
    buffer: list[str] = ["\n".join(header)]

    def flush() -> None:
        if buffer:
            blocks.append({"type": "text", "text": "\n\n".join(buffer)})
            buffer.clear()

    for page in extracted.pages:
        marker = f"=== Page {page.number} ===" if page.number else "=== Document text ==="
        if page.image_png:
            buffer.append(f"=== Page {page.number} (scanned; read from the image below) ===")
            flush()
            blocks.append({
                "type": "image",
                "source": {"type": "base64", "media_type": "image/png",
                           "data": base64.b64encode(page.image_png).decode("ascii")},
            })
        else:
            label = f"=== Page {page.number} (OCR) ===" if page.ocr else marker
            buffer.append(f"{label}\n{page.text}")
    buffer.append("Extract this document into the required structure.")
    flush()
    return blocks


def interpret(client, extracted: Extracted, file_name: str, initiative: str | None = None) -> tuple[dict, dict]:
    """Send the extraction to Opus 5.5 and return (structured_output, meta)."""
    response = client.beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        # Refusal fallback: on a policy decline the API re-runs the request on a
        # fallback model inside the same call.
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        thinking={"type": "adaptive"},
        output_config={
            "effort": "medium",
            "format": {"type": "json_schema", "schema": EXTRACTION_SCHEMA},
        },
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": build_content(extracted, file_name, initiative)}],
    )
    if response.stop_reason == "refusal":
        raise ExtractionError("The model declined to process this document.")
    if response.stop_reason == "max_tokens":
        raise ExtractionError("The structured output was cut off; try a shorter document.")
    text = "".join(block.text for block in response.content if block.type == "text")
    try:
        output = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ExtractionError("The model returned output that was not valid JSON.") from exc

    usage = response.usage
    meta = {
        "model": response.model,
        "input_tokens": getattr(usage, "input_tokens", None),
        "output_tokens": getattr(usage, "output_tokens", None),
    }
    return output, meta


MAX_PAGE_TEXT_CHARS = 20_000   # per page sent back for search indexing


def page_texts(extracted: Extracted, output: dict) -> list[dict]:
    """Searchable text per page for the Document Q&A index.

    Text-layer pages come from PyMuPDF / python-docx; scanned pages come from
    Opus 5.5's transcription in the structured output. DOCX has no fixed
    pages, so its single entry carries page None and is split into sections
    by the indexer.
    """
    scanned = {}
    for item in output.get("scanned_pages") or []:
        if isinstance(item, dict) and isinstance(item.get("page"), int) and str(item.get("text") or "").strip():
            scanned[item["page"]] = str(item["text"])
    out = []
    for page in extracted.pages:
        text = page.text if page.text.strip() else scanned.get(page.number or -1, "")
        if text.strip():
            out.append({"page": page.number, "text": text[:MAX_PAGE_TEXT_CHARS]})
    return out


def page_report(extracted: Extracted) -> list[dict]:
    return [
        {"page": p.number, "chars": len(p.text), "ocr": p.ocr, "image": p.image_png is not None}
        for p in extracted.pages
    ]
