"""Add priority_proof_id to tokens for proof upload.

Revision ID: f03_proof_upload
Revises: e91a42b7c603
"""
from alembic import op
import sqlalchemy as sa

revision = "f03_proof_upload"
down_revision = "e91a42b7c603"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "tokens",
        sa.Column("priority_proof_id", sa.String(255), nullable=True, index=True),
    )


def downgrade():
    op.drop_column("tokens", "priority_proof_id")