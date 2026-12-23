\set ON_ERROR_STOP on
-- Adds external_org_id mapping on public.tenants for KronIAM >= 0.4.0.dev1 multi-org sync (KIAM-F4-T02).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.tenants
    ADD COLUMN IF NOT EXISTS external_org_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS tenants_external_org_id_unique
    ON public.tenants (external_org_id)
    WHERE external_org_id IS NOT NULL AND length(btrim(external_org_id)) > 0;

COMMIT;
