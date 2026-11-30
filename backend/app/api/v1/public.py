"""Anonymous, rate-limited endpoints for the customer-facing flow.

Institutions opt in to public visibility by being `is_active`; only
active counters are listed. Token lookups return PII-free tickets.
"""
import logging
import re

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Counter, Institution, Token
from app.schemas.counter import PublicCounterOut
from app.schemas.institution import PublicInstitutionOut
from app.schemas.token import (
    PublicProofUploadOut,
    PublicTicketOut,
    PublicTokenIssue,
)
from app.services import proof_service, token_service
from app.services.broadcast import broadcast_queue
from app.services.token_copy import notify_token_copy
from app.utils.rate_limit import (
    public_issue_limiter,
    public_lookup_limiter,
    public_proof_limiter,
)

router = APIRouter(prefix="/public", tags=["public"])


def _client_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _digits(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def _identity_matches(token: Token, cnic: str | None, phone: str | None) -> bool:
    """The uploader must know the 13-digit CNIC or the intake phone number."""
    cnic_digits = _digits(cnic)
    if (
        len(cnic_digits) == 13
        and token.customer_cnic
        and cnic_digits == _digits(token.customer_cnic)
    ):
        return True
    phone_digits = _digits(phone)
    return bool(
        len(phone_digits) >= 7
        and token.customer_phone
        and phone_digits == _digits(token.customer_phone)
    )


def _active_institution(db: Session, institution_id: int) -> Institution:
    institution = db.get(Institution, institution_id)
    if institution is None or not institution.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found"
        )
    return institution


@router.get("/institutions", response_model=list[PublicInstitutionOut])
def list_public_institutions(db: Session = Depends(get_db)) -> list[Institution]:
    return (
        db.execute(
            select(Institution)
            .where(Institution.is_active.is_(True))
            .order_by(Institution.name)
        )
        .scalars()
        .all()
    )


@router.get(
    "/institutions/{institution_id}/counters", response_model=list[PublicCounterOut]
)
def list_public_counters(
    institution_id: int, db: Session = Depends(get_db)
) -> list[Counter]:
    _active_institution(db, institution_id)
    return (
        db.execute(
            select(Counter)
            .where(Counter.institution_id == institution_id, Counter.is_active.is_(True))
            .order_by(Counter.id)
        )
        .scalars()
        .all()
    )


@router.post("/tokens", response_model=PublicTicketOut, status_code=status.HTTP_201_CREATED)
async def issue_public_token(
    payload: PublicTokenIssue,
    request: Request,
    db: Session = Depends(get_db),
) -> PublicTicketOut:
    if not public_issue_limiter.allow(_client_key(request)):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests, try again later",
        )
    institution = _active_institution(db, payload.institution_id)
    counter = db.get(Counter, payload.counter_id)
    if (
        counter is None
        or counter.institution_id != institution.id
        or not counter.is_active
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Counter not found")

    token, _position = token_service.issue_token(
        db,
        institution_id=institution.id,
        counter_id=counter.id,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        customer_cnic=payload.customer_cnic,
        referral_source=payload.referral_source,
        referral_organization=payload.referral_organization,
        requested_priority=payload.requested_priority,
        priority_reason=payload.priority_reason,
    )
    try:
        await broadcast_queue(db, institution.id)
    except Exception:
        logging.getLogger(__name__).warning("Queue broadcast failed after public token issuance")
    ticket = token_service.build_public_ticket(db, token)
    ticket.notification = notify_token_copy(
        consent=payload.whatsapp_copy, public=True, phone=token.customer_phone,
        token_number=token.token_number, counter_name=counter.name,
    )
    return ticket


@router.get("/tokens/{token_number}", response_model=PublicTicketOut)
def get_public_token(
    token_number: str,
    institution_id: int,
    request: Request,
    db: Session = Depends(get_db),
) -> PublicTicketOut:
    if not public_lookup_limiter.allow(_client_key(request)):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests, try again later",
        )
    _active_institution(db, institution_id)
    token = (
        db.execute(
            select(Token)
            .where(
                Token.institution_id == institution_id,
                Token.token_number == token_number,
            )
            .order_by(Token.issued_at.desc(), Token.id.desc())
        )
        .scalars()
        .first()
    )
    if token is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Token not found")
    return token_service.build_public_ticket(db, token)


@router.post(
    "/tokens/{token_number}/priority-proof",
    response_model=PublicProofUploadOut,
)
async def upload_public_priority_proof(
    token_number: str,
    request: Request,
    institution_id: int = Form(...),
    file: UploadFile = File(...),
    cnic: str | None = Form(default=None),
    phone: str | None = Form(default=None),
    db: Session = Depends(get_db),
) -> PublicProofUploadOut:
    """Anonymous proof upload for an accessibility token, identity-checked."""
    if not public_proof_limiter.allow(_client_key(request)):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests, try again later",
        )
    _active_institution(db, institution_id)
    token = (
        db.execute(
            select(Token)
            .where(
                Token.institution_id == institution_id,
                Token.token_number == token_number,
            )
            .order_by(Token.issued_at.desc(), Token.id.desc())
        )
        .scalars()
        .first()
    )
    # One generic response so the endpoint cannot be used to probe tokens.
    not_found = HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Token not found or verification details do not match",
    )
    if token is None or not _identity_matches(token, cnic, phone):
        raise not_found
    if token.requested_priority != "accessibility":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This token did not request accessibility priority",
        )
    if token.priority_review != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Priority review is already complete for this token",
        )

    proof_id = proof_service.upload(
        await proof_service.read_contents(file),
        file.filename or "proof",
        institution_id,
        token.id,
    )
    token.priority_proof_id = proof_id
    # A replacement proof must be viewed again before approval.
    token.priority_proof_viewed_by = None
    token.priority_proof_viewed_at = None
    db.commit()
    try:
        await broadcast_queue(db, institution_id)
    except Exception:
        logging.getLogger(__name__).warning(
            "Queue broadcast failed after proof upload"
        )
    return PublicProofUploadOut(
        token_number=token.token_number,
        priority_review=token.priority_review,
        message="Proof uploaded. Staff will verify it before priority approval.",
    )
