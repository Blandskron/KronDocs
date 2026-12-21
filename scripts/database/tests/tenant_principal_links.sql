\set ON_ERROR_STOP on
-- Verification suite for KIAM-F2-T02: tenant_memberships -> workspace_principals FK decoupling.

BEGIN;

-- 1. Verify legacy column & constraints are gone and new FK/index exist.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.tenant_memberships'::regclass
          AND attname = 'auth_user_id'
          AND NOT attisdropped
    ) THEN
        RAISE EXCEPTION 'Legacy column auth_user_id must be removed after 010_tenant_principal_links.sql';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.tenant_memberships'::regclass
          AND conname = 'tenant_memberships_principal_fk'
          AND convalidated
    ) THEN
        RAISE EXCEPTION 'Missing validated constraint tenant_memberships_principal_fk';
    END IF;
END $$;

-- 2. Seed tenant, legacy principal, and KronIAM UUID principal.
INSERT INTO public.tenants (tenant_id, name)
VALUES ('t-kiam-f2-t02', 'Synthetic Tenant F2-T02');

INSERT INTO public.workspace_principals (principal_id, external_issuer, external_sub, email, display_name)
VALUES
    ('9001', NULL, NULL, 'legacy@example.test', 'Legacy User'),
    ('550e8400-e29b-41d4-a716-446655440000', 'http://localhost:8085', 'sub-oidc-1', 'oidc@example.test', 'OIDC User');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
VALUES
    ('t-kiam-f2-t02', '9001', 'TENANT_ADMIN'),
    ('t-kiam-f2-t02', '550e8400-e29b-41d4-a716-446655440000', 'USER');

-- 3. Unknown principal must fail FK constraint.
DO $$
BEGIN
    INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
    VALUES ('t-kiam-f2-t02', 'non-existent-principal', 'USER');
    RAISE EXCEPTION 'Expected FK violation for unknown principal_id';
EXCEPTION
    WHEN foreign_key_violation THEN
        NULL;
END $$;

-- 4. Deleting a principal cascades to tenant_memberships while preserving documents.
INSERT INTO public.documents (document_id, tenant_id, owner_user_id, filename, storage_path, mime_type)
VALUES ('doc-kiam-f2-t02', 't-kiam-f2-t02', '550e8400-e29b-41d4-a716-446655440000', 'sample.txt', '/tmp/sample.txt', 'text/plain');

DELETE FROM public.workspace_principals
WHERE principal_id = '550e8400-e29b-41d4-a716-446655440000';

DO $$
DECLARE
    membership_count int;
    doc_count int;
BEGIN
    SELECT count(*) INTO membership_count
    FROM public.tenant_memberships
    WHERE tenant_id = 't-kiam-f2-t02'
      AND user_id = '550e8400-e29b-41d4-a716-446655440000';
    IF membership_count <> 0 THEN
        RAISE EXCEPTION 'Expected cascade delete on tenant_memberships, found %', membership_count;
    END IF;

    SELECT count(*) INTO doc_count
    FROM public.documents
    WHERE document_id = 'doc-kiam-f2-t02';
    IF doc_count <> 1 THEN
        RAISE EXCEPTION 'Expected document to be preserved after principal delete, found %', doc_count;
    END IF;
END $$;

ROLLBACK;
