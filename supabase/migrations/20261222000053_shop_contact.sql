-- How a shop reaches whoever looks after it: its partner, or our team.
-- One row per partner, and one with no partner for our own team.

create table public.contact_channels (
  id         uuid primary key default gen_random_uuid(),
  partner_id uuid unique references public.partners (id) on delete cascade,
  phone      text check (phone ~ '^\+?[0-9]{9,15}$'),
  line_url   text check (line_url ~ '^https://(line\.me|page\.line\.me|lin\.ee)/[^\s]{1,200}$'),
  email      text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create unique index contact_channels_our_team on public.contact_channels ((true)) where partner_id is null;
create index on public.contact_channels (updated_by);

alter table public.contact_channels enable row level security;
revoke all on public.contact_channels from anon, authenticated;
grant select on public.contact_channels to authenticated;
create policy "partner and staff read" on public.contact_channels for select to authenticated
  using (partner_id in (select app.my_partner_ids()) or (select app.is_platform_staff()));

-- Partner members set their partner's channels; platform admins set anyone's and our own.
create or replace function public.save_contact_channels(p_partner uuid, p_phone text, p_line_url text, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (app.is_platform_admin() or coalesce(p_partner in (select app.my_partner_ids()), false)) then
    raise exception 'แก้ช่องทางติดต่อนี้ไม่ได้' using errcode = '42501';
  end if;
  update public.contact_channels
     set phone = nullif(p_phone, ''), line_url = nullif(p_line_url, ''), email = nullif(p_email, ''),
         updated_at = now(), updated_by = auth.uid()
   where partner_id is not distinct from p_partner;
  if not found then
    insert into public.contact_channels (partner_id, phone, line_url, email, updated_by)
    values (p_partner, nullif(p_phone, ''), nullif(p_line_url, ''), nullif(p_email, ''), auth.uid());
  end if;
end $$;
revoke execute on function public.save_contact_channels(uuid, text, text, text) from public, anon;
grant execute on function public.save_contact_channels(uuid, text, text, text) to authenticated;
