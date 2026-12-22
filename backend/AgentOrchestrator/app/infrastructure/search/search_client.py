"""Read-only HTTP client for DocsSearch with JWT propagation (AG-015)."""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import urlencode
import urllib.request

from app.application.tools.registry import (
    ToolPolicy,
    ToolRegistry,
    ToolSpec,
)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class DocumentSearchHttpClient:
    """Queries DocsSearch GET /api/v1/documents/search propagating the user's JWT."""

    def __init__(
        self,
        base_url: str,
        *,
        timeout_seconds: float = 10.0,
        transport: Any | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout_seconds
        self._transport = transport

    def search(
        self,
        *,
        query: str,
        user_jwt: str,
        limit: int = 10,
        status_filter: str | None = None,
    ) -> dict[str, Any]:
        if not user_jwt or not user_jwt.strip():
            raise PermissionError("Missing user JWT for DocsSearch propagation.")
        safe_limit = max(1, min(int(limit), 20))
        params: dict[str, str] = {"q": (query or "").strip(), "limit": str(safe_limit)}
        if status_filter:
            params["status"] = status_filter.strip()
        url = f"{self._base_url}/api/v1/documents/search?{urlencode(params)}"
        headers = {
            "Authorization": f"Bearer {user_jwt.strip()}",
            "Accept": "application/json",
        }

        if self._transport is not None:
            raw = self._transport(url, headers, self._timeout)
        else:
            req = urllib.request.Request(url, headers=headers, method="GET")
            try:
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())
                with opener.open(req, timeout=self._timeout) as resp:
                    body = resp.read(1024 * 1024 + 1)
                    if len(body) > 1024 * 1024:
                        raise ValueError("Response too large")
                    raw = json.loads(body)
            except (OSError, ValueError) as exc:
                code = getattr(exc, "code", None)
                if code in (401, 403):
                    raise PermissionError("DocsSearch authorization failed.") from None
                raise RuntimeError("DocsSearch request failed.") from None

        if not isinstance(raw, dict):
            raise RuntimeError("Invalid DocsSearch response.")
        items = raw.get("items", raw.get("documents"))
        if not isinstance(items, list):
            raise RuntimeError("Invalid DocsSearch result list.")
        normalized = []
        for item in items[:safe_limit]:
            if isinstance(item, dict) and (item.get("document_id") or item.get("id")):
                normalized.append(
                    {
                        "document_id": str(item.get("document_id") or item.get("id")),
                        "filename": str(item.get("filename") or ""),
                        "status": str(item.get("status") or ""),
                        "snippet": str(item.get("snippet") or item.get("excerpt") or "")[:300],
                    }
                )
        return {"items": normalized, "total": int(raw.get("total", len(normalized)))}


def register_document_search_tools(
    registry: ToolRegistry,
    search_client: DocumentSearchHttpClient,
) -> None:
    """Registers hybrid FTS/trigram discovery from DocsSearch in ToolRegistry."""

    def _handler(args: dict[str, Any], user: dict[str, Any]) -> dict[str, Any]:
        return search_client.search(
            query=str(args.get("query") or ""),
            user_jwt=str(user.get("raw_token") or ""),
            limit=int(args.get("limit") or 10),
            status_filter=args.get("status"),
        )

    registry.register(
        ToolSpec(
            name="search_documents_fts",
            description="Busca documentos autorizados vía DocsSearch (FTS + trigram).",
            input_schema={
                "type": "object",
                "properties": {
                    "query": {"type": "string", "maxLength": 256},
                    "limit": {"type": "integer"},
                    "status": {"type": "string", "maxLength": 32},
                },
                "required": ["query"],
            },
            policy=ToolPolicy(read_only=True, requires_human_approval=False, max_results=20),
            handler=_handler,
        )
    )
