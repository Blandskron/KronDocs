# Runbook de Cutover y Rollback: `Auth` → `KronIAM`

Volver al [Roadmap único](../ROADMAP.md) · [Gates externos](KRONIAM_GATES.md) · [ADR-008](../ADR_KRONIAM_IDENTITY_BOUNDARY.md)

Este runbook documenta el procedimiento reversible de conmutación exclusiva (`AUTH_PROVIDER=legacy` ↔ `AUTH_PROVIDER=kroniam`) sin pérdida de datos en `documents_db` ni `kroniam_db`.

## 1. Pre-vuelo obligatorio (solo lectura)

1. Verifica la preparación estructural de los 13 microservicios y migraciones:
   ```bash
   python scripts/ci/verify_kroniam_cutover_drill.py
   ```
2. Ejecuta el pre-vuelo auditable de usuarios (nunca exporta hashes de contraseña):
   ```bash
   python scripts/migration/export_auth_users_for_kroniam.py \
     --database-url "$DATABASE_URL" \
     --output .release-reports/kroniam-user-export.json
   ```
   Corrige cualquier error bloqueante (`MISSING_OR_INVALID_EMAIL`, `DUPLICATE_EMAIL`, `ORPHAN_TENANT_MEMBERSHIP`) antes de continuar.

## 2. Migraciones SQL idempotentes (`documents_db`)

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/database/migrations/009_workspace_principals.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/database/migrations/010_tenant_principal_links.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/database/migrations/011_tenant_external_org.sql
```

## 3. Arranque y bootstrap de `KronIAM` (`0.4.0.dev1`)

```bash
docker compose -f compose.yaml -f docker/compose/kroniam.yml --profile kroniam-preview up -d
docker compose -f compose.yaml -f docker/compose/kroniam.yml --profile kroniam-preview exec kroniam /etc/kroniam/bootstrap_kroniam.sh
```

Tras importar cuentas/organizaciones en KronIAM y obtener el mapa `principal_id → external_sub` y `tenant_id → external_org_id`:

```bash
# Dry-run:
python scripts/migration/export_auth_users_for_kroniam.py --database-url "$DATABASE_URL" --reconcile-mapping mapping.json
# Aplicar:
python scripts/migration/export_auth_users_for_kroniam.py --database-url "$DATABASE_URL" --reconcile-mapping mapping.json --apply
```

## 4. Conmutación a `kroniam` (Autoridad Única)

Configura en `.env` (nunca mezcles `legacy` y `kroniam` entre backend y frontend):

```dotenv
AUTH_PROVIDER=kroniam
VITE_AUTH_PROVIDER=kroniam
VITE_KRONIAM_ISSUER=http://localhost:8085
VITE_KRONIAM_CLIENT_ID=<client_id_web>
KRONIAM_CLIENT_ID=<client_id_api>
KRONIAM_CLIENT_SECRET_FILE=/data/krondocs-api.secret
```

Reinicia los servicios y valida login OIDC/PKCE S256, `/api/v1/health/db`, `/api/audit-logs/`, `/api/integrations/*`, `/api/workspace/directory/` y cierre de sesión RP-Initiated Logout.

## 5. Rollback en < 2 minutos (sin pérdida de datos)

1. Restaura en `.env`:
   ```dotenv
   AUTH_PROVIDER=legacy
   VITE_AUTH_PROVIDER=legacy
   ```
2. Reinicia los contenedores (`docker compose up -d`).
3. `documents_db` y `kroniam_db` permanecen intactas y completamente aisladas; los datos creados durante el piloto no se pierden.
