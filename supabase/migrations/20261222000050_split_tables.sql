-- Undoing "add a table" and "merge": take a table away from a party, move a party to another
-- table, and split a party in two. Also removing a table from the branch for good.

-- The customers no longer use this table. The last one stays: closing the party frees that.
create or replace function public.remove_table_from_session(p_session uuid, p_table_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'order.write');
begin
  if (select count(*) from public.table_session_tables where session_id = s.id) <= 1 then
    raise exception 'เหลือโต๊ะเดียว เอาออกไม่ได้ ใช้ “ย้ายโต๊ะ” หรือปิดโต๊ะแทน' using errcode = 'P0001';
  end if;
  delete from public.table_session_tables where session_id = s.id and table_id = p_table_id;
  if not found then
    raise exception 'โต๊ะนี้ไม่ได้อยู่กับลูกค้ากลุ่มนี้' using errcode = 'P0001';
  end if;
  perform app.relabel_session(s.id);
end $$;

-- Swap one of the party's tables for a free one. Orders and bills stay with the party.
create or replace function public.move_session_table(p_session uuid, p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.table_sessions := app.session_for_update(p_session, 'order.write');
begin
  perform app.lock_free_tables(s.branch_id, array[p_to]);
  delete from public.table_session_tables where session_id = s.id and table_id = p_from;
  if not found then
    raise exception 'โต๊ะนี้ไม่ได้อยู่กับลูกค้ากลุ่มนี้' using errcode = 'P0001';
  end if;
  insert into public.table_session_tables (tenant_id, session_id, table_id) values (s.tenant_id, s.id, p_to);
  perform app.relabel_session(s.id);
end $$;

-- Part of the party leaves with some of its tables, its guests and the orders it made.
-- Whole orders move, so a bill never refers to an item of another party; to share the items of
-- one order, split the bill at checkout instead. Returns the new party.
create or replace function public.split_table_session(
  p_session uuid, p_table_ids uuid[], p_guests_adult int, p_guests_child int, p_order_ids uuid[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s        public.table_sessions := app.session_for_update(p_session, 'order.write');
  v_tables uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(p_table_ids) x);
  v_orders uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(p_order_ids) x);
  v_own    int := (select count(*) from public.table_session_tables where session_id = s.id);
  v_id     uuid;
begin
  if exists (select 1 from public.bills where session_id = s.id and status <> 'voided') then
    raise exception 'โต๊ะนี้เริ่มเช็กบิลแล้ว แยกโต๊ะไม่ได้ ยกเลิกบิลก่อน หรือใช้แยกบิลแทน' using errcode = 'P0001';
  end if;
  if cardinality(v_tables) = 0 then
    raise exception 'เลือกโต๊ะที่จะแยกออก' using errcode = 'P0001';
  end if;
  if (select count(*) from public.table_session_tables where session_id = s.id and table_id = any(v_tables)) <> cardinality(v_tables) then
    raise exception 'โต๊ะนี้ไม่ได้อยู่กับลูกค้ากลุ่มนี้' using errcode = 'P0001';
  end if;
  if cardinality(v_tables) >= v_own then
    raise exception 'ต้องเหลืออย่างน้อยหนึ่งโต๊ะไว้กับกลุ่มเดิม' using errcode = 'P0001';
  end if;
  if p_guests_adult is null or p_guests_child is null or p_guests_adult < 0 or p_guests_child < 0
     or p_guests_adult + p_guests_child = 0
     or p_guests_adult > s.guests_adult or p_guests_child > s.guests_child
     or p_guests_adult + p_guests_child >= s.guests_adult + s.guests_child then
    raise exception 'จำนวนลูกค้าที่แยกออกไม่ถูกต้อง ต้องมีอย่างน้อย 1 คนทั้งสองกลุ่ม' using errcode = 'P0001';
  end if;
  if (select count(*) from public.orders where session_id = s.id and id = any(v_orders)) <> cardinality(v_orders) then
    raise exception 'มีออร์เดอร์ที่ไม่ได้อยู่กับลูกค้ากลุ่มนี้' using errcode = 'P0001';
  end if;

  -- Same buffet and the same clock: they sat down together.
  insert into public.table_sessions
    (tenant_id, branch_id, label, guests_adult, guests_child, buffet_package_id, opened_at, due_at, opened_by)
  values (s.tenant_id, s.branch_id, '', p_guests_adult, p_guests_child, s.buffet_package_id, s.opened_at, s.due_at, auth.uid())
  returning id into v_id;
  delete from public.table_session_tables where session_id = s.id and table_id = any(v_tables);
  insert into public.table_session_tables (tenant_id, session_id, table_id) select s.tenant_id, v_id, x from unnest(v_tables) x;
  update public.orders set session_id = v_id where id = any(v_orders);
  update public.table_sessions
     set guests_adult = s.guests_adult - p_guests_adult, guests_child = s.guests_child - p_guests_child
   where id = s.id;
  perform app.relabel_session(s.id);
  perform app.relabel_session(v_id);
  return v_id;
end $$;

-- A table the shop no longer has. Kept (inactive) for past sales; its name can be used again.
create or replace function public.retire_dining_table(p_table uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables;
begin
  select * into t from public.dining_tables where id = p_table and active for update;
  if not found or not app.can_at(t.tenant_id, t.branch_id, 'table.read') then
    raise exception 'ไม่พบโต๊ะ' using errcode = 'PT404';
  end if;
  if not app.can_at(t.tenant_id, t.branch_id, 'table.manage') then
    raise exception 'ไม่มีสิทธิ์แก้ผังร้าน' using errcode = '42501';
  end if;
  if exists (select 1 from public.table_session_tables st join public.table_sessions s on s.id = st.session_id
              where st.table_id = t.id and s.status <> 'closed') then
    raise exception 'โต๊ะ % มีลูกค้าอยู่ ลบไม่ได้', t.label using errcode = 'P0001';
  end if;
  if exists (select 1 from public.reservation_tables where table_id = t.id and held and upper(during) > now()) then
    raise exception 'โต๊ะ % มีการจองที่ยังไม่ถึงเวลา ย้ายหรือยกเลิกการจองก่อน', t.label using errcode = 'P0001';
  end if;
  update public.dining_tables
     set active = false, area_id = null, layout = '{}', label = left(t.label, 11) || ' #' || substr(md5(t.id::text || now()::text), 1, 6)
   where id = t.id;
end $$;

revoke execute on function public.remove_table_from_session(uuid, uuid), public.move_session_table(uuid, uuid, uuid),
  public.split_table_session(uuid, uuid[], int, int, uuid[]), public.retire_dining_table(uuid) from public, anon;
grant execute on function public.remove_table_from_session(uuid, uuid), public.move_session_table(uuid, uuid, uuid),
  public.split_table_session(uuid, uuid[], int, int, uuid[]), public.retire_dining_table(uuid) to authenticated;
