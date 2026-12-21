# GoogleDriveImport

Conecta Google Drive mediante OAuth PKCE y coordina importaciones recuperables hacia Ingesta.

## Recorrido

```mermaid
flowchart LR
    web["Web y selector de Google"] --> drive["Servicio Drive y OAuth PKCE"]
    drive --> google["OAuth y API de Google Drive"]
    drive --> db[("Diario de operación en PostgreSQL")]
    drive -->|"Carga y procesamiento"| ingest["Ingesta"]
```

## Arranque local

Ejecuta desde la raíz del proyecto (ver [instalación rápida](../../README.md#instalación-rápida-1-comando)):

```bash
docker compose up -d --build --wait google-drive-import-service
```

Puerto local **8017**.

La integración arranca deshabilitada. La guía de operación explica cómo habilitar OAuth y recuperar importaciones.

La [sincronización incremental](docs/REFERENCE.md#sincronización-incremental) usa el diario de importación para archivos nuevos. Si cambia una revisión o no puede confirmarse la versión anterior, revisa el resultado antes de volver a importar. La API no crea versiones en Biblioteca automáticamente.

## Guías

- [Contrato HTTP y autorización](docs/REFERENCE.md#endpoints).
- [Operación y configuración](docs/REFERENCE.md#operación-drive-002003).
- [Validación del servicio](docs/REFERENCE.md#validación-del-paquete) y [pruebas del escritor de carpetas](docs/REFERENCE.md#pruebas-del-escritor-de-carpetas).
- [Instrucciones del componente](AGENTS.md) y [skill documental-drive](../../.agents/skills/documental-drive/SKILL.md).
- [Mapa del backend](../README.md) y [verificación de entrega](../../docs/release/README.md).
