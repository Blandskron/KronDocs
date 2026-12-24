GRANT USAGE ON SCHEMA public TO profile_runtime;
REVOKE CREATE ON SCHEMA public FROM profile_runtime;
GRANT SELECT ON public.user_profiles TO profile_runtime;
GRANT INSERT (user_id,email,phone_number,profile_picture_url,additional_info,avatar_data,avatar_ready)
    ON public.user_profiles TO profile_runtime;
GRANT UPDATE (email,phone_number,profile_picture_url,additional_info,version,avatar_data,avatar_ready)
    ON public.user_profiles TO profile_runtime;

-- KronIAM replaced the Auth identity helpers; WorkspaceControl verifies every request.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='profile_identity_owner') THEN
        DROP OWNED BY profile_identity_owner;
    END IF;
END $$;
