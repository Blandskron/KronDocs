\set ON_ERROR_STOP on
\getenv kroniam_password KRONIAM_DB_PASSWORD

-- Provision isolated PostgreSQL role and database for KronIAM (ADR-008, KIAM-F0-T02).
-- CREATE DATABASE cannot execute inside a transaction block.
-- Same lock as the other role provisioners, which change the ACL of the same schema in parallel.
-- Held by the session, so it is released when psql ends.
SELECT pg_advisory_lock(hashtextextended('blandskron.database.role_provisioning', 0));

SELECT 'CREATE ROLE kroniam_runtime'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kroniam_runtime') \gexec

ALTER ROLE kroniam_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
    PASSWORD :'kroniam_password';

SELECT 'CREATE DATABASE kroniam_db OWNER kroniam_runtime ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'kroniam_db') \gexec

ALTER DATABASE kroniam_db OWNER TO kroniam_runtime;
REVOKE ALL ON DATABASE kroniam_db FROM PUBLIC;
GRANT ALL ON DATABASE kroniam_db TO kroniam_runtime;

-- Explicitly isolate documents_db from kroniam_runtime.
REVOKE ALL ON DATABASE documents_db FROM kroniam_runtime;
REVOKE ALL ON SCHEMA public FROM kroniam_runtime;

DO $$
DECLARE
    role_id oid;
BEGIN
    SELECT oid INTO STRICT role_id FROM pg_roles
    WHERE rolname = 'kroniam_runtime'
      AND rolcanlogin
      AND NOT rolsuper
      AND NOT rolcreatedb
      AND NOT rolcreaterole
      AND NOT rolinherit
      AND NOT rolreplication
      AND NOT rolbypassrls;

    IF EXISTS (SELECT 1 FROM pg_auth_members WHERE member = role_id) THEN
        RAISE EXCEPTION 'kroniam_runtime must not inherit memberships of other roles.';
    END IF;
    IF has_schema_privilege(role_id, 'public', 'CREATE') THEN
        RAISE EXCEPTION 'kroniam_runtime must not have CREATE on documents_db.public.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace
          AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
          AND has_table_privilege(role_id, c.oid, 'SELECT,INSERT,UPDATE,DELETE')
    ) THEN
        RAISE EXCEPTION 'kroniam_runtime must not have table privileges in documents_db.';
    END IF;
END
$$;
