-- =============================================================================
-- Counter parties for takeaway / delivery / LINE orders, so they are paid
-- through the same checkout as tables.
--
-- sync_orders now:
--  * answers a replay of an order it already stored before any other check
--    (a resend after the table closed used to be rejected, although the
--    order was saved);
--  * gives a takeaway / delivery / LINE order without a table its own
--    "counter" session (id = order id, so replays never make a second one).
--    The floor plan lists open counter sessions; checkout bills and closes
--    them like any table.
-- =============================================================================

create or replace function app.counter_label(p_channel public.order_channel, p_order uuid) returns text
language sql immutable set search_path = '' as $$
  select case p_channel when 'delivery' then 'เดลิเวอรี' when 'line' then 'LINE' else 'กลับบ้าน' end
         || ' #' || upper(right(replace(p_order::text, '-', ''), 4))
$$;

create or replace function public.sync_orders(p_batch jsonb)
returns table (order_id uuid, inserted boolean)
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  o public.orders;
  prior public.orders;
begin
  if jsonb_typeof(p_batch) <> 'array' or jsonb_array_length(p_batch) > 100 then
    raise exception 'batch must be an array of at most 100 orders' using errcode = '22023';
  end if;

  for e in select * from jsonb_array_elements(p_batch) loop
    o := jsonb_populate_record(null::public.orders, e -> 'order');

    if o.id is null or o.tenant_id is null or o.branch_id is null or o.channel is null then
      raise exception 'order needs id, tenant_id, branch_id and channel' using errcode = '22023';
    end if;
    if not app.can_at(o.tenant_id, o.branch_id, 'order.write') then
      raise exception 'not allowed to take orders at this branch' using errcode = '42501';
    end if;

    -- Already stored: a resend. Acknowledge it whatever happened since.
    select * into prior from public.orders where id = o.id;
    if found then
      if prior.branch_id <> o.branch_id then
        raise exception 'order id already used' using errcode = '23505';
      end if;
      order_id := o.id;
      inserted := false;
      return next;
      continue;
    end if;

    if o.session_id is not null and not exists (
      select 1 from public.table_sessions s
       where s.id = o.session_id and s.branch_id = o.branch_id and s.status <> 'closed'
    ) then
      raise exception 'table session is not open at this branch' using errcode = 'P0001';
    end if;

    if o.session_id is null and o.channel in ('takeaway', 'delivery', 'line') then
      insert into public.table_sessions (id, tenant_id, branch_id, label, guests_adult, opened_by)
      values (o.id, o.tenant_id, o.branch_id, app.counter_label(o.channel, o.id), 1, auth.uid())
      on conflict (id) do nothing;
      o.session_id := o.id;
    end if;

    o.placed_by := auth.uid();
    o.status := 'open';
    order_id := o.id;
    inserted := app.store_order(o, e -> 'items');
    return next;
  end loop;
end $$;

-- Checkout says whether the party sits at a table (counter parties don't),
-- so screens and receipts can label it "โต๊ะ T1" or just "กลับบ้าน #1A2B".
create or replace function public.session_checkout(p_session uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'session', jsonb_build_object(
      'id', s.id, 'label', s.label, 'status', s.status, 'branchId', s.branch_id,
      'guestsAdult', s.guests_adult, 'guestsChild', s.guests_child, 'openedAt', s.opened_at,
      'atTable', exists (select 1 from public.table_session_tables st where st.session_id = s.id)),
    'branch', (select jsonb_build_object(
                 'name', b.name,
                 'promptPayId', b.settings -> 'payment' ->> 'promptPayId',
                 'billing', coalesce(b.settings -> 'billing', '{}'))
                 from public.branches b where b.id = s.branch_id),
    'shopName', (select t.name from public.tenants t where t.id = s.tenant_id),
    'unbilledCount', (select count(*) from public.orders o join public.order_items i on i.order_id = o.id
                       where o.session_id = s.id and i.status <> 'voided' and not i.buffet_included
                         and i.qty > coalesce((select sum(l.qty) from public.bill_lines l join public.bills bb on bb.id = l.bill_id
                                                where l.order_item_id = i.id and bb.status <> 'voided'), 0)),
    'bills', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'status', b.status, 'subtotal', b.subtotal, 'discount', b.discount,
               'discountReason', b.discount_reason, 'serviceCharge', b.service_charge, 'vat', b.vat,
               'total', b.total, 'openedAt', b.opened_at, 'closedAt', b.closed_at,
               'paid', (select coalesce(sum(p.amount), 0) from public.payments p where p.bill_id = b.id and p.status = 'confirmed'),
               'pending', (select coalesce(sum(p.amount), 0) from public.payments p where p.bill_id = b.id and p.status = 'pending'),
               'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                           'id', l.id, 'description', l.description, 'qty', l.qty, 'unitPrice', l.unit_price,
                           'amount', l.amount, 'kind', l.kind) order by l.kind desc, l.description, l.id), '[]')
                           from public.bill_lines l where l.bill_id = b.id),
               'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                              'id', p.id, 'method', p.method, 'amount', p.amount, 'status', p.status,
                              'reference', p.reference, 'createdAt', p.created_at) order by p.created_at), '[]')
                              from public.payments p where p.bill_id = b.id)
             ) order by b.opened_at, b.id)
        from public.bills b where b.session_id = s.id and b.status <> 'voided'
    ), '[]')
  )
    from public.table_sessions s where s.id = p_session
$$;

