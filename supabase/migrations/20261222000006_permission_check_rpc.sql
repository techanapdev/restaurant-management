-- Let services ask "may the caller do <perm> at this branch?" for reads that
-- RLS alone can't express (e.g. branch rows are visible tenant-wide, but POS
-- config is only for people who work at that branch).
create or replace function public.has_branch_permission(p_branch uuid, p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.branches b
     where b.id = p_branch and app.can_at(b.tenant_id, b.id, p_perm)
  )
$$;
revoke execute on function public.has_branch_permission from public, anon;
grant execute on function public.has_branch_permission to authenticated;
