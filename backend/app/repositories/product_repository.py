"""Repository handling Product and ProductIngredient database queries."""

from typing import List, Optional
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.product import Product, ProductIngredient
from app.models.clinical import ClinicalInformation


class ProductRepository:
    """Encapsulates data operations for products and their formulations."""

    def __init__(self, session: AsyncSession):
        self.session = session

    def _is_postgres(self) -> bool:
        try:
            bind = self.session.get_bind()
            return bind is not None and bind.dialect.name == "postgresql"
        except Exception:
            return False

    async def get_by_id(self, product_id: str) -> Optional[Product]:
        """Fetches product by ID or normalized slug with eager loading."""
        stmt = (
            select(Product)
            .where(
                (Product.id == product_id)
                | (Product.brand_name.ilike(product_id.replace("-", " ")))
            )
            .options(
                selectinload(Product.compositions).selectinload(ProductIngredient.ingredient)
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_brand_name(self, brand_name: str) -> Optional[Product]:
        """Exact match lookup on brand name."""
        stmt = (
            select(Product)
            .where(Product.brand_name.ilike(brand_name))
            .options(
                selectinload(Product.compositions).selectinload(ProductIngredient.ingredient)
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def search(self, query: str, limit: int = 10) -> List[Product]:
        """Performs case-insensitive search on brand names and active ingredient names."""
        from app.models.product import Ingredient
        cleaned = query.strip()
        escaped = cleaned.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        match_expr = (Product.brand_name.ilike(f"%{escaped}%", escape="\\")) | (
            Ingredient.preferred_name.ilike(f"%{escaped}%", escape="\\")
        )
        if self._is_postgres() and len(cleaned) >= 3:
            match_expr = match_expr | Product.brand_name.bool_op("%")(cleaned)

        stmt = (
            select(Product)
            .outerjoin(Product.compositions)
            .outerjoin(ProductIngredient.ingredient)
            .where(match_expr)
            .options(
                selectinload(Product.compositions).selectinload(ProductIngredient.ingredient)
            )
            .distinct()
        )
        if self._is_postgres() and len(cleaned) >= 3:
            stmt = stmt.order_by(func.similarity(Product.brand_name, cleaned).desc())
        stmt = stmt.limit(limit)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_clinical_info(self, product_id: str, ingredient_ids: List[str]) -> List[ClinicalInformation]:
        """Fetches clinical monographs associated with product or its ingredients."""
        subject_ids = [product_id] + ingredient_ids
        stmt = (
            select(ClinicalInformation)
            .where(ClinicalInformation.subject_id.in_(subject_ids))
            .options(selectinload(ClinicalInformation.source))
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def find_matching_candidates(
        self,
        tokens: List[str],
        ingredient_ids: Optional[List[str]] = None,
        limit: int = 25,
    ) -> List[Product]:
        """Indexed candidate lookup by brand tokens or linked ingredient IDs (avoids full-table scan)."""
        conditions = []
        seen_tokens = set()
        use_trgm = self._is_postgres()
        for raw_tok in tokens:
            tok = raw_tok.strip()
            if len(tok) < 3 or tok.lower() in seen_tokens:
                continue
            seen_tokens.add(tok.lower())
            escaped = tok.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            conditions.append(Product.brand_name.ilike(f"%{escaped}%", escape="\\"))
            if use_trgm and len(tok) >= 4:
                conditions.append(Product.brand_name.bool_op("%")(tok))
            if len(seen_tokens) >= 12:
                break

        if ingredient_ids:
            conditions.append(ProductIngredient.ingredient_id.in_(ingredient_ids))

        if not conditions:
            return []

        stmt = (
            select(Product)
            .outerjoin(Product.compositions)
            .where(or_(*conditions))
            .options(
                selectinload(Product.compositions).selectinload(ProductIngredient.ingredient)
            )
            .distinct()
            .limit(limit)
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
