# Roadmap de KronDocs — Document Intelligence

> **Marca oficial:** **KronDocs — Document Intelligence** (*Turn Documents into Intelligence* · *Open Source · By BLANDSKRON*)  
> **Principio de documentación viva:** este roadmap describe únicamente el trabajo pendiente. Al cerrar cada incremento se actualizan las cifras y se retira toda documentación temporal que deje de aportar valor operativo; el histórico permanece en Git.

## Anexos vigentes

| Documento | Propósito |
| --- | --- |
| [Referencia técnica KDS](roadmaps/KDS_REFERENCE.md) | Presupuestos de bundle/CSS, reglas de validación visual Playwright, matriz de componentes pendientes, hallazgos `VA-*` y propuestas `FB-*` para KronDesignSystem. |
| [KronIAM 1.0.0](roadmaps/kroniam/README.md) · [Compatibilidad](roadmaps/kroniam/compatibilidad.md) | Plan rector de I5 e I6. Fase 1 · [Auditoría KI-11](roadmaps/kroniam/KI-11.md) y [dictamen KI-12](roadmaps/kroniam/KI-12.md). Sustituye la clasificación preliminar de [MP-05/06/08/09](roadmaps/KRONIAM_GATES.md). |
| [Runbook preliminar](roadmaps/KRONIAM_CUTOVER_RUNBOOK.md) | Referencia de la preview. Revalidar y actualizar en KI-72 antes de utilizar con 1.0.0. |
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
| **I5 · Adopción de KronIAM 1.0.0** | Fase 1 · Validación pendiente | [Fases 1–7](roadmaps/kroniam/README.md) en paralelo con I1–I4. Auditar, aislar, validar OIDC, reconciliar datos y permisos, adaptar consumidores y ensayar conmutación. | Paridad de flujos activos y contrato público verificado | KI-72 aprobado, autoridad única por defecto, revocación ≤ 60 s, rollback < 2 min y CI verde. |
| **I6 · Identidad, Admin y Perfil en KDS + retiro de Auth** | Pendiente | Finalizar LoginPage, AdminPage, AuditLogsPage y ProfilePage sobre los contratos de I5. Ejecutar [fase 8](roadmaps/kroniam/README.md). | I5 y prueba sin Auth antes del borrado | Vistas KDS, aislamiento intacto, KI-81 y KI-82 aprobados, instalación y actualización sin Auth. |
| **I7 · Calidad WCAG, limpieza CSS, Landing y Release** | Pendiente (`I6`) | Auditoría WCAG 2.2 AA (teclado, lector de pantalla, contraste, foco, zoom 400 %, CSP y offline), activar `@layer krondocs-legacy` y retirar CSS legado sin consumidores, alinear `index.html` con KDS, regenerar capturas/video finales, medir Lighthouse/bundle y cerrar release. | `I6` cerrado | Presupuestos CSS/JS por debajo de línea base, suite visual + E2E en verde y documentación final depurada. |

---

## Base existente para reutilizar

- **Preview de identidad (0.4.0.dev1)** · Reutilizar ADR-008, overlay, WorkspaceControl, workspace_principals, verificadores, cliente PKCE, directorio, preflight y reconciliación. Su presencia no acredita compatibilidad con 1.0.0.
- **Marca y base KDS:** identidad visual KronDocs (`KD-101`–`KD-404`), adaptadores `Button`, `IconButton`, `Icon`, `Field`, `TextInput`, `Textarea`, `Select`, `Checkbox`, `Radio`, `Switch`, `Card`, `Inset`, `Badge`, `InlineAlert`, `ActionMenu`, `Dialog`, `DataTable`, `EmptyState` y `ErrorState` (`ErrorBoundary` + `PageState`).
