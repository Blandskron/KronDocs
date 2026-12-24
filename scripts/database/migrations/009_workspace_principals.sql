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

-- Accounts of the removed Auth service stay as history so their documents keep an owner.
-- Nobody can sign in with them: people come from KronIAM with another issuer. Existing rows never change.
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
        ON CONFLICT DO NOTHING;
    END IF;
END
$$;

COMMIT;
