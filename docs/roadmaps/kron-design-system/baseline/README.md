# Línea base visual

Capturas generadas el 2026-12-14 con una copia temporal (no versionada) de `scripts/screenshots/capture_showcase_local.mjs`, usando contratos simulados en loopback y datos sintéticos. DPR 1, WebP calidad 80.

| Carpeta | Viewport |
|---|---|
| `desktop/` | 1280 × 800 |
| `tablet/` | 768 × 1024 |
| `mobile/` | 390 × 844 |

Cada carpeta contiene 12 flujos en tema claro y su variante `-dark`: login, document-chat, agent-orchestrator, documents, document-assignments, ai-settings, ai-settings-groq, knowledge-studio, knowledge-studio-study, audit-logs, admin-panel y applications-drive.

Estas capturas son el estado previo a la migración y la evidencia de los hallazgos. Para validar cambios usa las [referencias de Playwright](../QUALITY_GATES.md).

**Rutas sin captura en la línea base:** `/profile`, `/documents/managed`, `/documents/notifications`, `/documents/folders`, `/documents/favorites` y `/applications/google-drive`, además de los diálogos (vista previa, mover, crear carpeta, transferencia, confirmación). Se capturan en [KDS-E00-C05-T002](../stages/E00.md#kds-e00-c05-t002) antes de migrar esos módulos.

## Hallazgos abiertos

| ID | Hallazgo | Evidencia | Severidad | Etapa |
|---|---|---|---|---|
| VA-01 | **Doble botón de menú en móvil**: el disparador global del drawer y otro dentro de la cabecera de página | `mobile/admin-panel.webp` | Alta | E04 |
| VA-02 | En tablet (768 px) la barra lateral sigue expandida y ocupa cerca del 37 % del ancho; los KPIs se comprimen en cuatro columnas estrechas | `tablet/documents-dark.webp`, `tablet/knowledge-studio-dark.webp` | Alta | E04 |
| VA-03 | Cabeceras de página heterogéneas: Documentos, Admin, Studio y Auditoría usan estructuras y alineaciones distintas | Escritorio, varias capturas | Media | E04/E05 |
| VA-04 | Exceso de contenedores con radio grande, sombra y desenfoque (lienzo con grilla, tarjeta dentro de tarjeta) frente a la dirección minimalista solicitada | `desktop/documents.webp` | Media | `Card` e `Inset` listos en E02; aplicar en E05-C01 |
| VA-06 | Textos técnicos expuestos al usuario: "studio.artifacts", "Plantilla P0", acciones `snake_case` | `tablet/knowledge-studio-dark.webp`, `desktop/audit-logs.webp` | Media | E06/E07 |
| VA-07 | Ortografía: "Sin conversaciones todavia", "Areas" | Barra lateral, `mobile/admin-panel.webp` | Baja | E04/E07 |
| VA-08 | Botones de acción de cabecera con cuatro estilos distintos en una misma fila (Documentos) | `desktop/documents.webp` | Media | `Button` listo en E02; aplicar en E05-C01-T002 |
| VA-09 | `select` nativo sin estilo coherente con los inputs (Admin móvil) | `mobile/admin-panel.webp` | Baja | Adaptador `Select` listo en E02; falta migrar Admin (E07) |

En Auditoría, comprobar la lectura del JSON en E07-C07. Validar también la política CSP de Nginx antes de la entrega.

## Rutas y permisos que deben conservarse

| Ruta | Título | Página | Permiso de UI | Etapa |
|---|---|---|---|---|
| `/login` | Iniciar sesión | `LoginPage` | Público | E04 |
| `/` | Chat documental | `ChatPage` | `use_chat` o superusuario | E06 |
| `/documents` | Documentos | `DocumentSearchPage` (vista `all`) | Autenticado | E05 |
| `/documents/assignments` | Asignaciones | `DocumentSearchPage` | Autenticado | E05 |
| `/documents/managed` | Documentos gestionados | `DocumentSearchPage` | Autenticado | E05 |
| `/documents/notifications` | Notificaciones | `DocumentSearchPage` | Autenticado | E05 |
| `/documents/folders` | Carpetas | `DocumentSearchPage` | Autenticado | E05 |
| `/documents/favorites` | Favoritos | `DocumentSearchPage` | Autenticado | E05 |
| `/applications` | Aplicaciones | `ApplicationsPage` | `use_google_drive` o `use_sharepoint` | E05 |
| `/applications/google-drive` | Google Drive | `ApplicationsPage` | Igual | E05 |
| `/studio` (`?artifact=<id>`) | Knowledge Studio | `StudioPage` | Autenticado (servicio opcional) | E06 |
| `/settings/ai` | Configuración de IA | `SettingsAIPage` | `manage_ai_settings` o superusuario | E06 |
| `/admin` | Administración | `AdminPage` | Admin de tenant | E07 |
| `/admin/audit` | Auditoría de seguridad | `AuditLogsPage` | Admin de tenant | E07 |
| `/profile` | Mi perfil | `ProfilePage` | Autenticado | E07 |

Una ruta desconocida redirige a `/`. Si no hay permiso, redirige a `/documents`. Los permisos de UI son orientativos: el servidor decide.

Superficies transversales: `AppShell`, `Sidebar` (navegación, recientes, tema, cuenta), `CommandPalette` (`Ctrl+K`), `ErrorBoundary` y `PageState`. Superficie pública fuera de la SPA: la landing `index.html` (GitHub Pages).
