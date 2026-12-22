# Roadmap de KronDocs — Document Intelligence

> **Marca oficial:** **KronDocs — Document Intelligence** (*Turn Documents into Intelligence* · *Open Source · By BLANDSKRON*)  
> **Principio de documentación viva:** este roadmap describe únicamente el trabajo pendiente. Al cerrar cada incremento se actualizan las cifras y se retira toda documentación temporal que deje de aportar valor operativo; el histórico permanece en Git.

## Anexos vigentes

| Documento | Propósito |
| --- | --- |
| [Referencia técnica KDS](roadmaps/KDS_REFERENCE.md) | Presupuestos de bundle/CSS, reglas de validación visual Playwright, matriz de componentes pendientes, hallazgos `VA-*` y propuestas `FB-*` para KronDesignSystem. |
| [Gates externos de KronIAM](roadmaps/KRONIAM_GATES.md) | Solo los 4 mini-prompts aún pendientes en `Blandskron/KronIAM` (`MP-05`, `MP-06`, `MP-08`, `MP-09`) antes del cutover final. |
| [Runbook de cutover y rollback](roadmaps/KRONIAM_CUTOVER_RUNBOOK.md) | Procedimiento paso a paso de preflight, reconciliación, conmutación `AUTH_PROVIDER=kroniam` y rollback `< 2 min`. |
| [ADR-008 Frontera de identidad](ADR_KRONIAM_IDENTITY_BOUNDARY.md) | Decisión arquitectónica permanente de aislamiento `documents_db` vs `kroniam_db`, `WorkspaceControl` y autoridad única. |

---

## Plan único de incrementos (`I1` – `I7`)

El orden combina la adopción de `@blandskron/design-system` (KDS) y la migración desde `backend/Auth` hacia `blandskron/kroniam` para avanzar sin bloqueos externos y **evitar migrar dos veces** las pantallas ligadas a identidad (`Login`, `Admin`, `Profile`).

| Incremento | Estado | Alcance concreto | Bloqueo externo | Criterio de cierre |
| --- | --- | --- | --- | --- |
| **I1 · Primitivos UI base (KDS)** | **En curso** | Cerrar los últimos 6 componentes base: `Skeleton`/`Spinner` + `PageState`, `Progress` (FB-16), `Pagination` + `LibraryPagination`, `Toast` (FB-01), `FormSection` y `Tooltip` (FB-12). | Ninguno | Adaptadores en `frontend/src/shared/ui/`, pruebas unitarias, `lint`, `typecheck`, `build` en verde y guía en `kds/README.md`. |
| **I2 · Layout único y navegación** | Pendiente | `AuthenticatedLayout` único en `app/layouts`, retirar `AppShell`/`Sidebar` duplicados de las 8 páginas, barra móvil única (`VA-01`), `Sidebar` colapsable/drawer (`VA-02`, FB-10), `PageHeader` común (`VA-03`, FB-07), `ActionMenu` de usuario, `SegmentedControl` de tema/densidad (FB-09) y `CommandPalette` sobre tokens KDS. | Ninguno | 1 solo layout autenticado, 0 regresiones en navegación/permisos y snapshots visuales aprobados a 390/768/1280 px. |
| **I3 · Módulos documentales** | Pendiente | Extraer subcomponentes de `DocumentSearchPage`, migrar biblioteca/KPIs, `DocumentResultCard` (grid/lista), carpetas, carga + importación MD/ZIP + OCR, búsqueda, visor, favoritos, asignaciones/firmas, Google Drive y transferencias/PDF. | Ninguno | Todos los flujos documentales migrados a KDS sin alterar contratos HTTP ni aislamiento por tenant. |
| **I4 · Chat RAG, Agentes, Studio e IA** | Pendiente | Layout del chat y selector de modos, burbujas/composer (FB-18), historial lateral, prosa `SafeMarkdown` (FB-19) + citas `[Fuente N]`, indicadores de streaming, `AgentRunPanel` / Code Mode / aprobación HITL, `Knowledge Studio` (artefactos, flashcards SM-2, quiz) y `SettingsAIPage` (Groq/Ollama sobre `WorkspaceControl`). | Ninguno | Suite de chat, agentes, studio y configuración IA en verde en claro y oscuro. |
| **I5 · Cutover a KronIAM** | Bloqueado por upstream | Ejecutar importación de usuarios (`export_auth_users_for_kroniam.py` + `MP-08`), paridad SMTP/Google/MCP (`MP-05/06/09`), simulacro certificado de cutover y rollback `< 2 min`, activar `AUTH_PROVIDER=kroniam` por defecto y actualizar `bd-final-check`, respaldos y CI. | `MP-05`, `MP-06`, `MP-08` (`MP-09` opc.) en `KronIAM` | `AUTH_PROVIDER=kroniam` por defecto, rollback verificado y pipelines `ci-fast` / `ci-integration` en verde. |
| **I6 · Identidad, Admin y Perfil en KDS + retiro de `backend/Auth`** | Pendiente (`I5`) | Migrar `LoginPage` (ya 100 % OIDC PKCE), `AdminPage` (sobre `WorkspaceControl` + directorio KronIAM), `AuditLogsPage` y `ProfilePage` (delegando seguridad a `/account/`), y **eliminar definitivamente `backend/Auth/`**, volúmenes RSA, tablas Django Auth en `documents_db`, `auth-fast` y skill obsoleta. | `I5` cerrado | Cero rastro de `backend/Auth`, 100 % de las vistas autenticadas sobre KDS y aislamiento multiempresa intacto. |
| **I7 · Calidad WCAG, limpieza CSS, Landing y Release** | Pendiente (`I6`) | Auditoría WCAG 2.2 AA (teclado, lector de pantalla, contraste, foco, zoom 400 %, CSP y offline), activar `@layer krondocs-legacy` y retirar CSS legado sin consumidores, alinear `index.html` con KDS, regenerar capturas/video finales, medir Lighthouse/bundle y cerrar release. | `I6` cerrado | Presupuestos CSS/JS por debajo de línea base, suite visual + E2E en verde y documentación final depurada. |

---

## Base ya completada (no repetir)

- **Identidad y arquitectura KronIAM (`0.4.0.dev1`):** ADR-008, overlay `--profile kroniam-preview` con `kroniam_db` aislada, microservicio `WorkspaceControl` (`/api/audit-logs/`, `/api/integrations/*`, `/api/workspace/*`), proyección `public.workspace_principals` sin FKs ni funciones MD5 contra `auth_user`, verificadores RFC 7662 en los 13 microservicios, OIDC PKCE S256 + `/account/` en frontend, sincronización multiorganización (`Organization ↔ tenants`), directorio de miembros, herramientas de preflight/reconciliación y verificador CI de cutover.
- **Marca y base KDS:** identidad visual KronDocs (`KD-101`–`KD-404`), adaptadores `Button`, `IconButton`, `Icon`, `Field`, `TextInput`, `Textarea`, `Select`, `Checkbox`, `Radio`, `Switch`, `Card`, `Inset`, `Badge`, `InlineAlert`, `ActionMenu`, `Dialog`, `DataTable`, `EmptyState` y `ErrorState` (`ErrorBoundary` + `PageState`).
