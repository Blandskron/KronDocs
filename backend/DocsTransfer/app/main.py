import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.config.logging import configure_logging
from app.config.settings import get_settings
from app.infrastructure.database.connection import Database
from app.interfaces.api.router import api_router
from app.interfaces.api.body_limit import RequestBodyLimit
from app.shared.errors import AppError, ConflictError, NotFoundError, ValidationError


settings = get_settings()
logger = logging.getLogger("app.errors")
database = Database(settings.database_url, settings.db_pool_min_size, settings.db_pool_max_size, settings.db_timeout_seconds)


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging(settings.log_level)
    try:
        database.open()
        app.state.database = database
        yield
    finally:
        database.close()


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
app.add_middleware(RequestBodyLimit)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    # Solo lo que usa la web: el diario no descarga archivos ni expone cabeceras propias.
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-CSRFToken"],
)

app.include_router(api_router)


@app.exception_handler(RequestValidationError)
async def request_validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    fields = {"body", "path", "query", "filename", "direction", "status", "progress", "document_id",
              "size_bytes", "metadata", "transfer_id", "limit", "offset"}
    errors = [{
        "loc": [part if isinstance(part, int) or part in fields else "field" for part in error["loc"]],
        "msg": "Invalid request value.", "type": error["type"],
    } for error in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


def _route(request: Request) -> str:
    # Plantilla de ruta, no la URL: un transfer_id o una consulta no deben llegar a los logs.
    route = request.scope.get("route")
    return getattr(route, "path", "unmatched")


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(request: Request, exc: SQLAlchemyError) -> JSONResponse:
    # Solo tipo y SQLSTATE: el texto de SQLAlchemy incluye la sentencia y sus parámetros.
    logger.error("Database operation failed: %s %s %s sqlstate=%s", request.method, _route(request),
                 type(exc).__name__, getattr(getattr(exc, "orig", None), "sqlstate", None))
    return JSONResponse(status_code=500, content={"detail": "Database operation failed."})


@app.exception_handler(NotFoundError)
async def not_found_handler(request: Request, exc: NotFoundError) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(ValidationError)
async def validation_handler(request: Request, exc: ValidationError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(ConflictError)
async def conflict_handler(request: Request, exc: ConflictError) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    logger.error("Application operation failed: %s %s %s", request.method, _route(request), type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "Application operation failed."})
