# Guía de Marca y Design System — KronDocs: Document Intelligence

> **Marca:** KronDocs  
> **Descriptor:** Document Intelligence  
> **Eslogan:** *Turn Documents into Intelligence.*  
> **Firma:** *Open Source · by BLANDSKRON*  
> **Repositorio oficial:** `https://github.com/Blandskron/KronDocs`

---

## 1. Propósito e Identidad Visual (Kron Design System)

**KronDocs** adopta **Kron Design System (`@blandskron/design-system`)** con superficies neutras monocromas, botones primarios de alto contraste monocromo y acentos azules de marca verificados bajo **WCAG 2.2 AA** (`@axe-core/playwright`).

- **Superficies y tema:**
  - **Modo Oscuro:** lienzo `#0d0d0d`, superficies elevadas `#141414` / `#1b1b1b`, texto `#f5f5f5`, bordes `#2a2a2a`, acción primaria `#f5f5f5` sobre `#0d0d0d`, acento KronDocs `#60a5fa`.
  - **Modo Claro:** lienzo `#ffffff` / `#f6f6f5`, texto `#111111`, bordes `#e4e4e2`, acción primaria `#111111` sobre `#ffffff`, acento KronDocs `#2563eb`.
- **Tipografía local-first (SIL OFL 1.1, sin CDN):**
  - **Inter** para interfaz y encabezados.
  - **Sora** para el wordmark `KronDocs` y la firma de marca.
  - **Source Serif 4** para el modo de lectura editorial en chat documental.
  - **JetBrains Mono** para código, etiquetas técnicas y citas `[Fuente N]`.

## 2. Recursos Oficiales de Marca

Todos los activos SVG/WebP residen en `frontend/public/brand/` y son compartidos por la aplicación React y la landing [index.html](../index.html):

- **Isotipo:** `frontend/public/brand/krondocs-isotipo.svg` (y variantes monocromas `krondocs-isotipo-mono-dark.svg` / `krondocs-isotipo-mono-light.svg`).
- **Logotipos completos:** `krondocs-logo-dark.svg` / `krondocs-logo-light.svg`.
- **Firma oficial `by Blandskron`:** `blandskron-logo-white.webp` (modo oscuro) y `blandskron-logo-black.webp` (modo claro), renderizados por `frontend/src/shared/components/Brand/Brand.tsx`.

## 3. Guía Técnica de Componentes y Adaptadores KDS

- **Orden de capas CSS:** [frontend/src/shared/styles/index.css](../frontend/src/shared/styles/index.css) + puente de tokens [kds-bridge.css](../frontend/src/shared/styles/kds-bridge.css).
- **Adaptadores React (`KdsButton`, `KdsField`, `KdsSelect`, `KdsCard`, `KdsDialog`, `DataTable`):** ver [frontend/src/shared/ui/kds/README.md](../frontend/src/shared/ui/kds/README.md).
- **Desarrollo frontend y validación visual (Playwright + axe):** ver [frontend/docs/DEVELOPMENT.md](../frontend/docs/DEVELOPMENT.md).
