\getenv runtime_password WORKSPACE_CONTROL_DB_PASSWORD

BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('blandskron.database.role_provisioning', 0));
SELECT 'CREATE ROLE workspace_control_runtime'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'workspace_control_runtime') \gexec

ALTER ROLE workspace_control_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
    PASSWORD :'runtime_password';

\ir permissions.sql
\ir verify_role.sql
COMMIT;
