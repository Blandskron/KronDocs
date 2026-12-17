# Matriz de compatibilidad KronDocs ↔ KDS 0.1.0-alpha.1

Solo figuran los componentes con migración pendiente. Estados: **CD** compatible directamente, **CA** compatible mediante adaptación (adaptador React sobre clases `.k-*`), **EX** requiere extensión de KronDocs, **KDS** requiere desarrollo en KronDesignSystem, **INV** requiere investigación adicional y **NA** no aplica.

Alcance: **G** genérico del ecosistema KRON y **D** exclusivo del dominio documental.

## Componentes por migrar

| KronDocs | KDS | Estado | Alcance | Nota |
|---|---|---|---|---|
| `textarea` (composer) | `.k-input` | CA + EX | D | Composer con autoaltura: extensión |
| `PageHeader` | `.k-toolbar` | CA + EX | G | Falta eyebrow y descripción (FB-07) |
| `PageState` (carga, vacío, error) | `.k-spinner`, `.k-skeleton`, `.k-alert` | CA | G | Estado vacío: falta (FB-01) |
| Alertas en línea (`role=status/alert`) | `.k-alert` + `data-status` | CA | G | `InlineAlert` listo; los usos de features migran con su módulo (E04–E07) y revisan su rol |
| Toasts o notificaciones globales | — | KDS | G | FB-01 |
| `ThemeSwitcher` (3 estados) | — | EX → KDS | G | Selector segmentado: FB-09 |
| Selector de modos de chat | — | EX → KDS | G | FB-09 |
| `AppShell` + drawer móvil | `.k-shell` | CA + EX | G | Drawer y colapso: FB-10 |
| `Sidebar` | `.k-nav` | CA + EX | G | Secciones, recientes y colapso |
| `CommandPalette` | `data-k-commands` | NA (se conserva React) | G | La versión KDS manipula DOM y no conoce permisos |
| Pestañas de vistas | `data-k-tabs` / `.k-nav` | CA | G | Usar el patrón ARIA sin `interactions.js` (React gestiona el estado) |
| Tooltip | `data-k-tip` | INV | G | Requiere un equivalente React (FB-12) |
| Menú de acciones (⋮) | — | EX → KDS | G | `ActionMenu` listo (FB-13, FB-06); consumidores en E04-C07 y E05-C01-T003 |
| `LibraryPagination` | Ruta y paginación (`k-nav`) | CA | G | |
| Tablas (Auditoría, Ollama y Studio) | `.k-table` | CA | G | Responsive y orden: FB-14 |
| Tarjeta de documento | `.k-card` | CA + EX | D | Sobre `Card` (E02); migra en E05-C01-T003 |
| KPI Bento | — | EX → KDS | G | `k-stat` (FB-15) |
| Avatar | `.k-avatar` | CD | G | |
| Progreso (subida y descarga de modelos) | — | KDS | G | FB-16 |
| Zona de carga de archivos | — | EX → KDS | G | FB-17 |
| Burbujas de chat | Plantilla "Conversación" (solo HTML) | EX → KDS | G | FB-18 |
| Citas `[Fuente N]` y fuentes verificadas | — | EX | D | Dominio documental |
| `SafeMarkdown` (prosa) | — | EX → KDS | G | `k-prose` (FB-19) |
| Bloques de código y Code Mode | `code/pre` en mono | CA + EX | G/D | |
| `AgentRunPanel` (HITL) | — | EX | D | Usa `k-card`, `k-alert` y `k-badge` |
| Flashcards y quiz | — | EX | D | |
| Visor de documentos | — | EX | D | |
| `ErrorBoundary` (fallback) | `.k-alert` | CA | G | Lógica intacta; fallback con ErrorState (E02-C15) |

## Selectores compartidos que requieren revisión

| Origen y selectores | Testigo KDS y efecto | Migración que debe resolverlo |
| --- | --- | --- |
| [global.css](../../../frontend/src/shared/styles/legacy/global.css) universal, body y #root | El tamaño de caja coincide. El lienzo, altura, scroll y fuente se heredan del shell. | E09-C01-T001, limitar el reset al shell antes de cambiar capas |
| global.css, button, input, textarea, select y button:disabled | .k-button y .k-input heredan fuente, transición y cursor. `button.k-button` recupera el peso de KDS; el tamaño sigue heredado. El botón deshabilitado conserva 0,55 frente a 0,65 de KDS hasta activar la capa legado. | E09-C01-T001 |
| global.css, controles, a, summary y :where(...):focus-visible | Foco de .k-button, .k-input y .k-check con separación de 2 px frente a 3 px. Revisar también tap-highlight. | E09-C01-T001 |
| global.css, input excepto checkbox y radio, textarea, select y ::placeholder | .k-input (campos y select) queda fuera de la regla y usa borde, fondo, relleno y densidad de KDS. Casillas y radios heredan el acento con contraste ≥ 3:1. La regla queda para controles sin migrar. | E09-C01-T001 |
| global.css, a | El enlace puede ganar al color de a.k-button. Aún no hay enlaces con aspecto de botón; comprobar el enlace dentro de la capa kron al crear el primero. | E09-C01-T001 |
| global.css, medios de movimiento reducido y colores forzados, universal y pseudoelementos, button, input, select, textarea y dialog | Mantener la protección de accesibilidad para .k-button, .k-input y .k-dialog hasta verificar equivalencia. | E09-C01-T001 |
| [dialogs.css](../../../frontend/src/shared/styles/legacy/dialogs.css) 1–17, dialog, dialog::backdrop y dialog button | Las reglas se limitan a `dialog:where(:not(.k-dialog))` y `.k-button` queda excluido del color de `dialog button`. Solo los `<dialog>` propios de Google Drive conservan el estilo legado. | E02-C10-T002 |
| [tokens.css](../../../frontend/src/shared/styles/legacy/tokens.css), :root, data-theme y html.kron | Esquema de color, fuentes y excepciones de alto contraste compartidas por todos los controles. | E09-C01-T001, conservar las excepciones accesibles |
| [chat.css](../../../frontend/src/shared/styles/legacy/chat.css), button.citation-chip:hover | Solo coincide al combinar citation-chip con .k-button. Revisar hover y foco al migrar el botón. | KDS-E06-C05-T001 |

Los descendientes con clases propias se revisan al migrar cada componente. E09-C01-T002 retira las hojas sin consumidores después de comprobar el orden y las capturas.
