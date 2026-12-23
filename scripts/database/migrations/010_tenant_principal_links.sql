\set ON_ERROR_STOP on
-- Migrates tenant_memberships FK from public.auth_user to public.workspace_principals (KIAM-F2-T02).
-- Safe to run repeatedly; preserves existing legacy integer IDs and enables UUID/OIDC principals.
\ir 009_workspace_principals.sql

BEGIN;
SET LOCAL lock_timeout = '5s';
\ir ../constraints/006_tenant_principal_links.sql
COMMIT;
