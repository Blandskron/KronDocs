\set ON_ERROR_STOP on
-- Synthetic verification for KIAM-F2-T01 (public.workspace_principals).
-- Runs inside a rolled-back transaction so no synthetic rows remain.

BEGIN;

-- 1. Verify legacy integer string IDs and native UUIDv4 subjects are both accepted.
INSERT INTO public.workspace_principals (
    principal_id, external_issuer, external_sub, email, display_name, status, is_platform_admin
) VALUES
    ('990001', 'legacy:krondocs-auth', '990001', 'legacy-test@example.invalid', 'Legacy User', 'ACTIVE', FALSE),
    ('550e8400-e29b-41d4-a716-446655440000', 'http://localhost:8085', '550e8400-e29b-41d4-a716-446655440000', 'uuid-test@example.invalid', 'UUID User', 'ACTIVE', TRUE);

DO $$
DECLARE
    legacy_count integer;
    uuid_count integer;
    failed boolean;
BEGIN
    SELECT count(*) INTO legacy_count FROM public.workspace_principals WHERE principal_id = '990001';
    SELECT count(*) INTO uuid_count FROM public.workspace_principals WHERE principal_id = '550e8400-e29b-41d4-a716-446655440000';
    IF legacy_count <> 1 OR uuid_count <> 1 THEN
        RAISE EXCEPTION 'Expected both legacy and UUID principals to be persisted.';
    END IF;

    -- 2. Reject blank/padded principal_id.
    failed := FALSE;
    BEGIN
        INSERT INTO public.workspace_principals (principal_id) VALUES ('  padded  ');
    EXCEPTION WHEN check_violation THEN
        failed := TRUE;
    END;
    IF NOT failed THEN
        RAISE EXCEPTION 'Expected padded principal_id to be rejected.';
    END IF;

    -- 3. Reject invalid status.
    failed := FALSE;
    BEGIN
        INSERT INTO public.workspace_principals (principal_id, status) VALUES ('990002', 'UNKNOWN');
    EXCEPTION WHEN check_violation THEN
        failed := TRUE;
    END;
    IF NOT failed THEN
        RAISE EXCEPTION 'Expected invalid status to be rejected.';
    END IF;

    -- 4. Reject duplicate (external_issuer, external_sub).
    failed := FALSE;
    BEGIN
        INSERT INTO public.workspace_principals (principal_id, external_issuer, external_sub)
        VALUES ('990003', 'http://localhost:8085', '550e8400-e29b-41d4-a716-446655440000');
    EXCEPTION WHEN unique_violation THEN
        failed := TRUE;
    END;
    IF NOT failed THEN
        RAISE EXCEPTION 'Expected duplicate (external_issuer, external_sub) to be rejected.';
    END IF;

    -- 5. Reject partial external identity (issuer without sub).
    failed := FALSE;
    BEGIN
        INSERT INTO public.workspace_principals (principal_id, external_issuer, external_sub)
        VALUES ('990004', 'http://localhost:8085', NULL);
    EXCEPTION WHEN check_violation THEN
        failed := TRUE;
    END;
    IF NOT failed THEN
        RAISE EXCEPTION 'Expected partial external identity pair to be rejected.';
    END IF;
END
$$;

ROLLBACK;
