-- Safe inside provisioning's transaction; read-only assertions, no SET ROLE or COMMIT.
DO $$
DECLARE
    role_id oid;
    col record;
    allowed_read boolean;
    allowed_write boolean;
    allowed_delete boolean;
    crud_tables constant text[] := ARRAY[
        'tenants',
        'tenant_areas',
        'tenant_memberships',
        'tenant_groups',
        'tenant_group_permissions',
        'tenant_user_groups',
        'tenant_integrations',
        'workspace_principals'
    ];
BEGIN
    SELECT oid INTO STRICT role_id FROM pg_roles
    WHERE rolname = 'workspace_control_runtime'
      AND rolcanlogin
      AND NOT rolsuper
      AND NOT rolcreatedb
      AND NOT rolcreaterole
      AND NOT rolinherit
      AND NOT rolreplication
      AND NOT rolbypassrls;

    IF EXISTS (SELECT 1 FROM pg_auth_members WHERE member = role_id)
       OR has_schema_privilege(role_id, 'public', 'CREATE') THEN
        RAISE EXCEPTION 'workspace_control_runtime must not inherit memberships or CREATE on public';
    END IF;

    FOR col IN
        SELECT c.oid, c.relname, a.attnum, a.attname
        FROM pg_class c
        JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE c.relnamespace = 'public'::regnamespace
          AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
          AND a.attnum > 0
          AND NOT a.attisdropped
    LOOP
        allowed_read := col.relname = ANY(crud_tables) OR col.relname = 'audit_logs';
        allowed_write := col.relname = ANY(crud_tables);
        allowed_delete := col.relname = ANY(crud_tables);

        IF has_column_privilege(role_id, col.oid, col.attnum, 'SELECT') IS DISTINCT FROM allowed_read THEN
            RAISE EXCEPTION 'workspace_control_runtime SELECT mismatch on %.%', col.relname, col.attname;
        END IF;
        IF has_column_privilege(role_id, col.oid, col.attnum, 'INSERT') IS DISTINCT FROM (allowed_write OR col.relname = 'audit_logs') THEN
            RAISE EXCEPTION 'workspace_control_runtime INSERT mismatch on %.%', col.relname, col.attname;
        END IF;
        IF has_column_privilege(role_id, col.oid, col.attnum, 'UPDATE') IS DISTINCT FROM allowed_write THEN
            RAISE EXCEPTION 'workspace_control_runtime UPDATE mismatch on %.%', col.relname, col.attname;
        END IF;
        IF has_column_privilege(role_id, col.oid, col.attnum, 'REFERENCES')
           OR has_table_privilege(role_id, col.oid, 'TRUNCATE,TRIGGER')
           OR has_table_privilege(role_id, col.oid, 'DELETE') IS DISTINCT FROM allowed_delete THEN
            RAISE EXCEPTION 'workspace_control_runtime exceeds allowed table operations on %', col.relname;
        END IF;
    END LOOP;

    IF EXISTS (
        SELECT 1 FROM pg_class c, LATERAL aclexplode(c.relacl) acl
        WHERE c.relnamespace = 'public'::regnamespace AND acl.grantee = role_id AND acl.is_grantable
    ) THEN
        RAISE EXCEPTION 'workspace_control_runtime must not have grantable privileges';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_class
        WHERE CASE WHEN relnamespace = 'public'::regnamespace AND relkind = 'S'
              THEN has_sequence_privilege(role_id, oid, 'USAGE,SELECT,UPDATE')
              ELSE false END
    ) THEN
        RAISE EXCEPTION 'workspace_control_runtime must not access sequences in public';
    END IF;
END
$$;
