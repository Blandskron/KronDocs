# Propuestas de evolución para KronDesignSystem

Propuestas detectadas al planificar la adopción en KronDocs. **No se han creado issues ni cambios en KronDesignSystem.** Cada propuesta está lista para convertirse en una issue independiente cuando se autorice, siguiendo [GOVERNANCE de KDS](https://github.com/Blandskron/KronDesignSystem/blob/main/docs/GOVERNANCE.md): casos de uso, alternativas, impacto y capturas en claro y oscuro.

Clasificación: **CMP** componente reutilizable, **TOK** nuevo token, **VAR** nueva variante, **A11Y** accesibilidad, **DOC** documentación, **INT** integración React, **BUG** corrección y **PERF** rendimiento.

| ID | Tipo | Propuesta | Prioridad | Requisitos | Criterios de aceptación | Aplicación pendiente |
|---|---|---|---|---|---|---|
| FB-01 | CMP | Notificación o toast y estado vacío (`k-empty`) | P1 | `role=status`, sin mover foco, acción opcional, cierre con teclado | Ficha en catálogo, axe en ambos temas y prueba de teclado | E02-C07, E02-C14 |
| FB-02 | VAR | `k-button` `data-variant="danger"` y variante cuadrada solo-icono | P1 | Contraste ≥ 4.5 y objetivo ≥ 24 px (recomendado 40) | Fichas con nombre accesible obligatorio y prueba de 3 densidades | Propuesta para KDS. Extensión en `extensions/button.css` |
| FB-03 | VAR | Hover de botón sin subrayado para botones con icono o de toolbar | P2 | Mantener un indicador no cromático | Decisión documentada y captura en ambos temas | Propuesta para KDS. D-06: el botón cuadrado usa fondo |
| FB-04 | TOK | Roles semánticos `ai`, `verified` y `pending` (texto, fondo y borde) | P1 | Contraste validado por `scripts/tokens.mjs` | Tokens en `themes.json` y prueba de contraste | Propuesta para KDS. Extensión en `extensions/tokens.css` y `extensions/badge.css`; citas en E06-C05 |
| FB-05 | TOK | Pasos de espaciado 20 y 48 px | P2 | Sin romper alias existentes | Escala ampliada y lint | Propuesta para KDS |
| FB-06 | TOK | Elevación para overlays (menús, popovers y toasts) | P1 | Visible en oscuro; respeta `forced-colors` | Token `--kron-shadow-overlay` y ficha de menú | Propuesta para KDS. Extensión `--kd-shadow-overlay` en `extensions/tokens.css` |
| FB-07 | CMP | Cabecera de página (`k-page-header`) con eyebrow, título, descripción y acciones | P1 | Orden de lectura correcto y reflujo a 320 px | Ficha y plantilla actualizada | E04-C02 |
| FB-08 | BUG | `.k-icon` con `filter: invert(1)` no sirve para SVG inline `currentColor` | P1 | Iconos que hereden `color` | Ficha de icono inline y documentación de uso con `lucide` | Propuesta para KDS |
| FB-09 | CMP | Control segmentado (`k-segmented`) para tema y modos | P1 | `radiogroup` o botones `aria-pressed`, flechas | Ficha y prueba de teclado | E04-C09, E06-C01 |
| FB-10 | CMP | Shell con barra lateral colapsable y drawer móvil | P0 | `<dialog>` para el drawer, retorno de foco y `inert` del fondo | Plantilla, E2E a 320, 768 y 1280 px | E04-C01, E04-C03 |
| FB-11 | A11Y | Soporte `prefers-reduced-transparency` y `prefers-contrast: more` | P2 | Superficies sólidas y bordes reforzados | Prueba con emulación de medios | E08-C04 |
| FB-12 | INT | Equivalente React de `data-k-tip` (ayuda contextual) | P2 | Sin dependencia de `interactions.js` | Fixture React en `examples/` | E02-C08 |
| FB-13 | CMP | Menú de acciones (`k-menu`) con botón disparador | P1 | Patrón APG Menu Button, Escape y flechas | Ficha, axe y teclado | Propuesta para KDS. Extensión `shared/ui/ActionMenu.tsx` y `useMenuButton` |
| FB-14 | CMP | Tabla responsive (apilada o con scroll accesible) y cabecera ordenable | P1 | `aria-sort` y caption | Ficha a 320 px | Extensión `DataTable` en [table.css](../../../frontend/src/shared/styles/extensions/table.css); orden en E07-C08 |
| FB-15 | CMP | Estadística o KPI (`k-stat`) con `tabular-nums` | P2 | Etiqueta asociada al valor | Ficha | E05-C01 |
| FB-16 | CMP | Barra de progreso determinada e indeterminada | P1 | `<progress>` nativo con etiqueta | Ficha y movimiento reducido | E02-C16 |
| FB-17 | CMP | Zona de carga de archivos | P2 | Input nativo accesible; arrastrar es opcional | Ficha y prueba de teclado | E05-C03 |
| FB-18 | CMP | Burbujas de conversación (usuario y asistente) | P2 | Lectura secuencial y región `log` | Ficha derivada de la plantilla "Conversación" | E06-C01 |
| FB-19 | CMP | Prosa (`k-prose`) para Markdown: títulos, listas, tablas, código y citas | P1 | Medida de lectura y contraste | Ficha con contenido largo | E06-C04 |
| FB-20 | INT | Paquete o guía oficial de adaptadores React tipados | P1 | Sin estado propio, `forwardRef`, tipos exportados | Fixture React ampliado; decisión de gobernanza registrada | Propuesta para KDS |
| FB-21 | DOC | Incluir la documentación en el paquete npm o usar enlaces absolutos en el README de npm | P2 | Sin enlaces rotos en npmjs.com | Comprobación de enlaces del TGZ | — |
| FB-22 | DOC | Recomendar `--save-exact` también en el README de npm y no etiquetar alfas como `latest` | P1 | `latest` reservado a estables | `npm view` muestra `latest` sin prerelease | Propuesta para KDS |
| FB-23 | TOK | Tokens tipográficos opcionales `display` y `serif` (lectura larga) | P3 | Fuentes OFL autohospedadas opcionales | Hoja opcional sin cargar por defecto | Propuesta para KDS |
| FB-24 | DOC | Documentar la convivencia con CSS legado sin capa y la estrategia `@layer` del consumidor | P2 | Ejemplo con capa legado | Guía en INTEGRATION | Propuesta para KDS |

## Clasificación por destino

| Destino | Propuestas |
|---|---|
| Exclusivas de KronDocs (no se proponen) | Citas, visor, lectura editorial, HITL, flashcards y tarjeta de documento |
| Componentes reutilizables | FB-01, 07, 09, 10, 13, 14, 15, 16, 17, 18, 19 |
| Nuevos tokens | FB-04, 05, 06, 23 |
| Nuevas variantes | FB-02, 03 |
| Accesibilidad | FB-11 |
| Documentación | FB-21, 22, 24 |
| Integración React | FB-12, 20 |
| Corrección | FB-08 |

Cada vez que KronDocs implemente una extensión que dependa de una propuesta, la tarea debe registrar el ID `FB-xx` en su evidencia. Así, al llegar la versión de KDS que la resuelva, la extensión se retira de forma trazable (E09-C02).
