# Estrategia de CI/CD y Ramas — KronDocs

## Estrategia de ramas

```mermaid
flowchart LR
    devBranch["feature/* · fix/* · docs/* · codex/*"] -->|"PR + ci-fast-gate"| develop["develop (protegida)"]
    develop -->|"PR + ci-fast-gate + ci-integration-gate"| main["main (protegida)"]
    main -->|"Tag vX.Y.Z autorizado"| cd["release.yml (CD)"]
```

| Rama / Referencia | Rol | Reglas |
| --- | --- | --- |
| `main` | Rama estable lista para entrega | Protegida. Recibe cambios solo mediante PR desde `develop` (o `hotfix/*` en emergencias). Requiere `ci-fast-gate` y `ci-integration-gate`. |
| `develop` | Rama de integración continua | Protegida. Creada desde `main` (`055a85d`). Recibe PRs desde `feature/*`, `fix/*`, `docs/*`, `codex/*` y `dependabot/*`. Requiere `ci-fast-gate`. Corre integración nocturna diaria (`schedule`). |
| `feature/*`, `fix/*`, `docs/*`, `codex/*` | Ramas temporales de desarrollo (humanos y agentes) | Nacen desde `develop`, apuntan por PR a `develop` y se eliminan tras el merge. |
| Tags `v*` (ej. `v0.2.0`) | Publicación controlada de versiones | Solo sobre commits ya integrados en `origin/main` (verificado por `release.yml`). |

---

## Arquitectura de workflows (CI vs CD)

| Workflow | Archivo | Triggers | Checks requeridos |
| --- | --- | --- | --- |
| **CI Rápido** | [ci-fast.yml](../.github/workflows/ci-fast.yml) | `pull_request` (`develop`, `main`), `push` (`develop`), `workflow_dispatch` | **`ci-fast-gate`** (en `develop` y `main`) |
| **CI Integración y Seguridad** | [ci-integration.yml](../.github/workflows/ci-integration.yml) | `pull_request` (`main`), `push` (`main`), `schedule` nocturno (`04:00 UTC` sobre `develop`), `workflow_dispatch`, `workflow_call` | **`ci-integration-gate`** (en `main`) |
| **Release (CD)** | [release.yml](../.github/workflows/release.yml) | `push` tags `v[0-9]+.[0-9]+.[0-9]+*`, `workflow_dispatch` | — (nunca corre en PRs) |

### Cómo se evita el bloqueo de checks requeridos (`Gate Pattern`)

- `ci-fast.yml` usa [scripts/ci/detect_changes.py](../scripts/ci/detect_changes.py) para ejecutar únicamente los ámbitos afectados en PRs hacia `develop`. En PRs hacia `main` ejecuta el set completo, incluidas las suites de los 11 servicios, y `ci-fast-gate` falla si se omite algún ámbito. Los cambios globales de infraestructura/Compose/workflows activan los ámbitos transversales; las suites de servicio solo se añaden si cambia el servicio o su SQL.
- El job final **`ci-fast-gate`** corre con `if: always()` y falla si cualquier job necesario terminó en `failure` o `cancelled`, aprobando si todos fueron `success` o `skipped`.
- Así el check requerido `ci-fast-gate` **siempre completa** y nunca queda en estado *Expected / Pending*.

### Eliminación de duplicación y aceleración sin sacrificar cobertura

1. **Caché de capas Docker BuildKit (`type=gha`):** definida en [docker/compose/ci-cache.yml](../docker/compose/ci-cache.yml) (activada automáticamente con `COMPOSE_BAKE=true` en PRs del mismo repositorio; omitida en PRs de forks para evitar errores de escritura de caché). Evita recompilar Tesseract 5.5.4 y reinstalar PyTorch CPU + E5 471 MB en cada ejecución.
2. **Paralelización real en `ci-integration.yml`:**
   - `db-concurrency-and-roles`: ejecuta una sola vez los 11 `verify_role.sql`, `tenant_preflight.sql`, las 4 suites SQL concurrentes (`assignments`, `relations` + `embedding-tests` races, `hierarchy` y las pruebas PostgreSQL de WorkspaceControl) y la preservación histórica.
   - `service-contracts-and-audits`: ejecuta en paralelo los 6 `*-audit` (`pip-audit`), `audit_owners.sql`, restarts y checks de hardening (`zlib1g`, `/tmp` `0700`).
   - `e2e-and-image-audit`: levanta el entorno sintético `bd-final-check`, corre `node scripts/release/verify.mjs --skip-relations` (Compose, storage, E5 offline, los 10 `*-tests` + `ruff`, demo E2E, upload perdido, reinicio/persistencia y postflight), audita las 13 imágenes con Trivy reutilizando caché de DB (`/tmp/bd-release-audit-ci/cache`) y valida grafos con `verify_graphs.mjs`.
3. **Hardening de seguridad en Actions:**
   - `permissions: { contents: read }` en todos los workflows; `contents: write` limitado exclusivamente al job `publish-release` de `release.yml`.
   - Todas las Actions externas fijadas por **commit SHA** con soporte nativo de Node 24.
   - `concurrency` con `cancel-in-progress: true` en PRs y `false` en `main`/releases.
   - `timeout-minutes` explícitos en cada job (5 a 35 min).
   - Credenciales 100% sintéticas vía [prepare_verification.mjs](../scripts/release/prepare_verification.mjs); sin `pull_request_target` ni exposición de secretos a código no confiable.

---

## Protección de ramas recomendada (GitHub Rulesets)

Configura dos Rulesets de rama y uno de tags en **Settings → Rules → Rulesets** (o vía `gh api` con token admin):

### Ruleset 1: `main`
- **Target:** `refs/heads/main`
- **Reglas:**
  - Restrict deletions + Block force pushes.
  - Require a pull request before merging (Dismiss stale approvals, Require conversation resolution).
  - Require status checks to pass before merging (**Require branches to be up to date**):
    - `ci-fast-gate`
    - `ci-integration-gate`

### Ruleset 2: `develop`
- **Target:** `refs/heads/develop`
- **Reglas:**
  - Restrict deletions + Block force pushes.
  - Require a pull request before merging (Require conversation resolution).
  - Require status checks to pass before merging:
    - `ci-fast-gate`

### Ruleset 3: Tags `v*`
- **Target:** `refs/tags/v*`
- **Reglas:** Restrict creations, updates y deletions salvo bypass de administradores/mantenedores.

> **Transición atómica de checks en `main`:** al abrir el PR de esta migración hacia `main`, espera a que `ci-fast-gate` y `ci-integration-gate` aparezcan en verde, añade ambos como Required en `main` y retira los 7 checks antiguos (`auth`, `auth-db-roles`, `compose`, `frontend`, `postgres`, `rag-groq`, `release`). Así `main` nunca queda desprotegida.

---

Los tiempos de referencia están en el [benchmark](BENCHMARK.md).

## Flujo diario para desarrolladores y agentes

1. Actualiza `develop` y crea una rama temporal:
   ```bash
   git checkout develop && git pull --ff-only origin develop
   git checkout -b feature/<slug>   # o codex/<slug>, fix/<slug>, docs/<slug>
   ```
2. Abre PR hacia **`develop`**. Espera `ci-fast-gate` en verde y haz merge.
3. Cuando el lote en `develop` esté listo para entrega, abre PR **`develop` → `main`**. Espera `ci-fast-gate` + `ci-integration-gate` en verde y haz merge.
4. Para publicar una versión desde `main`:
   ```bash
   git checkout main && git pull --ff-only origin main
   git tag -a v0.2.0 -m "KronDocs v0.2.0"
   git push origin v0.2.0
   ```
   `release.yml` verificará que el commit pertenece a `origin/main`, ejecutará la suite de integración completa y publicará el GitHub Release con reportes y `SHA256SUMS.txt`.
