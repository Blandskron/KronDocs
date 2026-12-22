# Referencia técnica de Kron Design System (KDS)

Volver al [Roadmap único](../ROADMAP.md) · [Guía de adaptadores React](../../frontend/src/shared/ui/kds/README.md)

Consolida los presupuestos de rendimiento, controles visuales, componentes pendientes, hallazgos abiertos (`VA-*`) y propuestas de evolución para `KronDesignSystem` (`FB-*`). Retirar filas conforme se cierren en `I1`–`I7`.

---

## 1. Presupuestos y controles de calidad

| Indicador | Línea base (`45a52ec`) | Referencia reciente | Presupuesto durante migración |
| --- | --- | --- | --- |
| CSS de producción | 60,8 kB (11,4 kB gzip) | 75,9 kB (14,3 kB gzip) | ≤ +4 kB gzip durante convivencia (`I1`–`I6`); por debajo de línea base en `I7` |
| JS inicial (`index-*.js`) | 233,9 kB (73,9 kB gzip) | 277,8 kB (87,5 kB gzip) | Revisar y optimizar en `I7` |
| Lighthouse landing / app | 86/77 móvil · A11y 100 | Revalidar en `I7` | Igual o superior en `I7` |

**Controles obligatorios antes de cerrar cualquier tarea de frontend:**
1. En `frontend/`: `npm run format`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm test`, `npm run build` y `npm run test:browser` (cuando haya Chromium).
2. Validar teclado (`Tab`, `Shift+Tab`, flechas, `Escape`, foco visible), `axe` en claro/oscuro y capturas a `390`, `768` y `1280` px sin orígenes externos (`offline.spec.js`).
3. **Snapshots visuales:** los 72 PNG oficiales viven en `frontend/tests/browser/visual.spec.js-snapshots/` y se generan únicamente en Linux (CI o contenedor Playwright fijado en `.github/workflows/ci-fast.yml`) para evitar diferencias de tipografía entre SO.
4. Para documentación: `python scripts/ci/check_docs_links.py`.

---

## 2. Decisiones vigentes de diseño y cascada

- Superficies opacas y neutras (blancos en claro, grises/negros en oscuro), botón principal monocromo y acentos `krondocs` con contraste WCAG 2.2 AA verificado.
- Tipografías locales (sin CDN): **Inter** (UI), **Sora** (marca/landing), **Source Serif 4** (lectura editorial) y **JetBrains Mono** (código).
- Orden de capas en [frontend/src/shared/styles/index.css](../../frontend/src/shared/styles/index.css): el CSS legado sin capa conserva prioridad hasta `I7` (`@layer krondocs-legacy` bajo `kron`). Comprobar siempre consumidores compartidos (incluidas tablas Markdown) antes de retirar reglas.
- Fijar versión exacta de `@blandskron/design-system` (sin `^` ni `latest`).

---

## 3. Componentes y selectores pendientes de migración

| Componente / Área | KDS / Estrategia | Incremento | Nota |
| --- | --- | --- | --- |
| `ErrorState` + `ErrorBoundary` | `.k-alert` + acción reintento | `I1` | Retira `role="alert"` ad-hoc de `PageState` |
| `Skeleton`, `Spinner` + `PageState` | `.k-skeleton`, `.k-spinner` | `I1` | Respeta `prefers-reduced-motion` |
| `Progress` (subida/descarga) | `<progress>` nativo (FB-16) | `I1` | Determinado e indeterminado |
| `Pagination` + `LibraryPagination` | `.k-nav` | `I1` | Reemplaza paginación legada |
| `Toast` (notificaciones globales) | Extensión FB-01 | `I1` | `role="status"`, sin robar foco |
| `FormSection` + `Tooltip` | Extensión / FB-12 | `I1` | Sin `interactions.js` |
| `AuthenticatedLayout`, `Sidebar`, `PageHeader`, `SegmentedControl`, `CommandPalette` | `.k-shell`, `.k-nav`, `.k-toolbar` (FB-07/09/10) | `I2` | Cierra `VA-01`, `VA-02`, `VA-03` |
| Biblioteca, tarjetas, carpetas, carga (FB-17), KPIs (FB-15), asignaciones, Drive, PDF | `.k-card`, `.k-input`, `DataTable` | `I3` | Cierra `VA-04`, `VA-08` |
| Chat (FB-18), `SafeMarkdown` (FB-19), citas, `AgentRunPanel`, Studio, `SettingsAI` | Extensiones dominio + `k-card`/`k-badge` | `I4` | Cierra `VA-06` |
| `LoginPage`, `AdminPage`, `AuditLogsPage`, `ProfilePage` | OIDC PKCE + `Select`/`DataTable`/`Avatar` | `I6` | Cierra `VA-07`, `VA-09` tras cutover KronIAM |
| Selectores legados en `global.css` / `tokens.css` / `chat.css` | Activar `@layer krondocs-legacy` y purgar | `I7` | Solo tras migrar todas las vistas |

### Hallazgos visuales abiertos (`VA-*`)

- **VA-01 (Alta · `I2`):** doble botón de menú en móvil.
- **VA-02 (Alta · `I2`):** sidebar expandida en tablet (`768 px`) comprime KPIs.
- **VA-03 (Media · `I2`):** cabeceras heterogéneas entre páginas.
- **VA-04 (Media · `I3`):** exceso de contenedores anidados/sombras en Documentos.
- **VA-06 (Media · `I4`):** textos técnicos expuestos (`studio.artifacts`, `Plantilla P0`, `snake_case`).
- **VA-07 (Baja · `I2`/`I6`):** tildes faltantes (`todavia`, `Areas`).
- **VA-08 (Media · `I3`):** 4 estilos de botón en la misma fila de cabecera en Documentos.
- **VA-09 (Baja · `I6`):** `<select>` nativo sin estilo coherente en Admin móvil.

---

## 4. Propuestas trazables para `KronDesignSystem` (`FB-*`)

Solo propuestas genéricas del ecosistema KRON (las piezas documentales —citas, visor, HITL, flashcards, tarjeta de documento— permanecen en KronDocs). Al resolverse en KDS, se retira su extensión local en `I7`.

| ID | Tipo | Propuesta resumida | Estado en KronDocs |
| --- | --- | --- | --- |
| `FB-01` | CMP | `k-empty` y `Toast` | `EmptyState` listo; `Toast` en `I1` |
| `FB-02` | VAR | `k-button` `danger` y cuadrado solo-icono | Extensión en `extensions/button.css` |
| `FB-03` | VAR | Hover sin subrayado para iconos/toolbar | Pendiente en KDS |
| `FB-04` | TOK | Roles `ai`, `verified`, `pending` | Extensión en `extensions/tokens.css` y `badge.css` |
| `FB-05` | TOK | Pasos de espaciado 20 y 48 px | Pendiente en KDS |
| `FB-06` | TOK | Elevación `--kron-shadow-overlay` | Extensión `--kd-shadow-overlay` |
| `FB-07` | CMP | `k-page-header` con eyebrow/descripción/acciones | `I2` |
| `FB-08` | BUG | `.k-icon` compatible con SVG inline `currentColor` | Adaptador `Icon.tsx` |
| `FB-09` | CMP | `k-segmented` (tema y modos) | `I2` / `I4` |
| `FB-10` | CMP | Shell con sidebar colapsable y drawer `<dialog>` | `I2` |
| `FB-11` | A11Y | `prefers-reduced-transparency` y `prefers-contrast: more` | `I7` |
| `FB-12` | INT | Equivalente React de `data-k-tip` | `I1` |
| `FB-13` | CMP | `k-menu` (APG Menu Button) | Extensión `ActionMenu.tsx` |
| `FB-14` | CMP | Tabla responsive + `aria-sort` | `DataTable` listo; orden en `I6` |
| `FB-15` | CMP | `k-stat` (KPI con `tabular-nums`) | `I3` |
| `FB-16` | CMP | Barra de progreso determinada/indeterminada | `I1` |
| `FB-17` | CMP | Zona de carga de archivos | `I3` |
| `FB-18` | CMP | Burbujas de conversación | `I4` |
| `FB-19` | CMP | `k-prose` para Markdown | `I4` |
| `FB-20..24` | DOC/INT | Adaptadores React tipados, enlaces npm, `--save-exact`, tokens `display`/`serif` y guía `@layer` | Propuestas documentales para KDS |
