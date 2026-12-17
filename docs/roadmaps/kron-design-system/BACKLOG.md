# Trabajo pendiente

[Plan y prioridades](ROADMAP.md) · [Validación común](QUALITY_GATES.md)

Solo aparecen tareas abiertas. La última columna indica qué otras tareas abiertas deben terminar antes. El guion indica que no quedan dependencias de la tarea. Revisa también los requisitos al inicio de cada etapa. La revisión de etapa se gestiona en el plan.

| Tarea | Objetivo | Prioridad | Puntos | Depende de |
|---|---|---|---:|---|
| [KDS-E00-C05-T002](stages/E00.md#kds-e00-c05-t002) | Completar línea base de rutas y diálogos no capturados | P1 | 2 | — |
| [KDS-E00-C06-T002](stages/E00.md#kds-e00-c06-t002) | Protocolo manual de accesibilidad de línea base (teclado, NVDA, zoom 400 %) | P1 | 3 | — |
| [KDS-E00-C07-T001](stages/E00.md#kds-e00-c07-t001) | Analizar la composición del bundle JS y CSS | P2 | 2 | — |
| [KDS-E00-C07-T002](stages/E00.md#kds-e00-c07-t002) | Medir Lighthouse local de landing y app autenticada | P1 | 2 | — |
| [KDS-E02-C02-T002](stages/E02.md#kds-e02-c02-t002) | Migrar botones directos de `widgets/` y `shared/` | P1 | 3 | — |
| [KDS-E02-C03-T001](stages/E02.md#kds-e02-c03-t001) | Adaptadores `Field`, `TextInput` y `Textarea` con error accesible | P0 | 3 | — |
| [KDS-E02-C03-T002](stages/E02.md#kds-e02-c03-t002) | Patrón `FormSection` y guía de formularios | P2 | 2 | KDS-E02-C03-T001 |
| [KDS-E02-C04-T001](stages/E02.md#kds-e02-c04-t001) | Adaptadores `Select`, `Checkbox`, `Radio` y `Switch` | P1 | 3 | KDS-E02-C03-T001 |
| [KDS-E02-C05-T001](stages/E02.md#kds-e02-c05-t001) | Adaptador `Card` y retiro de tarjetas genéricas legadas | P1 | 2 | — |
| [KDS-E02-C06-T001](stages/E02.md#kds-e02-c06-t001) | Adaptador `Badge` con `data-status` y tonos de extensión | P1 | 2 | — |
| [KDS-E02-C07-T001](stages/E02.md#kds-e02-c07-t001) | Adaptador `InlineAlert` sobre `.k-alert` | P1 | 2 | KDS-E02-C06-T001 |
| [KDS-E02-C07-T002](stages/E02.md#kds-e02-c07-t002) | Notificaciones globales (toast) como extensión FB-01 | P2 | 3 | KDS-E02-C07-T001 |
| [KDS-E02-C08-T001](stages/E02.md#kds-e02-c08-t001) | Investigar e implementar `Tooltip` accesible (FB-12) | P3 | 3 | — |
| [KDS-E02-C09-T001](stages/E02.md#kds-e02-c09-t001) | `ActionMenu` (APG Menu Button) como extensión FB-13 | P1 | 5 | — |
| [KDS-E02-C10-T001](stages/E02.md#kds-e02-c10-t001) | Adaptador `Dialog` sobre `.k-dialog` conservando la lógica de `ModalDialog` | P0 | 3 | — |
| [KDS-E02-C10-T002](stages/E02.md#kds-e02-c10-t002) | Migrar `<dialog>` propios de Google Drive a `Dialog` | P1 | 2 | KDS-E02-C10-T001 |
| [KDS-E02-C11-T001](stages/E02.md#kds-e02-c11-t001) | `DataTable` sobre `.k-table` con modo responsive | P1 | 3 | — |
| [KDS-E02-C12-T001](stages/E02.md#kds-e02-c12-t001) | `Pagination` sobre `k-nav` y migración de `LibraryPagination` | P2 | 2 | — |
| [KDS-E02-C13-T001](stages/E02.md#kds-e02-c13-t001) | `Skeleton` y `Spinner` + `PageState` | P2 | 2 | — |
| [KDS-E02-C14-T001](stages/E02.md#kds-e02-c14-t001) | `EmptyState` (FB-01) con primera acción | P1 | 2 | — |
| [KDS-E02-C15-T001](stages/E02.md#kds-e02-c15-t001) | `ErrorState` y fallback de `ErrorBoundary` | P1 | 2 | KDS-E02-C07-T001 |
| [KDS-E02-C16-T001](stages/E02.md#kds-e02-c16-t001) | `Progress` determinado e indeterminado (FB-16) | P2 | 2 | — |
| [KDS-E03-C01-T001](stages/E03.md#kds-e03-c01-t001) | Auditar landing: axe, Lighthouse, enlaces y promesas | P2 | 2 | — |
| [KDS-E03-C02-T001](stages/E03.md#kds-e03-c02-t001) | Sincronizar `dist/` de KDS en `docs/assets/kds/` con versión y hash | P1 | 3 | KDS-E03-C01-T001 |
| [KDS-E03-C02-T002](stages/E03.md#kds-e03-c02-t002) | Raíz `.kron` y navegación de la landing | P2 | 2 | KDS-E03-C02-T001 |
| [KDS-E03-C03-T001](stages/E03.md#kds-e03-c03-t001) | Hero con mensaje verificable y CTA principal | P2 | 2 | KDS-E03-C02-T002 |
| [KDS-E03-C04-T001](stages/E03.md#kds-e03-c04-t001) | Sección de funcionalidades con tarjetas KDS | P2 | 2 | KDS-E03-C02-T002 |
| [KDS-E03-C07-T001](stages/E03.md#kds-e03-c07-t001) | Sección de arquitectura y tecnología | P3 | 1 | KDS-E03-C02-T002 |
| [KDS-E03-C08-T001](stages/E03.md#kds-e03-c08-t001) | Instalación y primeros pasos alineados con README | P2 | 1 | KDS-E03-C02-T002 |
| [KDS-E03-C09-T001](stages/E03.md#kds-e03-c09-t001) | Documentación y comunidad | P3 | 1 | KDS-E03-C02-T002 |
| [KDS-E03-C10-T001](stages/E03.md#kds-e03-c10-t001) | Llamadas a la acción sin promesas no respaldadas | P3 | 1 | KDS-E03-C02-T002 |
| [KDS-E03-C11-T001](stages/E03.md#kds-e03-c11-t001) | Footer con licencia y atribuciones | P3 | 1 | KDS-E03-C02-T002 |
| [KDS-E03-C05-T001](stages/E03.md#kds-e03-c05-t001) | Regenerar capturas reales de la app migrada | P3 | 2 | KDS-E07-C12-T002 |
| [KDS-E03-C06-T001](stages/E03.md#kds-e03-c06-t001) | Actualizar demostración en vídeo | P3 | 2 | KDS-E03-C05-T001 |
| [KDS-E03-C12-T001](stages/E03.md#kds-e03-c12-t001) | Responsive de la landing (320–1440 px) | P2 | 2 | KDS-E03-C04-T001 |
| [KDS-E03-C13-T001](stages/E03.md#kds-e03-c13-t001) | SEO: metadatos, Open Graph y datos estructurados | P2 | 1 | KDS-E03-C03-T001 |
| [KDS-E03-C14-T001](stages/E03.md#kds-e03-c14-t001) | Accesibilidad y rendimiento de la landing | P1 | 2 | KDS-E03-C12-T001 |
| [KDS-E04-C01-T001](stages/E04.md#kds-e04-c01-t001) | `AuthenticatedLayout` único en `app/layouts` | P0 | 5 | KDS-E02-C10-T001 |
| [KDS-E04-C01-T002](stages/E04.md#kds-e04-c01-t002) | Retirar AppShell/Sidebar de las 8 páginas | P0 | 3 | KDS-E04-C01-T001 |
| [KDS-E04-C02-T001](stages/E04.md#kds-e04-c02-t001) | Barra superior móvil única (VA-01) | P0 | 2 | KDS-E04-C01-T002 |
| [KDS-E04-C02-T002](stages/E04.md#kds-e04-c02-t002) | `PageHeader` con eyebrow, título, descripción y acciones (FB-07) | P1 | 3 | — |
| [KDS-E04-C02-T003](stages/E04.md#kds-e04-c02-t003) | Aplicar `PageHeader` a todas las páginas | P1 | 3 | KDS-E04-C02-T002 |
| [KDS-E04-C03-T001](stages/E04.md#kds-e04-c03-t001) | Sidebar sobre `k-nav` con colapso y drawer (FB-10) | P0 | 3 | KDS-E04-C01-T001 |
| [KDS-E04-C04-T001](stages/E04.md#kds-e04-c04-t001) | Navegación principal: `aria-current`, permisos y orden | P1 | 2 | KDS-E04-C03-T001 |
| [KDS-E04-C05-T001](stages/E04.md#kds-e04-c05-t001) | Navegación secundaria (subvistas de Documentos y Aplicaciones) | P1 | 2 | KDS-E04-C04-T001 |
| [KDS-E04-C06-T001](stages/E04.md#kds-e04-c06-t001) | Evaluar breadcrumbs para rutas anidadas | P3 | 1 | KDS-E04-C05-T001 |
| [KDS-E04-C07-T001](stages/E04.md#kds-e04-c07-t001) | Menú de usuario con `ActionMenu` | P2 | 2 | KDS-E02-C09-T001, KDS-E04-C03-T001 |
| [KDS-E04-C08-T001](stages/E04.md#kds-e04-c08-t001) | Investigar selector global de empresa | P2 | 3 | KDS-E04-C07-T001 |
| [KDS-E04-C09-T001](stages/E04.md#kds-e04-c09-t001) | Selector de tema con `SegmentedControl` (FB-09) | P1 | 2 | KDS-E04-C03-T001 |
| [KDS-E04-C10-T001](stages/E04.md#kds-e04-c10-t001) | Selector de densidad en la cuenta | P1 | 2 | KDS-E04-C09-T001 |
| [KDS-E04-C11-T001](stages/E04.md#kds-e04-c11-t001) | Paleta de comandos sobre tokens y `Dialog` | P1 | 3 | KDS-E02-C10-T001 |
| [KDS-E04-C12-T001](stages/E04.md#kds-e04-c12-t001) | Layout responsive y puntos de corte unificados (VA-02) | P0 | 3 | KDS-E04-C03-T001 |
| [KDS-E04-C13-T001](stages/E04.md#kds-e04-c13-t001) | Login, registro y configuración inicial | P1 | 5 | KDS-E02-C03-T001, KDS-E02-C07-T001 |
| [KDS-E04-C13-T002](stages/E04.md#kds-e04-c13-t002) | Recuperación de acceso y Google OIDC | P1 | 3 | KDS-E04-C13-T001 |
| [KDS-E05-C01-T001](stages/E05.md#kds-e05-c01-t001) | Extraer subcomponentes de `DocumentSearchPage` sin cambio visual | P0 | 5 | KDS-E04-C12-T001 |
| [KDS-E05-C01-T002](stages/E05.md#kds-e05-c01-t002) | Cabecera, toolbar y KPIs de la biblioteca | P1 | 3 | KDS-E05-C01-T001 |
| [KDS-E05-C01-T003](stages/E05.md#kds-e05-c01-t003) | `DocumentResultCard` y vistas grid/lista | P1 | 3 | KDS-E05-C01-T002, KDS-E02-C09-T001 |
| [KDS-E05-C02-T001](stages/E05.md#kds-e05-c02-t001) | Carpetas: árbol, creación y movimiento | P1 | 3 | KDS-E05-C01-T001, KDS-E02-C10-T001 |
| [KDS-E05-C03-T001](stages/E05.md#kds-e05-c03-t001) | Carga de documentos e importación Markdown/ZIP | P1 | 3 | KDS-E02-C16-T001 |
| [KDS-E05-C04-T001](stages/E05.md#kds-e05-c04-t001) | Estados de procesamiento y OCR | P2 | 2 | KDS-E05-C03-T001 |
| [KDS-E05-C05-T001](stages/E05.md#kds-e05-c05-t001) | Barra de búsqueda y resultados vacíos | P1 | 2 | KDS-E05-C01-T001 |
| [KDS-E05-C06-T001](stages/E05.md#kds-e05-c06-t001) | Visor y vista previa de documentos | P2 | 3 | KDS-E02-C10-T001 |
| [KDS-E05-C07-T001](stages/E05.md#kds-e05-c07-t001) | Favoritos | P2 | 1 | KDS-E05-C01-T003 |
| [KDS-E05-C08-T001](stages/E05.md#kds-e05-c08-t001) | Asignaciones y bandejas (asignados, gestionados, notificaciones) | P1 | 3 | KDS-E05-C01-T001 |
| [KDS-E05-C09-T001](stages/E05.md#kds-e05-c09-t001) | Firmas, aprobaciones y motivo obligatorio | P1 | 3 | KDS-E05-C08-T001 |
| [KDS-E05-C10-T001](stages/E05.md#kds-e05-c10-t001) | Aplicación Google Drive e historial | P1 | 3 | KDS-E02-C10-T002 |
| [KDS-E05-C10-T002](stages/E05.md#kds-e05-c10-t002) | Transferencias y exportación PDF | P2 | 3 | KDS-E02-C10-T001, KDS-E02-C11-T001 |
| [KDS-E06-C01-T001](stages/E06.md#kds-e06-c01-t001) | Layout del chat, estado inicial y selector de modos | P1 | 5 | KDS-E04-C09-T001 |
| [KDS-E06-C02-T001](stages/E06.md#kds-e06-c02-t001) | Burbujas de mensaje y composer (FB-18) | P1 | 3 | KDS-E06-C01-T001 |
| [KDS-E06-C03-T001](stages/E06.md#kds-e06-c03-t001) | Historial de conversaciones en la barra lateral | P2 | 2 | KDS-E04-C03-T001 |
| [KDS-E06-C04-T001](stages/E06.md#kds-e06-c04-t001) | Prosa Markdown y lectura editorial (FB-19) | P1 | 3 | — |
| [KDS-E06-C05-T001](stages/E06.md#kds-e06-c05-t001) | Citas `[Fuente N]` y panel de fuentes verificadas | P1 | 3 | KDS-E06-C04-T001 |
| [KDS-E06-C06-T001](stages/E06.md#kds-e06-c06-t001) | Indicadores de streaming y operaciones largas | P1 | 2 | KDS-E06-C02-T001 |
| [KDS-E06-C07-T001](stages/E06.md#kds-e06-c07-t001) | `AgentRunPanel` y línea de tiempo del agente | P1 | 5 | KDS-E06-C01-T001 |
| [KDS-E06-C08-T001](stages/E06.md#kds-e06-c08-t001) | Code Mode: código del sandbox | P2 | 3 | KDS-E06-C07-T001 |
| [KDS-E06-C09-T001](stages/E06.md#kds-e06-c09-t001) | Aprobación Human-in-the-Loop | P1 | 3 | KDS-E06-C07-T001 |
| [KDS-E06-C10-T001](stages/E06.md#kds-e06-c10-t001) | Knowledge Studio: generación y selección de documentos | P2 | 5 | KDS-E02-C04-T001 |
| [KDS-E06-C11-T001](stages/E06.md#kds-e06-c11-t001) | Mis artefactos y deep link `?artifact=` | P2 | 2 | KDS-E06-C10-T001 |
| [KDS-E06-C12-T001](stages/E06.md#kds-e06-c12-t001) | Flashcards SM-2 offline | P2 | 2 | KDS-E06-C10-T001 |
| [KDS-E06-C13-T001](stages/E06.md#kds-e06-c13-t001) | Cuestionarios interactivos | P2 | 2 | KDS-E06-C10-T001 |
| [KDS-E06-C14-T001](stages/E06.md#kds-e06-c14-t001) | Configuración de modelos Ollama | P2 | 3 | KDS-E02-C11-T001, KDS-E02-C16-T001 |
| [KDS-E06-C15-T001](stages/E06.md#kds-e06-c15-t001) | Configuración de proveedor (Groq) y página de IA | P2 | 2 | KDS-E06-C14-T001 |
| [KDS-E06-C16-T001](stages/E06.md#kds-e06-c16-t001) | Evaluar UI para integraciones MCP | P3 | 1 | KDS-E06-C07-T001 |
| [KDS-E07-C01-T001](stages/E07.md#kds-e07-c01-t001) | Extraer secciones de `AdminPage` sin cambio visual | P0 | 5 | KDS-E04-C12-T001 |
| [KDS-E07-C02-T001](stages/E07.md#kds-e07-c02-t001) | Empresas: alta y empresa activa | P1 | 2 | KDS-E07-C01-T001 |
| [KDS-E07-C03-T001](stages/E07.md#kds-e07-c03-t001) | Usuarios: alta, listado y estado | P1 | 3 | KDS-E07-C01-T001, KDS-E02-C11-T001 |
| [KDS-E07-C04-T001](stages/E07.md#kds-e07-c04-t001) | Áreas (incluye corrección de copy VA-07) | P2 | 2 | KDS-E07-C01-T001 |
| [KDS-E07-C05-T001](stages/E07.md#kds-e07-c05-t001) | Grupos, roles y permisos | P1 | 3 | KDS-E07-C01-T001 |
| [KDS-E07-C06-T001](stages/E07.md#kds-e07-c06-t001) | Layout común de páginas de configuración | P2 | 2 | KDS-E02-C03-T002 |
| [KDS-E07-C07-T001](stages/E07.md#kds-e07-c07-t001) | Auditoría: detalle legible, fechas locales y filtro | P2 | 3 | — |
| [KDS-E07-C08-T001](stages/E07.md#kds-e07-c08-t001) | Tablas empresariales: orden y responsive (FB-14) | P2 | 3 | KDS-E02-C11-T001 |
| [KDS-E07-C09-T001](stages/E07.md#kds-e07-c09-t001) | Evaluar filtros avanzados en Auditoría y Usuarios | P3 | 2 | KDS-E07-C07-T001 |
| [KDS-E07-C10-T001](stages/E07.md#kds-e07-c10-t001) | Estados vacíos, carga y error en administración | P2 | 2 | KDS-E07-C05-T001 |
| [KDS-E07-C11-T001](stages/E07.md#kds-e07-c11-t001) | Evaluar métricas administrativas | P3 | 2 | KDS-E07-C10-T001 |
| [KDS-E07-C12-T001](stages/E07.md#kds-e07-c12-t001) | Extraer secciones de `ProfilePage` sin cambio visual | P1 | 3 | KDS-E04-C12-T001 |
| [KDS-E07-C12-T002](stages/E07.md#kds-e07-c12-t002) | Perfil, avatar privado y permisos con KDS | P2 | 3 | KDS-E07-C12-T001 |
| [KDS-E08-C01-T001](stages/E08.md#kds-e08-c01-t001) | Auditoría de accesibilidad WCAG 2.2 AA | P0 | 5 | KDS-E07-C12-T002, KDS-E06-C15-T001, KDS-E05-C10-T002 |
| [KDS-E08-C02-T001](stages/E08.md#kds-e08-c02-t001) | Navegación por teclado | P0 | 3 | KDS-E08-C01-T001 |
| [KDS-E08-C03-T001](stages/E08.md#kds-e08-c03-t001) | Lectores de pantalla | P0 | 3 | KDS-E08-C01-T001 |
| [KDS-E08-C04-T001](stages/E08.md#kds-e08-c04-t001) | Contraste y preferencias del sistema | P1 | 2 | KDS-E08-C01-T001 |
| [KDS-E08-C05-T001](stages/E08.md#kds-e08-c05-t001) | Gestión de foco | P1 | 2 | KDS-E08-C01-T001 |
| [KDS-E08-C06-T001](stages/E08.md#kds-e08-c06-t001) | Responsive design | P1 | 2 | KDS-E07-C12-T002 |
| [KDS-E08-C07-T001](stages/E08.md#kds-e08-c07-t001) | Compatibilidad entre navegadores | P1 | 3 | KDS-E07-C12-T002 |
| [KDS-E08-C08-T001](stages/E08.md#kds-e08-c08-t001) | Rendimiento de renderización | P2 | 2 | KDS-E07-C12-T002 |
| [KDS-E08-C09-T001](stages/E08.md#kds-e08-c09-t001) | Optimización de CSS | P2 | 2 | KDS-E07-C12-T002 |
| [KDS-E08-C10-T001](stages/E08.md#kds-e08-c10-t001) | Optimización del bundle | P2 | 2 | KDS-E07-C12-T002 |
| [KDS-E08-C11-T001](stages/E08.md#kds-e08-c11-t001) | Pruebas unitarias | P1 | 2 | KDS-E07-C12-T002 |
| [KDS-E08-C12-T001](stages/E08.md#kds-e08-c12-t001) | Pruebas de integración | P1 | 3 | KDS-E07-C12-T002 |
| [KDS-E08-C13-T001](stages/E08.md#kds-e08-c13-t001) | Pruebas E2E con servicios reales | P1 | 3 | KDS-E07-C12-T002 |
| [KDS-E08-C14-T001](stages/E08.md#kds-e08-c14-t001) | Visual Regression Testing completo | P0 | 2 | KDS-E07-C12-T002, KDS-E06-C15-T001, KDS-E05-C10-T002 |
| [KDS-E08-C15-T001](stages/E08.md#kds-e08-c15-t001) | Seguridad del frontend y CSP | P1 | 3 | KDS-E07-C12-T002 |
| [KDS-E08-C16-T001](stages/E08.md#kds-e08-c16-t001) | Validación offline | P1 | 1 | KDS-E07-C12-T002 |
| [KDS-E08-C17-T001](stages/E08.md#kds-e08-c17-t001) | Validación de todos los flujos funcionales | P0 | 3 | KDS-E07-C12-T002, KDS-E06-C15-T001, KDS-E05-C10-T002 |
| [KDS-E09-C01-T001](stages/E09.md#kds-e09-c01-t001) | Activar `@layer krondocs-legacy` bajo `kron` | P1 | 3 | KDS-E08-C17-T001 |
| [KDS-E09-C01-T002](stages/E09.md#kds-e09-c01-t002) | Retirar hojas legadas sin consumidores | P1 | 5 | KDS-E09-C01-T001 |
| [KDS-E09-C02-T001](stages/E09.md#kds-e09-c02-t001) | Retirar extensiones resueltas por KDS (FB-xx) | P2 | 3 | KDS-E09-C12-T001 |
| [KDS-E09-C03-T001](stages/E09.md#kds-e09-c03-t001) | Limpiar fuentes, claves y dependencias obsoletas | P2 | 2 | KDS-E09-C01-T002 |
| [KDS-E09-C04-T001](stages/E09.md#kds-e09-c04-t001) | Consolidar `shared/components` en `shared/ui` | P2 | 3 | KDS-E09-C02-T001 |
| [KDS-E09-C05-T001](stages/E09.md#kds-e09-c05-t001) | Actualizar DESIGN_SYSTEM, BRAND_GUIDELINES y DEVELOPMENT | P1 | 2 | KDS-E09-C04-T001 |
| [KDS-E09-C06-T001](stages/E09.md#kds-e09-c06-t001) | Documentar contratos de cada adaptador y extensión | P2 | 3 | KDS-E09-C04-T001 |
| [KDS-E09-C07-T001](stages/E09.md#kds-e09-c07-t001) | Actualizar capturas oficiales | P2 | 2 | KDS-E09-C01-T002 |
| [KDS-E09-C08-T001](stages/E09.md#kds-e09-c08-t001) | Actualizar demostraciones | P3 | 2 | KDS-E09-C07-T001 |
| [KDS-E09-C09-T001](stages/E09.md#kds-e09-c09-t001) | Actualizar landing con capturas finales | P3 | 1 | KDS-E09-C07-T001 |
| [KDS-E09-C10-T001](stages/E09.md#kds-e09-c10-t001) | Quality gates en CI (presupuestos, lint CSS, visual) | P1 | 3 | KDS-E09-C01-T002 |
| [KDS-E09-C11-T001](stages/E09.md#kds-e09-c11-t001) | Validar CI/CD completo y estrategia de ramas | P1 | 2 | KDS-E09-C10-T001 |
| [KDS-E09-C12-T001](stages/E09.md#kds-e09-c12-t001) | Documentar estrategia de actualización de KDS | P1 | 2 | — |
| [KDS-E09-C13-T001](stages/E09.md#kds-e09-c13-t001) | Estrategia de mantenimiento y propiedad | P2 | 1 | KDS-E09-C12-T001 |
| [KDS-E09-C14-T001](stages/E09.md#kds-e09-c14-t001) | Preparar release y notas | P1 | 2 | KDS-E09-C11-T001 |
| [KDS-E09-C15-T001](stages/E09.md#kds-e09-c15-t001) | Auditoría final y cierre de la iniciativa | P0 | 3 | KDS-E09-C14-T001 |
