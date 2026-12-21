from fastapi import APIRouter, Depends

from app.config.security import require_authenticated_user
from app.interfaces.api.v1.routes import document_search_routes, health_routes

api_router = APIRouter()
api_router.include_router(health_routes.router, prefix="/api/v1", tags=["health"])
api_router.include_router(
    document_search_routes.router,
    prefix="/api/v1/documents",
    tags=["document-search"],
    responses={
        401: {"description": "Access token missing or invalid"},
        503: {"description": "Identity or database unavailable"},
    },
    dependencies=[Depends(require_authenticated_user)],
)
