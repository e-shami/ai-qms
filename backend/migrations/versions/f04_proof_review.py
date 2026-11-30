"""Add proof review columns to tokens.

Revision ID: f04_proof_review
Revises: f03_proof_upload
"""
from alembic import op
import sqlalchemy as sa

revision = "f04_proof_review"
down_revision = "f03_proof_upload"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "tokens",
        sa.Column("priority_proof_viewed_by", sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        "fk_tokens_priority_proof_viewed_by_users",
        "tokens",
        "users",
        ["priority_proof_viewed_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column(
        "tokens",
        sa.Column("priority_proof_viewed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade():
    op.drop_column("tokens", "priority_proof_viewed_at")
    op.drop_constraint(
        "fk_tokens_priority_proof_viewed_by_users", "tokens", type_="foreignkey"
    )
    op.drop_column("tokens", "priority_proof_viewed_by")
