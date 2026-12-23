-- Aggregate-only preflight; never print contacts, metadata or identifiers.
DO $$
DECLARE orphaned bigint; nonobjects bigint;
BEGIN
    SELECT count(*) INTO nonobjects FROM user_profiles WHERE jsonb_typeof(additional_info) <> 'object';
    RAISE NOTICE 'Profile preflight: nonobject metadata=% (preserved; explicit repair required)', nonobjects;
    IF to_regclass('public.workspace_principals') IS NOT NULL THEN
        SELECT count(*) INTO orphaned FROM user_profiles p
        WHERE NOT EXISTS (SELECT 1 FROM public.workspace_principals w WHERE w.principal_id = p.user_id);
        RAISE NOTICE 'Profile preflight: unmatched identities=% (preserved)', orphaned;
    END IF;
END $$;
