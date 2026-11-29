"""Router aggregation for API v1."""

from fastapi import APIRouter
from app.api.v1.endpoints import (
    account,
    auth as auth_endpoints,
    health,
    analyses,
    products,
    comparisons,
    interactions,
    personalization,
    feedback,
)

api_router = APIRouter()

api_router.include_router(health.router, prefix="/health", tags=["System & Health"])
api_router.include_router(auth_endpoints.router, prefix="/auth", tags=["Auth"])
api_router.include_router(analyses.router, prefix="/analyses", tags=["Analyses"])
api_router.include_router(products.router, prefix="/products", tags=["Products Catalog"])
api_router.include_router(comparisons.router, prefix="/comparisons", tags=["Comparisons"])
api_router.include_router(interactions.router, prefix="/interactions", tags=["Interactions"])
api_router.include_router(personalization.router, prefix="/personalize", tags=["Personalization"])
api_router.include_router(feedback.router, prefix="/feedback", tags=["NoSQL Feedback (MongoDB)"])
api_router.include_router(account.router, prefix="/account", tags=["Account & Privacy"])
