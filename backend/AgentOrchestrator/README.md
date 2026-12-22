# AgentOrchestrator

Servicio opcional de orquestación agéntica (ver [ADR-006](../../docs/ADR_AGENT_ORCHESTRATOR.md) y [ADR-007](../../docs/ADR_CODE_MODE_SANDBOX.md)), deshabilitado por defecto (`AGENTS_ENABLED=false`) para mantener intacto el despliegue base de Docker Compose.

## Arranque opcional

```bash
# Modo 2 — Agente documental multi-paso
AGENTS_ENABLED=true STUDIO_ENABLED=true docker compose -f compose.yaml -f docker/compose/studio.yml -f docker/compose/agents.yml --profile studio --profile agents up -d --build

# Modo 3 — Agente + Code Mode en sandbox endurecido (Deno con denegaciones explícitas)
AGENTS_ENABLED=true CODE_MODE_ENABLED=true STUDIO_ENABLED=true docker compose -f compose.yaml -f docker/compose/studio.yml -f docker/compose/agents.yml -f docker/compose/code-mode.yml --profile studio --profile agents --profile code-mode up -d --build
```

Puerto local **8019**.

## Endpoints principales

- `GET /api/v1/health`: estado del servicio y banderas `agents_enabled` / `code_mode_enabled`.
- `GET /api/v1/agents/tools`, `/tools/search` y `/tools/{tool_name}`: catálogo allowlisted y descubrimiento progresivo estrictamente `read_only=True` (MCP + `DocsSearch` + `DocsAccess`, requiere JWT RS256 + verificación vigente en `Auth /api/users/me/`).
- `GET /api/v1/agents/templates`: plantillas especializadas (`research_general`, `contract_comparison`, `dates_amounts_extraction`, `executive_report_studio`).
- `GET /api/v1/agents/quota` y `GET /api/v1/agents/metrics`: cuota diaria y telemetría no sensible por tenant.
- `POST /api/v1/agents/runs`: inicia una ejecución idempotente (`mode: agent | code_mode`, `template_id`, `idempotency_key`, rate-limit deslizante + cuotas diarias).
- `GET /api/v1/agents/runs`, `GET /api/v1/agents/runs/{run_id}` y `GET /api/v1/agents/runs/{run_id}/checkpoints`: historial, detalle y metadatos de checkpoints estrictamente aislados por `(tenant_id, user_id)`.
- `GET /api/v1/agents/runs/{run_id}/stream`: flujo SSE de pasos, aprobación y estado final.
- `POST /api/v1/agents/runs/{run_id}/analyze`: análisis determinista de fechas, vencimientos, montos y comparativa de cláusulas sin coste extra de LLM.
- `GET /api/v1/agents/runs/{run_id}/export?format=markdown|csv` y `POST /api/v1/agents/runs/{run_id}/export-pdf`: exportación directa Markdown/CSV seguro y handoff PDF hacia `DocsExport`.
- `POST /api/v1/agents/runs/{run_id}/resume`: aprobación o rechazo humano explícito (Human-in-the-Loop) con handoff a Knowledge Studio.
- `POST /api/v1/agents/runs/{run_id}/cancel`: cancelación cooperativa verificada antes de cada nodo y herramienta.
- `GET /api/v1/health/deep` requiere autenticación y comprueba lectura de la tabla de ejecuciones cuando hay PostgreSQL configurado. Sin base de datos indica `memory_fallback`.
- `GET /api/v1/agents/code-presets` devuelve el catálogo de ejemplos. La ejecución sigue condicionada a `CODE_MODE_ENABLED`.
- `GET /api/v1/agents/runs/{run_id}/audit` consulta eventos propios. `POST /api/v1/agents/runs/{run_id}/retry` crea otra ejecución para un intento fallido o cancelado.
- `GET /api/v1/agents/findings` admite el filtro `status_filter`. Los POST de `/api/v1/agents/findings/{finding_id}/review` y `/action` registran la decisión humana y la acción posterior. Solo se puede actuar sobre hallazgos confirmados.

## Contratos de recuperación

El historial admite de 1 a 50 ejecuciones por consulta. El flujo SSE reproduce una instantánea almacenada y termina con el estado de esa lectura. Para actualizarla, vuelve a abrir la ejecución.

El chat conserva la clave de operación en memoria si falla la respuesta y se reenvía la misma solicitud. La clave es única por empresa. El propietario recupera la ejecución anterior y otro usuario recibe HTTP 409. Cambiar el objetivo, los documentos, el modo o la plantilla genera otra clave. Una carrera de inserción puede devolver 409 mientras se procesa el primer intento.

El análisis conserva la decisión humana al repetir el procesamiento de una misma evidencia. Solo persiste vencimientos y penalizaciones con cita verificable. Los riesgos agregados quedan en la respuesta. Los identificadores nuevos no consolidan hallazgos históricos.

La descarga PDF usa el identificador devuelto por DocsExport y su cliente autenticado. Si falla la generación, el chat ofrece la versión Markdown. Las métricas son locales al proceso y excluyen las repeticiones idempotentes.

## Arquitectura interna

- `app/config/security.py`: validación JWT RS256 usando la clave pública de `Auth`.
- `app/application/tools/registry.py` y `app/infrastructure/mcp/mcp_client.py`: catálogo tipado de solo lectura y cliente MCP JSON-RPC 2.0 con propagación JWT.
- `app/infrastructure/llm/model_factory.py`: resolución dinámica Groq / Ollama / OpenAI-compatible desde `tenant_integrations`, protección SSRF, descifrado `secrets1.` y fallback JSON estructurado para modelos Ollama pequeños.
- `app/application/graph/`: grafo principal (`research_graph.py`), aprobación humana (`approval_node.py`) y nodo opcional Code Mode (`code_mode_node.py`).
- `app/infrastructure/database/`: checkpoints estrictos (`LANGGRAPH_STRICT_MSGPACK=true`), repositorio de runs/aprobaciones y auditoría saneada en `public.audit_logs`.
- `app/infrastructure/sandbox/sandbox_client.py` y `app/infrastructure/studio/studio_client.py`: RPC interno sin credenciales hacia `code-sandbox-runner` y handoff verificado hacia Knowledge Studio.
