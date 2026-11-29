"""003_scale_telemetry_embeddings

Revision ID: 003_scale_telemetry_embeddings
Revises: 002_sync_schema_with_models
Create Date: 2026-11-29 02:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "003_scale_telemetry_embeddings"
down_revision: Union[str, None] = "002_sync_schema_with_models"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Async job telemetry columns on analyses
    with op.batch_alter_table("analyses") as batch_op:
        batch_op.add_column(sa.Column("stage", sa.String(length=50), nullable=False, server_default="received"))
        batch_op.add_column(sa.Column("progress_pct", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("error_detail", sa.Text(), nullable=True))

    # 2. Persistent RAG embeddings cache
    op.create_table(
        "monograph_embeddings",
        sa.Column("chunk_id", sa.String(length=128), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("embedding_512_json", sa.Text(), nullable=True),
        sa.Column("embedding_768_json", sa.Text(), nullable=True),
        sa.Column("updated_at", sa.String(length=50), nullable=False),
        sa.PrimaryKeyConstraint("chunk_id"),
    )
    op.create_index(op.f("ix_monograph_embeddings_content_hash"), "monograph_embeddings", ["content_hash"], unique=False)

    # 3. Durable SQL fallback table for feedback records
    op.create_table(
        "feedback_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("session_id", sa.String(length=128), nullable=True),
        sa.Column("analysis_id", sa.String(length=36), nullable=True),
        sa.Column("medicine_name", sa.String(length=255), nullable=True),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("is_verified_by_pharmacist", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("created_at", sa.String(length=50), nullable=False),
        sa.Column("updated_at", sa.String(length=50), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_feedback_records_session_id"), "feedback_records", ["session_id"], unique=False)
    op.create_index(op.f("ix_feedback_records_category"), "feedback_records", ["category"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_feedback_records_category"), table_name="feedback_records")
    op.drop_index(op.f("ix_feedback_records_session_id"), table_name="feedback_records")
    op.drop_table("feedback_records")

    op.drop_index(op.f("ix_monograph_embeddings_content_hash"), table_name="monograph_embeddings")
    op.drop_table("monograph_embeddings")

    with op.batch_alter_table("analyses") as batch_op:
        batch_op.drop_column("error_detail")
        batch_op.drop_column("progress_pct")
        batch_op.drop_column("stage")
