GRANT USAGE ON SCHEMA public TO workspace_control_runtime;
REVOKE CREATE ON SCHEMA public FROM workspace_control_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.tenants,
    public.tenant_areas,
    public.tenant_memberships,
    public.tenant_groups,
    public.tenant_group_permissions,
    public.tenant_user_groups,
    public.tenant_integrations,
    public.workspace_principals
TO workspace_control_runtime;

GRANT SELECT, INSERT ON TABLE public.audit_logs TO workspace_control_runtime;
