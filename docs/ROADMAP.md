# Roadmap de KronDocs

Este documento reúne el trabajo pendiente. Al cerrar una tarea, conserva su evidencia en el PR y actualiza el contrato del componente. El historial de entregas se consulta en Git.

## I4 · Chat, agentes, Studio e IA

**Pendiente.** Usar los [adaptadores KDS](../frontend/src/shared/ui/kds/README.md) existentes. Las citas, la aprobación humana y las tarjetas de estudio siguen siendo responsabilidad de KronDocs.

- [ ] Unificar el layout del chat, selector de modo y panel de historial. Adaptar burbujas, entrada de mensajes, Markdown seguro, citas y estados de streaming (FB-09, FB-18, FB-19).
- [ ] Adaptar el panel de ejecuciones, Code Mode y las solicitudes de aprobación. Comprobar aceptación, rechazo y cancelación.
- [ ] Migrar los artefactos de Knowledge Studio, las tarjetas SM-2 y los cuestionarios. Sustituir textos técnicos visibles como `studio.artifacts` y `Plantilla P0` por nombres comprensibles (VA-06).
- [ ] Migrar la configuración de Groq y Ollama sobre WorkspaceControl. Probar errores de conexión y permisos insuficientes.
- [ ] Revisar dónde hacen falta Skeleton y Tooltip antes de añadir consumidores.

**Cierre.** Las pruebas de chat, agentes, Studio y configuración de IA pasan en ambos temas. Registrar el resultado según la [guía de verificación frontend](../frontend/docs/DEVELOPMENT.md#verificación).

## I7 · Accesibilidad y entrega

**Pendiente. Depende de I4.**

- [ ] Auditar WCAG 2.2 AA con teclado, lector de pantalla, foco visible, contraste, zoom al 400 % y preferencias de contraste y transparencia (FB-11).
- [ ] Activar la capa `krondocs-legacy` en el [orden de estilos](../frontend/src/shared/styles/index.css). Revisar tablas Markdown y selectores compartidos antes de retirar reglas de global.css, tokens.css y chat.css.
- [ ] Alinear la landing y la aplicación con la [guía de marca](BRAND_GUIDELINES.md). Validar CSP, uso sin red, temas y vistas móviles.
- [ ] Regenerar las [capturas y el vídeo](../scripts/screenshots/README.md) después de estabilizar la interfaz.

**Cierre.** Cumplir los [presupuestos y controles visuales](BENCHMARK.md), pasar la suite E2E y completar la [verificación de entrega](release/README.md). Retirar de la documentación las instrucciones temporales que hayan quedado obsoletas.

## Seguimiento con KronDesignSystem

Estas propuestas son externas. Mantener las extensiones locales mientras no exista un equivalente verificado en la versión fijada de KDS. Retirar cada fila cuando se resuelva la dependencia y se comprueben sus consumidores.

| ID | Tipo | Propuesta resumida | Estado en KronDocs |
| --- | --- | --- | --- |
| `FB-01` | CMP | `k-empty` y `Toast` | Extensiones `EmptyState.tsx` y `Toast.tsx` |
| `FB-02` | VAR | `k-button` `danger` y cuadrado solo-icono | Extensión en `extensions/button.css` |
| `FB-03` | VAR | Hover sin subrayado para iconos/toolbar | Pendiente en KDS |
| `FB-04` | TOK | Roles `ai`, `verified`, `pending` | Extensión en `extensions/tokens.css` y `badge.css` |
| `FB-05` | TOK | Pasos de espaciado 20 y 48 px | Pendiente en KDS |
| `FB-06` | TOK | Elevación `--kron-shadow-overlay` | Extensión `--kd-shadow-overlay` |
| `FB-07` | CMP | `k-page-header` con eyebrow/descripción/acciones | Extensión `PageHeader.tsx` y `extensions/page-header.css` |
| `FB-08` | BUG | `.k-icon` compatible con SVG inline `currentColor` | Adaptador `Icon.tsx` |
| `FB-09` | CMP | `k-segmented` (tema y modos) | Extensión `SegmentedControl.tsx` (tema y densidad); los modos del chat, en `I4` |
| `FB-10` | CMP | Shell con sidebar colapsable y drawer `<dialog>` | `AuthenticatedLayout.tsx` y `legacy/navigation.css` |
| `FB-11` | A11Y | `prefers-reduced-transparency` y `prefers-contrast: more` | `I7` |
| `FB-12` | INT | Equivalente React de `data-k-tip` | Extensión `Tooltip.tsx` |
| `FB-13` | CMP | `k-menu` (APG Menu Button) | Extensión `ActionMenu.tsx` |
| `FB-14` | CMP | Tabla responsive + `aria-sort` | Extensión `DataTable` (`Table.tsx`), con `sort` por columna |
| `FB-15` | CMP | `k-stat` (KPI con `tabular-nums`) | Extensión `Stat.tsx` y `extensions/stat.css` |
| `FB-16` | CMP | Barra de progreso determinada/indeterminada | Extensión `Progress.tsx` |
| `FB-17` | CMP | Zona de carga de archivos | Extensión `FileDropzone.tsx` y `extensions/dropzone.css` |
| `FB-18` | CMP | Burbujas de conversación | `I4` |
| `FB-19` | CMP | `k-prose` para Markdown | `I4` |
| `FB-20..24` | DOC/INT | Adaptadores React tipados, enlaces npm, `--save-exact`, tokens `display`/`serif` y guía `@layer` | Propuestas documentales para KDS |
