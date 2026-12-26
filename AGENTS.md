# Cómo colaborar en KronDocs — Document Intelligence (antes Blandskron Documental)

El [README](README.md) es la entrada humana. Los README presentan el mapa de cada ámbito. Los detalles viven en docs/ y las reglas locales en AGENTS.md. El [índice de mantenimiento](CONTRIBUTING.md#mantenimiento-y-skills) enlaza las skills por ámbito. Usa [documental-project](.agents/skills/documental-project/SKILL.md) para cambios transversales. La [verificación de entrega](docs/release/README.md) describe comprobaciones, alcance local y avisos residuales. Delimita cada cambio en una issue o en la descripción del PR.

## Antes de empezar

1. Lee el README raíz y la documentación e instrucciones del componente que vas a tocar.
2. Ejecuta `git status --short` y `git branch --show-current`; conserva los cambios existentes. Comprueba `develop` (y `main` en integraciones) antes de crear una rama `feature/*` o `codex/*` siguiendo [la estrategia de CI/CD y ramas](docs/CI_CD_STRATEGY.md).
3. Revisa las issues y PR abiertos antes de iniciar trabajo; retoma cambios pendientes antes de duplicarlos.

## Durante el trabajo

- Entrega incrementos revisables con objetivo, alcance y evidencia en el PR. Reutiliza contratos y convenciones; revisa consumidores, configuración y migraciones cuando cambien.
- Usa documentos sintéticos. No guardes claves, tokens, datos personales ni credenciales en código, ejemplos, logs o capturas.
- Código y recursos propios de Blandskron: conserva LICENSE y atribuciones de terceros. La demo se limita a desarrollo local en loopback; Google Drive es opcional.
- docs/ contiene documentación Markdown. Los reportes generados van a .release-reports/ o a los artefactos de CI. El código de comprobación y mantenimiento vive en scripts/ y las pruebas en sus suites.

## Git autorizado

El usuario autorizó crear/eliminar ramas, hacer commits, integrar y hacer push. Antes de eliminar o reescribir una referencia, verifica destino y commits por conservar. Antes de hacer push, verifica remoto, rama y cambios. No borres datos o recursos ajenos para limpiar el repositorio.

## Antes de cerrar

- Ejecuta las comprobaciones apropiadas al cambio y registra resultados y limitaciones en el PR:
  - **Frontend:** `npm run format`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm test`, `npm run build` y navegador cuando corresponda.
  - **Backend Python:** verifica sintaxis, reglas `ruff` (`F401`, `F841`, `E721` — usar `isinstance()` en vez de `type(x) is ...`) y evita imports `from tests.*` en suites pytest. La identidad llega de KronIAM por WorkspaceControl ([contrato](docs/identidad.md)): si cambias `app/config/identity.py`, cambia todas las copias y ejecuta `python scripts/ci/check_identity_client.py`.
  - **Base de datos y triggers:** declara cualquier función trigger cross-schema (p. ej. `public.documents` → `studio.artifacts`) con `SECURITY DEFINER SET search_path = ...` para preservar los roles de privilegios mínimos sin errores `InsufficientPrivilege`.
  - **Compose y documentación:** `docker compose --env-file ... -f docker/docker-compose.yml config --quiet`, sincroniza las aserciones de variables de entorno en `.github/workflows/ci-fast.yml` si cambian variables de servicios, y ejecuta `python3 scripts/ci/check_docs_links.py`.
- Usa el proyecto sintético bd-final-check y .env.example para la verificación transversal; no montes archivos o secretos personales. Conserva migraciones y pruebas necesarias para operar instalaciones existentes.
- Actualiza el README si cambian comandos, variables o recorrido de la demo. Valida enlaces al retirar documentación.
- No presentes un escaneo histórico como auditoría de otra imagen, ni un proveedor simulado como integración en vivo. Conserva evidencia fechada y disposición de avisos; reconstruye y reevalúa antes de otro despliegue.
