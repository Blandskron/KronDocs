from fastapi import APIRouter

from app.interfaces.api.v1.routes.health_routes import router as health_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router, tags=["health"])
