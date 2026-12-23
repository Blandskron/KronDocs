\set ON_ERROR_STOP on
-- Additive, idempotent migration for KIAM-F2-T01 (ADR-008).
-- Safe to run on fresh databases (without public.auth_user) and existing installations.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

\ir ../schemas/016_workspace_principals.sql

DROP TRIGGER IF EXISTS workspace_principals_set_updated_at ON public.workspace_principals;
CREATE TRIGGER workspace_principals_set_updated_at
BEFORE UPDATE ON public.workspace_principals
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

DO $$
BEGIN
    IF to_regclass('public.auth_user') IS NOT NULL THEN
        INSERT INTO public.workspace_principals (
            principal_id,
            external_issuer,
            external_sub,
            email,
            display_name,
            status,
            is_platform_admin,
            created_at,
            updated_at
        )
        SELECT
            u.id::text,
            'legacy:krondocs-auth',
            u.id::text,
            COALESCE(u.email, ''),
            COALESCE(NULLIF(btrim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username),
            CASE WHEN u.is_active THEN 'ACTIVE' ELSE 'SUSPENDED' END,
            u.is_superuser,
            COALESCE(u.date_joined, NOW()),
            NOW()
        FROM public.auth_user AS u
        ON CONFLICT (principal_id) DO UPDATE
        SET
            email = EXCLUDED.email,
            display_name = EXCLUDED.display_name,
            status = CASE
                WHEN public.workspace_principals.status = 'DELETED' THEN 'DELETED'
                ELSE EXCLUDED.status
            END,
            is_platform_admin = EXCLUDED.is_platform_admin,
            external_issuer = CASE
                WHEN public.workspace_principals.external_issuer IS NULL
                     OR public.workspace_principals.external_issuer = 'legacy:krondocs-auth'
                THEN EXCLUDED.external_issuer
                ELSE public.workspace_principals.external_issuer
            END,
            external_sub = CASE
                WHEN public.workspace_principals.external_issuer IS NULL
                     OR public.workspace_principals.external_issuer = 'legacy:krondocs-auth'
                THEN EXCLUDED.external_sub
                ELSE public.workspace_principals.external_sub
            END,
            updated_at = NOW();
    END IF;
END
$$;

COMMIT;
