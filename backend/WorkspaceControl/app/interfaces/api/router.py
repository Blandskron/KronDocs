from fastapi import APIRouter

from app.interfaces.api.routes.audit_routes import router as audit_router
from app.interfaces.api.routes.integrations_routes import router as integrations_router
from app.interfaces.api.routes.workspace_routes import router as workspace_router
from app.interfaces.api.v1.routes.health_routes import router as health_router

api_router = APIRouter()
api_router.include_router(health_router, prefix="/api/v1", tags=["health"])
api_router.include_router(audit_router, prefix="/api", tags=["audit"])
api_router.include_router(integrations_router, prefix="/api", tags=["integrations"])
api_router.include_router(workspace_router, prefix="/api", tags=["workspace"])
