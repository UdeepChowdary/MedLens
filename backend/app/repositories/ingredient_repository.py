"""Repository handling Canonical Ingredient and Alias lookup queries."""

from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.product import Ingredient, IngredientAlias


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class IngredientRepository:
    """Encapsulates data operations for chemical ingredients and alias resolution."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_id(self, ingredient_id: str) -> Optional[Ingredient]:
        """Fetches ingredient by primary key ID."""
        stmt = (
            select(Ingredient)
            .where(Ingredient.id == ingredient_id)
            .options(selectinload(Ingredient.aliases))
        )
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def find_canonical_by_alias(self, alias_text: str) -> Optional[Ingredient]:
        """Resolves alias string to canonical INN ingredient via verified aliases."""
        clean_raw = alias_text.strip()
        clean_alias = clean_raw.lower()
        stmt = (
            select(Ingredient)
            .outerjoin(IngredientAlias, Ingredient.id == IngredientAlias.ingredient_id)
            .where(
                (Ingredient.preferred_name.ilike(clean_raw))
                | (IngredientAlias.normalized_alias == clean_alias)
                | (IngredientAlias.alias_text.ilike(clean_raw))
            )
            .options(selectinload(Ingredient.aliases))
            .distinct()
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def search(self, query: str, limit: int = 10) -> List[Ingredient]:
        """Searches canonical ingredients by preferred name."""
        escaped = _escape_like(query.strip())
        stmt = (
            select(Ingredient)
            .where(Ingredient.preferred_name.ilike(f"%{escaped}%", escape="\\"))
            .options(selectinload(Ingredient.aliases))
            .limit(limit)
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_all_aliases(self) -> List[IngredientAlias]:
        """Fetches all ingredient aliases with their parent canonical ingredient loaded."""
        stmt = select(IngredientAlias).options(selectinload(IngredientAlias.ingredient))
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_all_with_aliases(self) -> List[Ingredient]:
        """Fetches all canonical ingredients along with their aliases."""
        stmt = select(Ingredient).options(selectinload(Ingredient.aliases))
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
