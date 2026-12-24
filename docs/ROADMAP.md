# Roadmap de KronDocs — Document Intelligence

> **Marca oficial:** **KronDocs — Document Intelligence** (*Turn Documents into Intelligence* · *Open Source · By BLANDSKRON*)  
> **Principio de documentación viva:** este roadmap describe únicamente el trabajo pendiente. Al cerrar cada incremento se actualizan las cifras y se retira toda documentación temporal que deje de aportar valor operativo; el histórico permanece en Git.

## Anexos vigentes

| Documento | Propósito |
| --- | --- |
| [Referencia técnica KDS](roadmaps/KDS_REFERENCE.md) | Presupuestos de bundle/CSS, reglas de validación visual Playwright, matriz de componentes pendientes, hallazgos `VA-*` y propuestas `FB-*` para KronDesignSystem. |
| [Identidad y acceso](identidad.md) | Funcionamiento vigente de KronIAM, primer administrador y altas. |
| [ADR-008 Frontera de identidad](ADR_KRONIAM_IDENTITY_BOUNDARY.md) | Decisión arquitectónica permanente de aislamiento `documents_db` vs `kroniam_db`, `WorkspaceControl` y autoridad única. |

---

## Plan único de incrementos (`I2` – `I7`)

El trabajo restante es la adopción de `@blandskron/design-system` (KDS) en las pantallas que faltan.

| Incremento | Estado | Alcance concreto | Bloqueo externo | Criterio de cierre |
| --- | --- | --- | --- | --- |
| **I2 · Layout único y navegación** | **Cerrado** (diciembre de 2026) | `AuthenticatedLayout` único en `app/layouts`, sin `AppShell`/`Sidebar` duplicados en las 8 páginas; barra móvil única (`VA-01`); `Sidebar` colapsable y cajón hasta 1023 px (`VA-02`, FB-10); `PageHeader` común (`VA-03`, FB-07); menú de cuenta con `ActionMenu`; `SegmentedControl` de tema y densidad (FB-09), con la densidad en Perfil → Apariencia; `CommandPalette` sobre tokens KDS; tildes de Administración y Google Drive (`VA-07`). | Ninguno | 1 solo layout autenticado, 0 regresiones en navegación/permisos y snapshots visuales aprobados a 390/768/1280 px. |
| **I3 · Módulos documentales** | En curso | **Hecho:** la biblioteca usa KDS (cabecera, indicadores, pestañas, `DocumentResultCard` en cuadrícula y lista, carpetas, favoritos, notificaciones y lista de asignaciones), con los subcomponentes fuera de `DocumentSearchPage` (`VA-04`, `VA-08`). **Falta:** barra de búsqueda, diálogos (mover, crear carpeta, asignar, firmar, visor), carga + importación MD/ZIP + OCR (FB-17), Google Drive y transferencias/PDF; sacar de la página la lógica de Drive y de acciones. | Ninguno | Todos los flujos documentales migrados a KDS sin alterar contratos HTTP ni aislamiento por tenant. |
| **I4 · Chat RAG, Agentes, Studio e IA** | Pendiente | Layout del chat y selector de modos, burbujas/composer (FB-18), historial lateral, prosa `SafeMarkdown` (FB-19) + citas `[Fuente N]`, indicadores de streaming, `AgentRunPanel` / Code Mode / aprobación HITL, `Knowledge Studio` (artefactos, flashcards SM-2, quiz) y `SettingsAIPage` (Groq/Ollama sobre `WorkspaceControl`). | Ninguno | Suite de chat, agentes, studio y configuración IA en verde en claro y oscuro. |
| **I5 · KronIAM como única identidad** | **Cerrado** (diciembre de 2026) | WorkspaceControl resuelve la identidad de los 12 servicios con KronIAM 1.0.0; `backend/Auth`, la puerta de enlace por cookie, sus trabajos de Compose y su CI se retiraron. Las instalaciones previas conservan `auth_*` como histórico. | Ninguno | Instalación limpia, permisos, suspensión y persistencia comprobados con KronIAM real. |
| **I6 · Auditoría y Perfil en KDS** | **Cerrado** (diciembre de 2026) | Auditoría con orden por fecha en servidor (`order`) y `aria-sort`; Perfil dividido en componentes, con `Avatar`; campos de Administración con `Select` y `TextInput` (`VA-09`). | Ninguno | Vistas KDS en claro y oscuro, sin cambios en permisos. |
| **I7 · Calidad WCAG, limpieza CSS, Landing y Release** | Pendiente (`I3`, `I4`) | Auditoría WCAG 2.2 AA (teclado, lector de pantalla, contraste, foco, zoom 400 %, CSP y offline), activar `@layer krondocs-legacy` y retirar CSS legado sin consumidores, alinear `index.html` con KDS, regenerar capturas/video finales, medir Lighthouse/bundle y cerrar release. | Ninguno | Presupuestos CSS/JS por debajo de línea base, suite visual + E2E en verde y documentación final depurada. |

---

## Base existente para reutilizar

- **Identidad:** KronIAM, WorkspaceControl y el cliente común `app/config/identity.py` ([contrato](identidad.md)).
- **Marca y base KDS:** identidad visual KronDocs (`KD-101`–`KD-404`), adaptadores `Button`, `IconButton`, `Icon`, `Field`, `TextInput`, `Textarea`, `Select`, `Checkbox`, `Radio`, `Switch`, `Card`, `Inset`, `Badge`, `InlineAlert`, `ActionMenu`, `Dialog`, `DataTable`, `EmptyState`, `ErrorState` (`ErrorBoundary` + `PageState`), `Spinner`, `Skeleton`, `Progress`, `Pagination`, `Toast`, `FormSection`, `Avatar`, `StatGroup` y `Tooltip` ([guía](../frontend/src/shared/ui/kds/README.md)). `Skeleton` y `Tooltip` aún no tienen consumidores: se adoptan al migrar cada vista en I3 e I4.
