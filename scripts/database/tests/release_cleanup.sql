-- Read-only postflight for the dedicated bd-final-check project, never a personal DB.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '5s';
DO $$
BEGIN
    -- The installation keeps the administrator who signed in first and their tenant.
    IF (SELECT count(*) FROM workspace_principals) <> 1
       OR NOT EXISTS (SELECT FROM workspace_principals WHERE is_platform_admin AND status='ACTIVE'
                      AND email='synthetic-release-admin@example.com')
       OR (SELECT count(*) FROM tenants) <> 1
       OR (SELECT count(*) FROM tenant_memberships WHERE status='ACTIVE' AND role='TENANT_ADMIN') <> 1
       OR (SELECT count(*) FROM tenant_memberships) <> 1
       OR EXISTS (SELECT FROM documents)
       OR EXISTS (SELECT FROM document_exports)
       OR EXISTS (SELECT FROM pg_database WHERE datname LIKE 'plat_%_release') THEN
        RAISE EXCEPTION 'Synthetic release fixtures remain; inspect the dedicated project before cleanup.';
    END IF;
END $$;
SELECT json_build_object('administrators', 1, 'tenants', 1, 'fixture_people', 0,
                         'documents', 0, 'exports', 0, 'auxiliary_databases', 0) AS cleanup;
ROLLBACK;
