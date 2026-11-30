# ai-qms

AI-assisted queue management platform for service-oriented organizations — hospitals, banks, universities, and government offices. Real-time queue tracking, ML-based wait-time prediction, and a WhatsApp channel for customer notifications.


## Quick start

Requires Docker + Docker Compose. Brings up Postgres, the FastAPI backend, and the Next.js frontend.

```bash
cp .env.example content to a new .env file (for now, since there is no production level secrets right now)   # optional — sensible defaults are built into docker-compose.yml
docker compose up --build
```

- Backend health check: http://localhost:8000/health
- Frontend landing page: http://localhost:3000

Local ports: Postgres `5432`, backend `8000`, frontend `3000`.

While testing frontend, try to use two (or three) browsers to test staff, admin, and token workflows (for realtime updates). 

## Accessibility priority proof

Hospital tokens that request elderly/disability priority need a proof file before staff can approve them:

- Accepted files: PDF, JPG, JPEG, PNG, max 5 MB; one proof per token.
- Staff/admin can upload at issuance or from the token review panel.
- Customers can upload at `/proof-upload?token=...&institution=...`, verified by the token's CNIC or intake phone number.
- Staff must open the proof through its 5-minute signed URL before the approve action is accepted.
- Proofs are stored in Cloudinary as authenticated (private) assets. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`; the API key needs asset **create** permission, and PDF/ZIP delivery must be enabled in the Cloudinary console.
- Tokens without proof can still be rejected or returned to normal; only approval waits for a proof.

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m unittest discover -s tests -p "test_intake_priority.py"
```
