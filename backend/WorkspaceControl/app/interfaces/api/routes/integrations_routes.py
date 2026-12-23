from typing import Literal

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config.security import PrincipalContext, get_current_principal, get_db_session
from app.domain.ai_integrations import (
    delete_groq_credentials,
    get_groq_settings,
    list_groq_models,
    patch_groq_settings,
    put_groq_credentials,
    test_groq_connection,
)
from app.domain.ollama_integrations import (
    get_active_ai_provider,
    get_ollama_pull_status,
    get_ollama_settings,
    list_ollama_models,
    patch_active_ai_provider,
    patch_ollama_settings,
    start_ollama_pull,
    test_ollama_connection,
)

router = APIRouter(prefix="/integrations")


class GroqParamsPatch(BaseModel):
    max_tokens: int | None = Field(default=None, ge=64, le=8192)
    temperature: float | None = Field(default=None, ge=0.0, le=1.5)
    timeout_seconds: int | None = Field(default=None, ge=5, le=180)


class GroqSettingsPatch(BaseModel):
    model: str | None = Field(default=None, min_length=2, max_length=128)
    params: GroqParamsPatch | None = None


class GroqCredentialsPut(BaseModel):
    api_key: str = Field(min_length=8, max_length=512)


class GroqTestRequest(BaseModel):
    model: str | None = Field(default=None, min_length=2, max_length=128)


class ActiveProviderPatch(BaseModel):
    active_provider: Literal["groq", "ollama"]


class OllamaParamsPatch(BaseModel):
    max_tokens: int | None = Field(default=None, ge=64, le=8192)
    temperature: float | None = Field(default=None, ge=0.0, le=1.5)
    timeout_seconds: int | None = Field(default=None, ge=10, le=300)


class OllamaSettingsPatch(BaseModel):
    base_url: str | None = Field(default=None, max_length=256)
    model: str | None = Field(default=None, max_length=128)
    params: OllamaParamsPatch | None = None


class OllamaPullRequest(BaseModel):
    model: str = Field(max_length=128)


class OllamaTestRequest(BaseModel):
    model: str | None = Field(default=None, max_length=128)


@router.get("/ai/provider/")
def api_get_active_provider(
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return get_active_ai_provider(session, principal)


@router.patch("/ai/provider/")
def api_patch_active_provider(
    payload: ActiveProviderPatch,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return patch_active_ai_provider(session, principal, payload.active_provider)


@router.get("/groq/")
def api_get_groq_settings(
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return get_groq_settings(session, principal)


@router.patch("/groq/")
def api_patch_groq_settings(
    payload: GroqSettingsPatch,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return patch_groq_settings(
        session,
        principal,
        model=payload.model,
        params=payload.params.model_dump(exclude_none=True) if payload.params else None,
    )


@router.put("/groq/credentials/")
def api_put_groq_credentials(
    payload: GroqCredentialsPut,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return put_groq_credentials(session, principal, payload.api_key.strip())


@router.delete("/groq/credentials/")
def api_delete_groq_credentials(
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return delete_groq_credentials(session, principal)


@router.get("/groq/models/")
def api_list_groq_models(
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return list_groq_models(session, principal)


@router.post("/groq/test/")
def api_test_groq_connection(
    response: Response,
    payload: GroqTestRequest | None = None,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return test_groq_connection(session, principal, model_override=payload.model if payload else None)


@router.get("/ollama/")
def api_get_ollama_settings(
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return get_ollama_settings(session, principal)


@router.patch("/ollama/")
def api_patch_ollama_settings(
    payload: OllamaSettingsPatch,
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return patch_ollama_settings(
        session,
        principal,
        base_url=payload.base_url,
        model=payload.model,
        params=payload.params.model_dump(exclude_none=True) if payload.params else None,
    )


@router.get("/ollama/models/")
def api_list_ollama_models(
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return list_ollama_models(session, principal)


@router.post("/ollama/pull/", status_code=status.HTTP_202_ACCEPTED)
def api_start_ollama_pull(
    payload: OllamaPullRequest,
    request: Request,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> JSONResponse:
    database = getattr(request.app.state, "database", None)
    result = start_ollama_pull(session, database, principal, payload.model)
    return JSONResponse(
        content=result,
        status_code=status.HTTP_202_ACCEPTED,
        headers={"Cache-Control": "no-store"},
    )


@router.get("/ollama/pull/status/")
def api_get_ollama_pull_status(
    response: Response,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return get_ollama_pull_status(session, principal)


@router.post("/ollama/test/")
def api_test_ollama_connection(
    response: Response,
    payload: OllamaTestRequest | None = None,
    principal: PrincipalContext = Depends(get_current_principal),
    session: Session = Depends(get_db_session),
) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return test_ollama_connection(session, principal, model_override=payload.model if payload else None)
