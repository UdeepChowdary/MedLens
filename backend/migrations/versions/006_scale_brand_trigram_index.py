"""006_scale_brand_trigram_index

Revision ID: 006_scale_brand_trigram_index
Revises: 005_tz_aware_reference_cache
Create Date: 2026-12-04 16:55:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "006_scale_brand_trigram_index"
down_revision: Union[str, None] = "005_tz_aware_reference_cache"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    if is_pg:
        op.execute(sa.text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))

    with op.batch_alter_table("products") as batch_op:
        batch_op.add_column(
            sa.Column(
                "is_curated",
                sa.Boolean(),
                server_default=sa.true(),
                nullable=False,
            )
        )

    if is_pg:
        op.create_index(
            "ix_products_brand_trgm",
            "products",
            ["brand_name"],
            unique=False,
            postgresql_using="gin",
            postgresql_ops={"brand_name": "gin_trgm_ops"},
        )
    else:
        op.create_index("ix_products_brand_trgm", "products", ["brand_name"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_products_brand_trgm", table_name="products")
    with op.batch_alter_table("products") as batch_op:
        batch_op.drop_column("is_curated")
