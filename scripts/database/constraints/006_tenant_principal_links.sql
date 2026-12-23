-- Decouples tenant_memberships.user_id from public.auth_user to public.workspace_principals (KIAM-F2-T02).
-- Included in a schema-operator transaction AFTER 009_workspace_principals.sql backfill.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public, pg_temp;
LOCK TABLE public.workspace_principals, public.tenant_memberships IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
    bad bigint;
    actual text;
    valid boolean;
    idx_info record;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.workspace_principals'::regclass
          AND attname = 'principal_id'
          AND atttypid = 'text'::regtype
          AND attnotnull
          AND attgenerated = ''
          AND NOT attisdropped
    ) THEN
        RAISE EXCEPTION 'Unexpected workspace_principals identity column. Review schema drift.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.tenant_memberships'::regclass
          AND attname = 'user_id'
          AND atttypid = 'text'::regtype
          AND attnotnull
          AND attgenerated = ''
          AND NOT attisdropped
    ) THEN
        RAISE EXCEPTION 'Unexpected membership user_id column. Review schema drift.';
    END IF;

    SELECT count(*) INTO bad
    FROM public.tenant_memberships m
    LEFT JOIN public.workspace_principals wp ON wp.principal_id = m.user_id
    WHERE wp.principal_id IS NULL;

    IF bad > 0 THEN
        RAISE EXCEPTION 'Membership principal preflight requires review (rows: %).', bad;
    END IF;

    -- Remove legacy auth_user coupling if still present.
    ALTER TABLE public.tenant_memberships
        DROP CONSTRAINT IF EXISTS tenant_memberships_auth_user_fk,
        DROP CONSTRAINT IF EXISTS tenant_memberships_auth_user_check;

    DROP INDEX IF EXISTS public.tenant_memberships_auth_user_idx;

    ALTER TABLE public.tenant_memberships
        DROP COLUMN IF EXISTS auth_user_id;

    -- Enforce canonical FK to public.workspace_principals(principal_id).
    SELECT pg_get_constraintdef(c.oid), c.convalidated INTO actual, valid
    FROM pg_constraint c
    WHERE c.conrelid = 'public.tenant_memberships'::regclass
      AND c.conname = 'tenant_memberships_principal_fk';

    IF FOUND THEN
        IF actual IS DISTINCT FROM 'FOREIGN KEY (user_id) REFERENCES workspace_principals(principal_id) ON DELETE CASCADE'
           OR valid IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Unexpected membership principal foreign key. Review schema drift.';
        END IF;
    ELSE
        ALTER TABLE public.tenant_memberships
            ADD CONSTRAINT tenant_memberships_principal_fk
            FOREIGN KEY (user_id)
            REFERENCES public.workspace_principals(principal_id)
            ON DELETE CASCADE;
    END IF;

    IF (
        SELECT count(*)
        FROM pg_trigger t
        JOIN pg_constraint c ON c.oid = t.tgconstraint
        WHERE c.conrelid = 'public.tenant_memberships'::regclass
          AND c.conname = 'tenant_memberships_principal_fk'
          AND t.tgisinternal
          AND t.tgenabled = 'O'
    ) <> 4 THEN
        RAISE EXCEPTION 'Unexpected membership principal enforcement. Review schema drift.';
    END IF;

    SELECT i.*, pg_get_indexdef(i.indexrelid) AS definition INTO idx_info
    FROM pg_index i
    WHERE i.indexrelid = to_regclass('public.tenant_memberships_principal_idx');

    IF FOUND THEN
        IF idx_info.definition IS DISTINCT FROM
           'CREATE INDEX tenant_memberships_principal_idx ON public.tenant_memberships USING btree (user_id)'
           OR NOT idx_info.indisvalid
           OR NOT idx_info.indisready THEN
            RAISE EXCEPTION 'Unexpected membership principal index. Review schema drift.';
        END IF;
    ELSE
        CREATE INDEX tenant_memberships_principal_idx ON public.tenant_memberships (user_id);
    END IF;
END $$;
