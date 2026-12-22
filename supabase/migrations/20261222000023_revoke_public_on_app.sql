-- Functions in schema app are internal helpers. Postgres grants EXECUTE to PUBLIC on every new
-- function, so 31 of them (including SECURITY DEFINER ones such as session_for_update and
-- relabel_session) were callable by anon. The app schema is not exposed through the Data API,
-- so this was not reachable from a browser, but it is one config change away from it.
--
-- After this migration:
--   * nobody but the owner can execute app.* unless granted below. Postgres will still grant
--     PUBLIC on functions added later (a role-wide default would also hit the pg_temp helpers in
--     tests), so each new app function must `revoke execute ... from public`; pgTAP 19 fails if not;
--   * authenticated (and service_role) keep EXECUTE only on the read-only helpers that RLS
--     policies and invoker-rights functions or triggers call (can_at from the void and payment
--     triggers), which run as the querying role and would fail without it;
--   * the SECURITY DEFINER helpers that lock or change rows (lock_free_tables, relabel_session,
--     session_for_update, support_grant_in_use) are callable only from other definer functions.
-- Trigger functions need no grant: firing a trigger does not check EXECUTE.
-- A new helper used in a policy must also be granted to authenticated (pgTAP 19 checks that too).

revoke execute on all functions in schema app from public, anon;

grant execute on function
  app.active_scopes, app.can_at, app.channel_price, app.compute_totals, app.counter_label, app.day_start, app.is_client_write,
  app.is_platform_admin, app.is_platform_staff, app.mask_tail, app.my_branch_ids,
  app.my_brand_tenant_ids, app.my_partner_ids, app.my_rank_at, app.my_tenant_ids,
  app.request_channel, app.setup_access_period, app.visible_user_ids
to authenticated, service_role;
