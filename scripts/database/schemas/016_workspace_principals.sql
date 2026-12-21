CREATE TABLE IF NOT EXISTS public.workspace_principals (
    principal_id TEXT PRIMARY KEY,
    external_issuer TEXT,
    external_sub TEXT,
    email TEXT NOT NULL DEFAULT '',
    display_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
    session_revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT workspace_principals_id_valid CHECK (
        length(btrim(principal_id)) BETWEEN 1 AND 128
        AND principal_id = btrim(principal_id)
    ),
    CONSTRAINT workspace_principals_status_valid CHECK (
        status IN ('ACTIVE', 'SUSPENDED', 'DELETED')
    ),
    CONSTRAINT workspace_principals_external_pair_valid CHECK (
        (external_issuer IS NULL AND external_sub IS NULL)
        OR (
            external_issuer IS NOT NULL
            AND external_sub IS NOT NULL
            AND length(btrim(external_issuer)) > 0
            AND length(btrim(external_sub)) > 0
        )
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS workspace_principals_external_identity_unique
    ON public.workspace_principals (external_issuer, external_sub)
    WHERE external_issuer IS NOT NULL AND external_sub IS NOT NULL;

CREATE INDEX IF NOT EXISTS workspace_principals_status_idx
    ON public.workspace_principals (status);

CREATE INDEX IF NOT EXISTS workspace_principals_email_lower_idx
    ON public.workspace_principals (lower(email))
    WHERE email <> '';
