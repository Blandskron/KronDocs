-- Read-only aggregate. Never auto-reassign, merge, or delete history from these counts.
BEGIN READ ONLY;
SELECT CASE
    WHEN e.owner_user_id = 'unknown' THEN 'unresolved_unknown'
    WHEN p.principal_id IS NULL THEN 'without_current_account'
    ELSE 'current_account'
END AS owner_category, count(*) AS event_count
FROM public.transfer_events AS e
LEFT JOIN public.workspace_principals AS p ON p.principal_id = e.owner_user_id
GROUP BY owner_category
ORDER BY owner_category;
COMMIT;
