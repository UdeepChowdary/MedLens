"""004_widen_source_id_columns

Revision ID: 004_widen_source_id_columns
Revises: 003_scale_telemetry_embeddings
Create Date: 2026-12-04 09:12:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "004_widen_source_id_columns"
down_revision: Union[str, None] = "003_scale_telemetry_embeddings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("sources") as batch_op:
        batch_op.alter_column(
            "id",
            existing_type=sa.String(length=36),
            type_=sa.String(length=128),
            existing_nullable=False,
        )

    for table_name in ("clinical_information", "drug_interactions", "analysis_sources"):
        with op.batch_alter_table(table_name) as batch_op:
            batch_op.alter_column(
                "source_id",
                existing_type=sa.String(length=36),
                type_=sa.String(length=128),
                existing_nullable=False,
            )


def downgrade() -> None:
    for table_name in ("analysis_sources", "drug_interactions", "clinical_information"):
        with op.batch_alter_table(table_name) as batch_op:
            batch_op.alter_column(
                "source_id",
                existing_type=sa.String(length=128),
                type_=sa.String(length=36),
                existing_nullable=False,
            )

    with op.batch_alter_table("sources") as batch_op:
        batch_op.alter_column(
            "id",
            existing_type=sa.String(length=128),
            type_=sa.String(length=36),
            existing_nullable=False,
        )
