-- "มุมมองลูกค้า": owners and managers see what customers see. Everything here is
-- STABLE, so PostgREST runs it in a read-only transaction: looking can't order,
-- take points or book. A table's secret QR token stays in the database.

-- Everything on the member's page besides line_member_home. Without a customer: only what
-- the shop shows everyone, and nothing of anyone's own.
create or replace function app.member_area(p_tenant uuid, p_customer uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return jsonb_build_object(
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.created_at, 'points', l.delta, 'kind', l.kind,
                                 -- A staff member's note on an adjustment is for the shop, not shown here.
                                 'note', case when l.kind <> 'adjust' then l.note end) order by l.created_at desc)
        from (select * from public.points_ledger where customer_id = p_customer order by created_at desc limit 30) l), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'promotion', p.name, 'kind', p.kind, 'value', p.value,
                                 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'points', r.points, 'left', r.stock) order by r.points, p.name)
        from public.rewards r join public.promotions p on p.id = r.promotion_id
       where r.tenant_id = p_tenant and r.active and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'promotions', coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'promotion', p.name, 'description', p.description, 'kind', p.kind,
                                 'value', p.value, 'maxDiscount', p.max_discount, 'minSubtotal', p.min_subtotal, 'endsAt', p.ends_at,
                                 'saved', exists (select 1 from public.member_saved_codes s where s.customer_id = p_customer and s.code_id = x.id))
                                 order by p.ends_at nulls last, p.created_at desc)
        from public.promotions p
        join lateral (select k.id, k.code from public.promotion_codes k
                       where k.promotion_id = p.id and k.customer_id is null and app.promo_used_up(p, k) is null
                       order by k.created_at limit 1) x on true
       where p.tenant_id = p_tenant and p.show_to_members and p.active and (p.starts_at is null or p.starts_at <= now())
         and (p.ends_at is null or p.ends_at > now())), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'title', x.title, 'body', x.body, 'at', x.created_at,
                                 'endsAt', x.ends_at, 'imagePath', m.image_path, 'price', m.price) order by x.created_at desc)
        from (select * from public.member_posts where tenant_id = p_tenant and active and (ends_at is null or ends_at > now())
               order by created_at desc limit 30) x
        left join public.menu_items m on m.id = x.menu_item_id), '[]'::jsonb),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'branch', b.name, 'startsAt', r.starts_at, 'party', r.party) order by r.starts_at)
        from public.reservations r join public.branches b on b.id = r.branch_id
       where r.customer_id = p_customer and r.status = 'booked' and r.starts_at > now()), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
        from public.branches b join public.reservation_settings s on s.branch_id = b.id and s.enabled
       where b.tenant_id = p_tenant and b.active), '[]'::jsonb));
end $$;
revoke execute on function app.member_area from public, anon, authenticated;

create or replace function public.line_member_area(p_tenant uuid, p_line_user_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.customers := app.line_customer(p_tenant, p_line_user_id);
begin
  return app.member_area(c.tenant_id, c.id);
end $$;

-- What the phone shows after scanning this table's QR.
create or replace function public.customer_view_table(p_branch uuid, p_table uuid, p_part text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables;
begin
  select * into t from public.dining_tables where id = p_table and branch_id = p_branch and active;
  if not found or not app.can_at(t.tenant_id, t.branch_id, 'branch.settings') then
    raise exception 'ไม่พบโต๊ะนี้' using errcode = 'PT404';
  end if;
  return case p_part
    when 'menu' then public.qr_menu(t.qr_token)
    when 'orders' then public.qr_session_orders(t.qr_token)
    when 'promo' then public.qr_promo(t.qr_token)
  end;
end $$;

-- The shop's member page as a new member sees it. `shop` is null until LINE is connected.
create or replace function public.customer_view_member(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch and active;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'branch.settings') then
    raise exception 'ไม่พบสาขานี้' using errcode = 'PT404';
  end if;
  return jsonb_build_object('shop', public.liff_shop(v_tenant), 'area', app.member_area(v_tenant, null));
end $$;

revoke execute on function public.customer_view_table, public.customer_view_member from public, anon;
grant execute on function public.customer_view_table, public.customer_view_member to authenticated;
