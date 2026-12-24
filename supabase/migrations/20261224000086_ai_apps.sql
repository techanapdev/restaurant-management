-- AI apps an owner connected by signing in (OAuth 2.1 authorization code with PKCE), for /api/mcp only.
-- Codes and tokens are kept as hashes. What an app may do ends when the owner disconnects it, stops
-- being an owner, or the shop is suspended; nothing here outlives those.

create table public.ai_apps (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  branch_id    uuid, -- null: every branch
  user_id      uuid not null references auth.users (id) on delete cascade, -- the owner who allowed it
  client_id    text not null check (char_length(client_id) between 10 and 500), -- the app's metadata address
  client_name  text not null check (char_length(client_name) between 1 and 80),
  scopes       text[] not null check (cardinality(scopes) > 0 and scopes <@ array['shop.read']),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz,
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.ai_apps (tenant_id);
create index on public.ai_apps (branch_id, tenant_id) where branch_id is not null;
create index on public.ai_apps (user_id);

create table public.ai_codes (
  code_hash    text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  app_id       uuid not null references public.ai_apps (id) on delete cascade,
  redirect_uri text not null check (char_length(redirect_uri) <= 1000),
  challenge    text not null check (challenge ~ '^[A-Za-z0-9_-]{43}$'),
  expires_at   timestamptz not null default now() + interval '5 minutes',
  used_at      timestamptz
);
create index on public.ai_codes (app_id);
create index on public.ai_codes (expires_at);

create table public.ai_tokens (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  app_id      uuid not null references public.ai_apps (id) on delete cascade,
  kind        text not null check (kind in ('access', 'refresh')),
  expires_at  timestamptz not null,
  replaced_at timestamptz -- a refresh token that was used
);
create index on public.ai_tokens (app_id);
create index on public.ai_tokens (expires_at);

alter table public.ai_apps enable row level security;
alter table public.ai_codes enable row level security;
alter table public.ai_tokens enable row level security;
revoke all on public.ai_apps, public.ai_codes, public.ai_tokens from anon, authenticated;

-- The owner says yes on the consent page.
create function public.allow_ai_app(p_tenant uuid, p_branch uuid, p_client_id text, p_client_name text, p_scopes text[], p_redirect_uri text, p_challenge text, p_code_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.assert_owner(p_tenant);
  perform app.assert_own_branch(p_tenant, p_branch);
  perform 1 from public.tenants where id = p_tenant for update;
  -- Ones never finished, or not used for as long as a sign-in lasts, make room.
  update public.ai_apps a set revoked_at = now()
   where a.tenant_id = p_tenant and a.revoked_at is null and a.created_at < now() - interval '10 minutes'
     and not exists (select 1 from public.ai_tokens t where t.app_id = a.id and t.expires_at > now() and t.replaced_at is null);
  if (select count(*) from public.ai_apps where tenant_id = p_tenant and revoked_at is null) >= 20 then
    raise exception 'เชื่อมแอป AI ครบ 20 รายการแล้ว ยกเลิกรายการที่ไม่ใช้ก่อน' using errcode = 'P0001';
  end if;
  insert into public.ai_apps (tenant_id, branch_id, user_id, client_id, client_name, scopes)
  values (p_tenant, p_branch, auth.uid(), p_client_id, p_client_name, (select array_agg(distinct s) from unnest(p_scopes) s)) returning id into v_id;
  insert into public.ai_codes (code_hash, app_id, redirect_uri, challenge) values (p_code_hash, v_id, p_redirect_uri, p_challenge);
  return v_id;
end $$;

create function public.disconnect_ai_app(p_app uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := (select tenant_id from public.ai_apps where id = p_app);
begin
  perform app.assert_owner(v_tenant);
  update public.ai_apps set revoked_at = coalesce(revoked_at, now()) where id = p_app;
  delete from public.ai_tokens where app_id = p_app;
end $$;

create function app.ai_app_live(a public.ai_apps) returns boolean
language sql stable security definer set search_path = '' as $$
  select a.revoked_at is null and a.user_id in (select app.owner_ids(a.tenant_id))
     and exists (select 1 from public.tenants t where t.id = a.tenant_id and t.status in ('trial', 'active'))
$$;

create function app.issue_ai_tokens(p_app uuid, p_access_hash text, p_refresh_hash text) returns void
language sql security definer set search_path = '' as $$
  delete from public.ai_tokens where expires_at < now() - interval '1 day';
  delete from public.ai_codes where expires_at < now() - interval '1 day';
  insert into public.ai_tokens (token_hash, app_id, kind, expires_at)
  values (p_access_hash, p_app, 'access', now() + interval '1 hour'), (p_refresh_hash, p_app, 'refresh', now() + interval '60 days');
$$;

-- Both answer the scopes granted, or null when the grant is no good. They don't raise: a stolen code
-- or token used twice ends the connection, and an error would undo that.
create function public.exchange_ai_code(p_code_hash text, p_client_id text, p_redirect_uri text, p_challenge text, p_access_hash text, p_refresh_hash text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  c public.ai_codes;
  a public.ai_apps;
begin
  select * into c from public.ai_codes where code_hash = p_code_hash for update;
  if not found then return null; end if;
  select * into a from public.ai_apps where id = c.app_id for update;
  if a.client_id is distinct from p_client_id then return null; end if;
  if c.used_at is not null then
    update public.ai_apps set revoked_at = coalesce(revoked_at, now()) where id = a.id;
    delete from public.ai_tokens where app_id = a.id;
    return null;
  end if;
  if c.expires_at <= now() or c.redirect_uri is distinct from p_redirect_uri or c.challenge is distinct from p_challenge or not app.ai_app_live(a) then return null; end if;
  update public.ai_codes set used_at = now() where code_hash = p_code_hash;
  perform app.issue_ai_tokens(a.id, p_access_hash, p_refresh_hash);
  return a.scopes;
end $$;

create function public.refresh_ai_token(p_token_hash text, p_client_id text, p_access_hash text, p_refresh_hash text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  t public.ai_tokens;
  a public.ai_apps;
begin
  select * into t from public.ai_tokens where token_hash = p_token_hash and kind = 'refresh' for update;
  if not found or t.expires_at <= now() then return null; end if;
  select * into a from public.ai_apps where id = t.app_id for update;
  if a.client_id is distinct from p_client_id or not app.ai_app_live(a) then return null; end if;
  -- The app may repeat a request whose answer got lost; later than that, someone else has the token.
  if t.replaced_at < now() - interval '1 minute' then
    update public.ai_apps set revoked_at = now() where id = a.id;
    delete from public.ai_tokens where app_id = a.id;
    return null;
  end if;
  update public.ai_tokens set replaced_at = coalesce(replaced_at, now()) where token_hash = p_token_hash;
  perform app.issue_ai_tokens(a.id, p_access_hash, p_refresh_hash);
  return a.scopes;
end $$;

-- The functions that take a key's hash also take a connected app's: it reads as a key of its shop and branch.
-- (Only /api/mcp passes them on; /api/v1/open takes keys alone.)
create or replace function app.api_key(p_hash text) returns public.api_keys
language plpgsql security definer set search_path = '' as $$
declare
  k public.api_keys;
  a public.ai_apps;
begin
  select x.* into k from public.api_keys x join public.tenants t on t.id = x.tenant_id and t.status in ('trial', 'active')
   where x.token_hash = p_hash and x.revoked_at is null;
  if found then
    -- Once a minute is enough to show that it is in use.
    update public.api_keys set last_used_at = now() where id = k.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
    return k;
  end if;
  select x.* into a from public.ai_tokens t join public.ai_apps x on x.id = t.app_id where t.token_hash = p_hash and t.kind = 'access' and t.expires_at > now();
  if not found or not app.ai_app_live(a) then
    raise exception 'API key ใช้ไม่ได้ (ผิด หรือถูกเพิกถอนแล้ว)' using errcode = 'PT401';
  end if;
  update public.ai_apps set last_used_at = now() where id = a.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  k.id := a.id;
  k.tenant_id := a.tenant_id;
  k.branch_id := a.branch_id;
  k.name := a.client_name;
  return k;
end $$;

create function public.connected_ai_apps(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_owner(p_tenant);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.client_name, 'clientId', a.client_id, 'branchId', a.branch_id, 'scopes', a.scopes,
                                        'createdAt', a.created_at, 'lastUsedAt', a.last_used_at) order by a.created_at desc)
      from public.ai_apps a
     where a.tenant_id = p_tenant and a.revoked_at is null
       and exists (select 1 from public.ai_tokens t where t.app_id = a.id and t.expires_at > now() and t.replaced_at is null)), '[]');
end $$;

revoke execute on function public.allow_ai_app(uuid, uuid, text, text, text[], text, text, text), public.disconnect_ai_app(uuid), app.ai_app_live(public.ai_apps),
  app.issue_ai_tokens(uuid, text, text), public.exchange_ai_code(text, text, text, text, text, text), public.refresh_ai_token(text, text, text, text),
  public.connected_ai_apps(uuid) from public, anon, authenticated;
grant execute on function public.allow_ai_app(uuid, uuid, text, text, text[], text, text, text), public.disconnect_ai_app(uuid), public.connected_ai_apps(uuid) to authenticated;
grant execute on function public.exchange_ai_code(text, text, text, text, text, text), public.refresh_ai_token(text, text, text, text) to service_role;
