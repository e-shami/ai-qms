"""Live Cloudinary check: upload an authenticated PDF, fetch it, then delete it.

Run from the backend directory (or the backend container) with the
CLOUDINARY_* environment variables set:

    python tests/cloudinary_smoke.py

This verifies that the API key can create assets and that PDF delivery is
enabled for authenticated assets.
"""
from __future__ import annotations

import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import cloudinary.uploader

from app.services import proof_service

SAMPLE_PDF = (
    b"%PDF-1.4\n"
    b"1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
    b"2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\n"
    b"trailer<</Root 1 0 R>>\n%%EOF\n"
)


def main() -> int:
    proof_service.configure()
    public_id = "priority-proofs/_smoke/test-proof.pdf"
    result = cloudinary.uploader.upload(
        SAMPLE_PDF,
        public_id=public_id,
        resource_type="raw",
        type="authenticated",
        format="pdf",
        overwrite=True,
        invalidate=True,
    )
    stored_id = result["public_id"]
    try:
        url = proof_service.signed_url(stored_id)
        with urllib.request.urlopen(url, timeout=30) as response:
            body = response.read()
        print(f"upload ok: {stored_id}")
        print(f"download ok: {response.status}, {len(body)} bytes")
        print("signed url: " + url[:120] + "...")
        return 0
    finally:
        cloudinary.uploader.destroy(
            stored_id, resource_type="raw", type="authenticated", invalidate=True
        )
        print("test asset deleted")


if __name__ == "__main__":
    raise SystemExit(main())
