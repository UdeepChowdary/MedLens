"""002_sync_schema_with_models

Revision ID: 002_sync_schema_with_models
Revises: 001_initial_relational_schema
Create Date: 2026-11-28 15:48:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "002_sync_schema_with_models"
down_revision: Union[str, None] = "001_initial_relational_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Sync analyses columns added after initial migration
    with op.batch_alter_table("analyses") as batch_op:
        batch_op.add_column(sa.Column("session_id", sa.String(length=128), nullable=True))
        batch_op.add_column(sa.Column("report_json", sa.Text(), nullable=True))
        batch_op.create_index("ix_analyses_session_id", ["session_id"], unique=False)
        batch_op.create_index("ix_analyses_created_at", ["created_at"], unique=False)

    # 2. Add external_reference_cache table
    op.create_table(
        "external_reference_cache",
        sa.Column("key", sa.String(length=255), nullable=False),
        sa.Column("source", sa.String(length=50), nullable=False),
        sa.Column("drug_name", sa.String(length=150), nullable=False),
        sa.Column("data_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("key"),
    )
    op.create_index(op.f("ix_external_reference_cache_source"), "external_reference_cache", ["source"], unique=False)
    op.create_index(op.f("ix_external_reference_cache_drug_name"), "external_reference_cache", ["drug_name"], unique=False)
    op.create_index(op.f("ix_external_reference_cache_expires_at"), "external_reference_cache", ["expires_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_external_reference_cache_expires_at"), table_name="external_reference_cache")
    op.drop_index(op.f("ix_external_reference_cache_drug_name"), table_name="external_reference_cache")
    op.drop_index(op.f("ix_external_reference_cache_source"), table_name="external_reference_cache")
    op.drop_table("external_reference_cache")

    with op.batch_alter_table("analyses") as batch_op:
        batch_op.drop_index("ix_analyses_created_at")
        batch_op.drop_index("ix_analyses_session_id")
        batch_op.drop_column("report_json")
        batch_op.drop_column("session_id")
