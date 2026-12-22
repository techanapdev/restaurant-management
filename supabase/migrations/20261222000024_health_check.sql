-- GET /api/v1/health calls this through the Data API, which proves the API gateway, PostgREST
-- and a database connection all work. It reads nothing and is safe for anyone to call.
create function public.health_check() returns boolean
language sql stable set search_path = '' as 'select true';

revoke execute on function public.health_check() from public;
grant execute on function public.health_check() to anon, authenticated, service_role;
