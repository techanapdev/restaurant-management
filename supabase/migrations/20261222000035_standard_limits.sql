-- Two server-side rules that until now lived only in the UI or differed by path.
--
-- 1. Invitation links live at most 7 days, owner or staff alike. Short-lived, single-use
--    links are standard practice (OWASP ASVS V2.3 / V3: limit the life of activation
--    tokens). create_tenant used 14 days; the trigger caps every insert, so the
--    shop-creation functions need no rewrite.
-- 2. A payment must use a method the branch accepts (branches.settings.paymentMethods,
--    set on the bill-policy page). The checkout screen already hides the others; the
--    database now refuses them too, so no client can bypass it (OWASP: enforce on the
--    server). Unset = every method, as before.

-- 1. Invitation lifetime ------------------------------------------------------------
alter table public.tenant_invitations alter column expires_at set default now() + interval '7 days';

create or replace function app.cap_invitation_expiry() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.expires_at is null or new.expires_at > now() + interval '7 days' then
    new.expires_at := now() + interval '7 days';
  end if;
  return new;
end $$;

drop trigger if exists cap_invitation_expiry on public.tenant_invitations;
create trigger cap_invitation_expiry
  before insert or update of expires_at on public.tenant_invitations
  for each row execute function app.cap_invitation_expiry();

-- Open invitations already sent keep working until at most 7 days from now.
update public.tenant_invitations
   set expires_at = now() + interval '7 days'
 where accepted_at is null and expires_at > now() + interval '7 days';

revoke execute on function app.cap_invitation_expiry() from public, anon, authenticated;

-- 2. Accepted payment methods ---------------------------------------------------------
create or replace function app.check_payment_method() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_accepted jsonb;
begin
  select b.settings -> 'paymentMethods' into v_accepted
    from public.branches b where b.id = new.branch_id;
  if v_accepted is not null and jsonb_typeof(v_accepted) = 'array' and jsonb_array_length(v_accepted) > 0
     and not v_accepted ? new.method::text then
    raise exception 'สาขานี้ไม่รับชำระด้วยวิธีนี้ ตั้งค่าได้ที่หน้านโยบายบิล' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists check_payment_method on public.payments;
create trigger check_payment_method
  before insert on public.payments
  for each row execute function app.check_payment_method();

revoke execute on function app.check_payment_method() from public, anon, authenticated;

-- 3. Invitations are written only through invite_staff / create_tenant / revoke_staff_invitation
--    (which check rank, branch and duplicates). Direct client writes skipped those checks and
--    let a caller choose the token or setup_user_id.
drop policy if exists "invite staff" on public.tenant_invitations;
drop policy if exists "cancel invitations" on public.tenant_invitations;
revoke insert, update, delete on public.tenant_invitations from authenticated, anon;
