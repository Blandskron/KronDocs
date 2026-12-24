-- Read-only inventory: report counts, never infer ownership or reveal document details.
SELECT count(*) AS total_exports,
       count(*) FILTER (WHERE p.principal_id IS NULL) AS owners_without_current_account
FROM public.document_exports AS e
LEFT JOIN public.workspace_principals AS p ON p.principal_id=e.owner_user_id;
