"""Private proof storage for accessibility-priority tokens.

Proof files are uploaded to Cloudinary as authenticated assets and are only
reachable through short-lived signed URLs generated for staff review.
"""
from __future__ import annotations

import logging
import time

import cloudinary
import cloudinary.uploader
import cloudinary.utils
from fastapi import HTTPException, UploadFile

from app.config import settings

PROOF_MAX_BYTES = 5 * 1024 * 1024
PROOF_URL_TTL_SECONDS = 300
PROOF_EXTENSIONS = (".pdf", ".jpg", ".jpeg", ".png")

logger = logging.getLogger(__name__)


def configure() -> None:
    """Cloudinary credentials are required for any proof operation."""
    if not (
        settings.CLOUDINARY_CLOUD_NAME
        and settings.CLOUDINARY_API_KEY
        and settings.CLOUDINARY_API_SECRET
    ):
        raise HTTPException(
            status_code=503,
            detail="Proof storage is not configured",
        )
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True,
    )


async def read_contents(file: UploadFile) -> bytes:
    """Read at most the allowed size so a huge upload cannot exhaust memory."""
    declared_size = getattr(file, "size", None)
    if declared_size is not None and declared_size > PROOF_MAX_BYTES:
        raise HTTPException(
            status_code=400,
            detail="File too large. Maximum size is 5 MB.",
        )
    contents = await file.read(PROOF_MAX_BYTES + 1)
    if len(contents) > PROOF_MAX_BYTES:
        raise HTTPException(
            status_code=400,
            detail="File too large. Maximum size is 5 MB.",
        )
    return contents


def validate(contents: bytes, filename: str) -> tuple[str, str, str]:
    """Validate a proof file and return (resource_type, format, extension)."""
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(contents) > PROOF_MAX_BYTES:
        raise HTTPException(
            status_code=400,
            detail="File too large. Maximum size is 5 MB.",
        )
    lower_name = filename.lower()
    if lower_name.endswith(".pdf"):
        return "raw", "pdf", ".pdf"
    if lower_name.endswith((".jpg", ".jpeg")):
        return "image", "jpg", ".jpg"
    if lower_name.endswith(".png"):
        return "image", "png", ".png"
    raise HTTPException(
        status_code=400,
        detail="Invalid file type. Only PDF, JPG, JPEG, PNG are allowed.",
    )


def upload(
    contents: bytes, filename: str, institution_id: int, token_id: int
) -> str:
    """Upload one authenticated proof asset and return its stored public id."""
    resource_type, upload_format, extension = validate(contents, filename)
    base_id = f"priority-proofs/{institution_id}/{token_id}"
    # Raw public ids include the extension; image ids do not.
    public_id = f"{base_id}{extension}" if resource_type == "raw" else base_id

    configure()
    try:
        result = cloudinary.uploader.upload(
            contents,
            public_id=public_id,
            resource_type=resource_type,
            type="authenticated",
            format=upload_format,
            overwrite=True,
            invalidate=True,
        )
    except Exception as exc:  # pragma: no cover - network/provider failure
        logger.error("Cloudinary upload failed: %s", exc)
        raise HTTPException(
            status_code=502,
            detail="Proof upload failed. Please try again.",
        ) from exc

    stored_id = result["public_id"]
    # Keep the format in the id so a signed URL can be rebuilt later.
    if resource_type == "image" and not stored_id.lower().endswith(
        f".{upload_format}"
    ):
        stored_id = f"{stored_id}.{upload_format}"
    return stored_id


def _resource(proof_id: str) -> tuple[str, str, str]:
    """Return (public_id, format, resource_type) for URL signing."""
    if proof_id.lower().endswith(".pdf"):
        return proof_id, "pdf", "raw"
    name = proof_id.rsplit("/", 1)[-1]
    if "." in name:
        public_id, upload_format = proof_id.rsplit(".", 1)
        return public_id, upload_format.lower(), "image"
    return proof_id, "jpg", "image"


def signed_url(proof_id: str) -> str:
    """Short-lived signed URL for staff proof review."""
    configure()
    public_id, upload_format, resource_type = _resource(proof_id)
    try:
        return cloudinary.utils.private_download_url(
            public_id,
            upload_format,
            resource_type=resource_type,
            type="authenticated",
            expires_at=int(time.time()) + PROOF_URL_TTL_SECONDS,
            attachment=False,
        )
    except Exception as exc:  # pragma: no cover - network/provider failure
        logger.error("Cloudinary signing failed: %s", exc)
        raise HTTPException(
            status_code=502,
            detail="Could not prepare proof link. Please try again.",
        ) from exc
