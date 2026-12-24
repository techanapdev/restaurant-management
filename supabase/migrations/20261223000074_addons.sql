-- Add-ons a plan can include: stock with recipes, delivery apps keyed in by hand, sales files for the accountant.
-- Unlike the other features they are sold separately, so every plan and shop starts without them.

create or replace function app.plan_features() returns text[] language sql immutable set search_path = '' as $$
  select array['online_booking', 'promotions', 'line', 'history', 'stock', 'delivery_apps', 'accounting'] $$;
update public.plans set features = '{"stock": false, "delivery_apps": false, "accounting": false}'::jsonb || features;
update public.tenant_terms set features = '{"stock": false, "delivery_apps": false, "accounting": false}'::jsonb || features;

create function app.assert_feature(p_tenant uuid, p_feature text, p_label text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_feature(p_tenant, p_feature) then
    raise exception 'แพ็กเกจของร้านไม่มี%', p_label using errcode = 'PT403';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Stock: ingredients and recipes belong to the brand, amounts to each branch
-- ---------------------------------------------------------------------------

create table public.ingredients (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 80),
  unit       text not null check (char_length(trim(unit)) between 1 and 20),
  -- What one unit cost the last time any branch received it with a price.
  unit_cost  numeric(14, 4) check (unit_cost >= 0),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);
create unique index ingredients_name_once on public.ingredients (tenant_id, lower(trim(name)));

create table public.recipe_lines (
  tenant_id     uuid not null,
  menu_item_id  uuid not null,
  ingredient_id uuid not null,
  qty           numeric(12, 3) not null check (qty > 0), -- for one dish, in the ingredient's unit
  primary key (menu_item_id, ingredient_id),
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete cascade,
  foreign key (ingredient_id, tenant_id) references public.ingredients (id, tenant_id) on delete cascade
);
create index recipe_lines_ingredient on public.recipe_lines (ingredient_id);

-- A row appears with the first count or delivery; until then the branch does not track the ingredient.
create table public.branch_stock (
  branch_id     uuid not null,
  ingredient_id uuid not null,
  tenant_id     uuid not null,
  -- May go below zero: a wrong count must never stop a sale.
  on_hand       numeric(14, 3) not null default 0,
  low_at        numeric(14, 3) check (low_at >= 0),
  primary key (branch_id, ingredient_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  foreign key (ingredient_id, tenant_id) references public.ingredients (id, tenant_id) on delete cascade
);
create index branch_stock_ingredient on public.branch_stock (ingredient_id);

create table public.stock_moves (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  branch_id     uuid not null,
  ingredient_id uuid not null,
  kind          text not null check (kind in ('receive', 'waste', 'count', 'sale', 'sale_cancel')),
  change        numeric(14, 3) not null,
  on_hand       numeric(14, 3) not null, -- after this move
  cost          numeric(12, 2) check (cost >= 0), -- paid for a delivery
  note          text check (char_length(note) <= 200),
  order_item_id uuid,
  by_user       uuid references auth.users (id) on delete set null,
  at            timestamptz not null default clock_timestamp(),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  foreign key (ingredient_id, tenant_id) references public.ingredients (id, tenant_id) on delete cascade,
  foreign key (order_item_id, tenant_id) references public.order_items (id, tenant_id) on delete set null (order_item_id)
);
create index stock_moves_history on public.stock_moves (branch_id, ingredient_id, at desc);
create index stock_moves_ingredient on public.stock_moves (ingredient_id);
create index stock_moves_by_user on public.stock_moves (by_user) where by_user is not null;
create unique index stock_moves_item_once on public.stock_moves (order_item_id, ingredient_id, kind) where order_item_id is not null;

alter table public.ingredients  enable row level security;
alter table public.recipe_lines enable row level security;
alter table public.branch_stock enable row level security;
alter table public.stock_moves  enable row level security;
revoke all on public.ingredients, public.recipe_lines, public.branch_stock, public.stock_moves from public, anon, authenticated;
grant select on public.ingredients, public.recipe_lines, public.branch_stock, public.stock_moves to authenticated;
create policy "read ingredients" on public.ingredients for select to authenticated using (tenant_id in (select app.my_tenant_ids('stock.read')));
create policy "read recipes" on public.recipe_lines for select to authenticated using (tenant_id in (select app.my_tenant_ids('stock.read')));
create policy "read stock" on public.branch_stock for select to authenticated using (branch_id in (select app.my_branch_ids('stock.read')));
create policy "read moves" on public.stock_moves for select to authenticated using (branch_id in (select app.my_branch_ids('stock.read')));
create trigger audit after insert or update or delete on public.recipe_lines for each row execute function app.audit();

-- A dish the stock took off sale comes back with the next delivery; one a person took off does not.
alter table public.menu_item_branch_overrides add column sold_out_by_stock boolean not null default false;
create function app.clear_sold_out_by_stock() returns trigger language plpgsql set search_path = '' as $$
begin
  new.sold_out_by_stock := false;
  return new;
end $$;
create trigger overrides_back_on_sale before update on public.menu_item_branch_overrides
  for each row when (new.available is distinct from false) execute function app.clear_sold_out_by_stock();

/** Change amounts at a branch ({ingredient: change}) and act on what crossed a line: low, too little for a dish, enough again. */
create function app.move_stock(p_tenant uuid, p_branch uuid, p_changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_moved jsonb;
  v_low   text;
begin
  -- One order for everyone, so two sales never wait for each other.
  perform 1 from public.branch_stock where branch_id = p_branch and p_changes ? ingredient_id::text order by ingredient_id for update;
  with moved as (
    update public.branch_stock s set on_hand = s.on_hand + (p_changes ->> s.ingredient_id::text)::numeric
     where s.branch_id = p_branch and p_changes ? s.ingredient_id::text
    returning s.ingredient_id, s.on_hand as after, s.on_hand - (p_changes ->> s.ingredient_id::text)::numeric as before, s.low_at
  )
  select jsonb_agg(to_jsonb(moved)) into v_moved from moved;
  if v_moved is null then return; end if;

  select string_agg(i.name, ', ' order by i.name) into v_low
    from jsonb_to_recordset(v_moved) m(ingredient_id uuid, before numeric, after numeric, low_at numeric)
    join public.ingredients i on i.id = m.ingredient_id and i.active
   where m.before > m.low_at and m.after <= m.low_at;
  if v_low is not null then
    insert into public.notifications (tenant_id, user_id, kind, title, body, link)
    select distinct on (ra.user_id) p_tenant, ra.user_id, 'stock_low', 'วัตถุดิบใกล้หมด',
           (select name from public.branches where id = p_branch) || ' · ' || left(v_low, 200), format('/t/%s/b/%s/stock', p_tenant, p_branch)
      from public.role_assignments ra
      join public.role_permissions rp on rp.role_key = ra.role_key and rp.permission_key = 'stock.write'
     where ra.tenant_id = p_tenant and (ra.branch_id is null or ra.branch_id = p_branch)
       and ra.starts_at <= now() and (ra.ends_at is null or ra.ends_at > now());
  end if;

  if (select coalesce(settings ->> 'stockSoldOut', 'true') from public.branches where id = p_branch) = 'false' then return; end if;
  -- Only on the way down past one dish: staff who put it back on sale are not overruled by the next order.
  insert into public.menu_item_branch_overrides as o (tenant_id, branch_id, menu_item_id, available, sold_out_by_stock)
  select distinct p_tenant, p_branch, r.menu_item_id, false, true
    from jsonb_to_recordset(v_moved) m(ingredient_id uuid, before numeric, after numeric)
    join public.recipe_lines r on r.ingredient_id = m.ingredient_id
    join public.ingredients i on i.id = r.ingredient_id and i.active
   where m.before >= r.qty and m.after < r.qty
   order by r.menu_item_id
  on conflict (branch_id, menu_item_id) do update set available = false, sold_out_on = null, sold_out_by_stock = true
    where o.available is distinct from false;
  update public.menu_item_branch_overrides o set available = true
   where o.branch_id = p_branch and o.available = false and o.sold_out_by_stock and o.sold_out_on is null
     and exists (select 1 from jsonb_to_recordset(v_moved) m(ingredient_id uuid, before numeric, after numeric)
                   join public.recipe_lines r on r.ingredient_id = m.ingredient_id
                  where r.menu_item_id = o.menu_item_id and m.after > m.before)
     and not exists (select 1 from public.recipe_lines r
                       join public.branch_stock s on s.branch_id = p_branch and s.ingredient_id = r.ingredient_id
                       join public.ingredients i on i.id = r.ingredient_id and i.active
                      where r.menu_item_id = o.menu_item_id and s.on_hand < r.qty);
end $$;

/** A new order uses its recipes' ingredients, where the branch tracks them. */
create function app.use_stock(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o         public.orders;
  v_changes jsonb;
begin
  select * into o from public.orders where id = p_order;
  if not app.has_feature(o.tenant_id, 'stock') then return; end if;
  select jsonb_object_agg(x.ingredient_id, -x.used) into v_changes
    from (select r.ingredient_id, sum(i.qty * r.qty) as used
            from public.order_items i
            join public.recipe_lines r on r.menu_item_id = i.menu_item_id
            join public.ingredients g on g.id = r.ingredient_id and g.active
            join public.branch_stock s on s.branch_id = o.branch_id and s.ingredient_id = r.ingredient_id
           where i.order_id = o.id group by r.ingredient_id) x;
  if v_changes is null then return; end if;
  perform app.move_stock(o.tenant_id, o.branch_id, v_changes);
  insert into public.stock_moves (tenant_id, branch_id, ingredient_id, kind, change, on_hand, order_item_id)
  select o.tenant_id, o.branch_id, r.ingredient_id, 'sale', -(i.qty * r.qty),
         -- Each line's own balance: the final amount plus what the lines after it used.
         s.on_hand + coalesce(sum(i.qty * r.qty) over (partition by r.ingredient_id order by i.id rows between 1 following and unbounded following), 0),
         i.id
    from public.order_items i
    join public.recipe_lines r on r.menu_item_id = i.menu_item_id
    join public.branch_stock s on s.branch_id = o.branch_id and s.ingredient_id = r.ingredient_id
   where i.order_id = o.id and v_changes ? r.ingredient_id::text;
end $$;

/** A dish cancelled before anyone cooked it gives back exactly what it took. Once cooking, the food is used. */
create function app.return_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_changes jsonb;
begin
  select jsonb_object_agg(ingredient_id, -change) into v_changes
    from public.stock_moves where order_item_id = new.id and kind = 'sale';
  if v_changes is null then return null; end if;
  perform app.move_stock(new.tenant_id, new.branch_id, v_changes);
  insert into public.stock_moves (tenant_id, branch_id, ingredient_id, kind, change, on_hand, order_item_id, by_user)
  select new.tenant_id, new.branch_id, s.ingredient_id, 'sale_cancel', (v_changes ->> s.ingredient_id::text)::numeric, s.on_hand, new.id, auth.uid()
    from public.branch_stock s where s.branch_id = new.branch_id and v_changes ? s.ingredient_id::text;
  return null;
end $$;
create trigger order_items_return_stock after update of status on public.order_items
  for each row when (new.status = 'voided' and old.status in ('pending', 'sent')) execute function app.return_stock();

create function app.assert_brand_stock(p_tenant uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tenant is null or p_tenant not in (select app.my_brand_tenant_ids('stock.write')) then
    raise exception 'ไม่มีสิทธิ์จัดการวัตถุดิบของร้านนี้' using errcode = 'PT403';
  end if;
  perform app.assert_feature(p_tenant, 'stock', 'สต็อกและสูตรวัตถุดิบ');
end $$;

/** The brand's ingredients, and its dishes with their recipes. */
create function public.ingredient_book(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_brand_stock(p_tenant);
  return jsonb_build_object(
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit, 'active', i.active, 'unitCost', i.unit_cost,
                                    'dishes', (select count(*) from public.recipe_lines r where r.ingredient_id = i.id)) order by i.active desc, i.name)
                               from public.ingredients i where i.tenant_id = p_tenant), '[]'),
    'dishes', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'category', c.name, 'price', m.price,
                               'recipe', (select coalesce(jsonb_agg(jsonb_build_object('ingredientId', r.ingredient_id, 'qty', r.qty) order by i.name), '[]')
                                            from public.recipe_lines r join public.ingredients i on i.id = r.ingredient_id where r.menu_item_id = m.id))
                               order by c.sort nulls last, m.sort, m.name)
                          from public.menu_items m left join public.menu_categories c on c.id = m.category_id
                         where m.tenant_id = p_tenant and m.active), '[]'));
end $$;

/** Add (no id) or change an ingredient. Its unit is fixed once used: every amount is in it. */
create function public.save_ingredient(p_tenant uuid, p_id uuid, p_name text, p_unit text, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.ingredients;
begin
  perform app.assert_brand_stock(p_tenant);
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_unit), '') = '' then
    raise exception 'ใส่ชื่อและหน่วยของวัตถุดิบ' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.ingredients where tenant_id = p_tenant and lower(trim(name)) = lower(trim(p_name)) and id is distinct from p_id) then
    raise exception 'มีวัตถุดิบชื่อนี้แล้ว' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.ingredients (tenant_id, name, unit) values (p_tenant, trim(p_name), trim(p_unit)) returning * into v;
    return v.id;
  end if;
  select * into v from public.ingredients where id = p_id and tenant_id = p_tenant for update;
  if not found then
    raise exception 'ไม่พบวัตถุดิบนี้' using errcode = 'PT404';
  end if;
  if v.unit <> trim(p_unit) and (exists (select 1 from public.recipe_lines where ingredient_id = v.id)
                                 or exists (select 1 from public.branch_stock where ingredient_id = v.id)) then
    raise exception 'เปลี่ยนหน่วยไม่ได้ เพราะมีสูตรหรือยอดคงเหลือที่ใช้หน่วยเดิม สร้างวัตถุดิบใหม่แทน' using errcode = 'P0001';
  end if;
  update public.ingredients set name = trim(p_name), unit = trim(p_unit), active = coalesce(p_active, true) where id = v.id;
  return v.id;
end $$;

/** Replace a dish's recipe: [{ingredientId, qty}], empty for none. Orders already sent keep what they used. */
create function public.save_recipe(p_item uuid, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.menu_items where id = p_item for update;
  if not found then
    raise exception 'ไม่พบเมนูนี้' using errcode = 'PT404';
  end if;
  perform app.assert_brand_stock(v_tenant);
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 40 then
    raise exception 'ใส่วัตถุดิบได้ไม่เกิน 40 อย่างต่อเมนู' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lines) l("ingredientId" uuid, qty numeric)
              left join public.ingredients i on i.id = l."ingredientId" and i.tenant_id = v_tenant
             where i.id is null or l.qty is null or l.qty < 0.001 or l.qty > 100000)
     or (select count(*) <> count(distinct l."ingredientId") from jsonb_to_recordset(p_lines) l("ingredientId" uuid)) then
    raise exception 'สูตรไม่ถูกต้อง ตรวจวัตถุดิบและปริมาณ' using errcode = 'P0001';
  end if;
  delete from public.recipe_lines r where r.menu_item_id = p_item
     and not exists (select 1 from jsonb_to_recordset(p_lines) l("ingredientId" uuid) where l."ingredientId" = r.ingredient_id);
  insert into public.recipe_lines as r (tenant_id, menu_item_id, ingredient_id, qty)
  select v_tenant, p_item, l."ingredientId", l.qty from jsonb_to_recordset(p_lines) l("ingredientId" uuid, qty numeric)
  on conflict (menu_item_id, ingredient_id) do update set qty = excluded.qty where r.qty <> excluded.qty;
  return p_item;
end $$;

create function app.assert_branch_stock(p_branch uuid, p_perm text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'stock.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(v_tenant, p_branch, p_perm) then
    raise exception 'ไม่มีสิทธิ์แก้สต็อกของสาขานี้' using errcode = 'PT403';
  end if;
  perform app.assert_feature(v_tenant, 'stock', 'สต็อกและสูตรวัตถุดิบ');
  return v_tenant;
end $$;

create function public.stock_overview(p_branch uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_branch_stock(p_branch, 'stock.read');
begin
  return jsonb_build_object(
    'canEdit', app.can_at(v_tenant, p_branch, 'stock.write'),
    'soldOut', (select coalesce(settings ->> 'stockSoldOut', 'true') <> 'false' from public.branches where id = p_branch),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit, 'onHand', s.on_hand, 'lowAt', s.low_at, 'unitCost', i.unit_cost,
               'used7', (select coalesce(-sum(m.change), 0) from public.stock_moves m
                          where m.branch_id = p_branch and m.ingredient_id = i.id and m.kind in ('sale', 'sale_cancel') and m.at > now() - interval '7 days'))
               order by i.name)
        from public.ingredients i left join public.branch_stock s on s.ingredient_id = i.id and s.branch_id = p_branch
       where i.tenant_id = v_tenant and i.active), '[]'));
end $$;

/** The latest moves of one ingredient at a branch. */
create function public.stock_history(p_branch uuid, p_ingredient uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_branch_stock(p_branch, 'stock.read');
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'change', m.change, 'onHand', m.on_hand, 'cost', m.cost, 'note', m.note,
             'dish', (select oi.name from public.order_items oi where oi.id = m.order_item_id),
             'by', (select p.display_name from public.profiles p where p.user_id = m.by_user), 'at', m.at) order by m.at desc, m.id)
      from (select * from public.stock_moves where branch_id = p_branch and ingredient_id = p_ingredient order by at desc, id limit 100) m), '[]');
end $$;

/** A delivery, waste, or a count of what is there. The id comes from the device: sent twice, it counts once. */
create function public.record_stock(p_id uuid, p_branch uuid, p_ingredient uuid, p_kind text, p_qty numeric,
                                    p_cost numeric default null, p_note text default null) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := app.assert_branch_stock(p_branch, 'stock.write');
  v_old    public.stock_moves;
  v_change numeric;
  v_hand   numeric;
begin
  if p_id is null or p_kind is null or p_kind not in ('receive', 'waste', 'count') or p_qty is null or p_qty > 10000000
     or p_qty < (case p_kind when 'count' then 0 else 0.001 end) or p_cost < 0 or p_cost > 10000000 then
    raise exception 'จำนวนไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.ingredients where id = p_ingredient and tenant_id = v_tenant and active) then
    raise exception 'ไม่พบวัตถุดิบนี้' using errcode = 'PT404';
  end if;
  if p_kind = 'waste' and not exists (select 1 from public.branch_stock where branch_id = p_branch and ingredient_id = p_ingredient) then
    raise exception 'ยังไม่เคยนับหรือรับวัตถุดิบนี้ที่สาขา นับของก่อน' using errcode = 'P0001';
  end if;
  insert into public.branch_stock (branch_id, ingredient_id, tenant_id) values (p_branch, p_ingredient, v_tenant) on conflict do nothing;
  select on_hand into v_hand from public.branch_stock where branch_id = p_branch and ingredient_id = p_ingredient for update;
  select * into v_old from public.stock_moves where id = p_id;
  if found then
    if v_old.branch_id <> p_branch or v_old.ingredient_id <> p_ingredient then
      raise exception 'stock move id already used' using errcode = '23505';
    end if;
    return v_hand;
  end if;
  v_change := case p_kind when 'receive' then round(p_qty, 3) when 'waste' then -round(p_qty, 3) else round(p_qty, 3) - v_hand end;
  perform app.move_stock(v_tenant, p_branch, jsonb_build_object(p_ingredient, v_change));
  insert into public.stock_moves (id, tenant_id, branch_id, ingredient_id, kind, change, on_hand, cost, note, by_user)
  values (p_id, v_tenant, p_branch, p_ingredient, p_kind, v_change, v_hand + v_change,
          case when p_kind = 'receive' then p_cost end, nullif(left(trim(p_note), 200), ''), auth.uid());
  if p_kind = 'receive' and p_cost is not null then
    update public.ingredients set unit_cost = round(p_cost / p_qty, 4) where id = p_ingredient;
  end if;
  return v_hand + v_change;
end $$;

/** Warn at this amount (null: never). */
create function public.set_stock_alert(p_branch uuid, p_ingredient uuid, p_low numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_branch_stock(p_branch, 'stock.write');
  if p_low < 0 or p_low > 10000000 then
    raise exception 'จำนวนไม่ถูกต้อง' using errcode = 'P0001';
  end if;
  update public.branch_stock set low_at = p_low where branch_id = p_branch and ingredient_id = p_ingredient;
  if not found then
    raise exception 'นับหรือรับวัตถุดิบนี้ก่อน แล้วค่อยตั้งจุดเตือน' using errcode = 'P0001';
  end if;
end $$;

/** Whether dishes go off sale by themselves when an ingredient runs out. */
create function public.set_stock_sold_out(p_branch uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_branch_stock(p_branch, 'stock.write');
  update public.branches set settings = coalesce(settings, '{}') || jsonb_build_object('stockSoldOut', coalesce(p_on, true)) where id = p_branch;
end $$;

-- ---------------------------------------------------------------------------
-- Delivery apps: staff key the order in; the app pays the shop later, less its commission
-- ---------------------------------------------------------------------------

alter table public.orders
  add column delivery_app text check (delivery_app in ('lineman', 'grab', 'shopee', 'robinhood', 'other')),
  add column delivery_ref text check (char_length(delivery_ref) between 1 and 40),
  add constraint orders_delivery_app_check1 check (delivery_app is null or channel = 'delivery');
create index orders_delivery_app on public.orders (session_id) where delivery_app is not null;

create function app.delivery_app_name(p_app text) returns text language sql immutable set search_path = '' as $$
  select case p_app when 'lineman' then 'LINE MAN' when 'grab' then 'GrabFood' when 'shopee' then 'ShopeeFood'
                    when 'robinhood' then 'Robinhood' when 'other' then 'แอปอื่น' end $$;

create function app.session_delivery_app(p_session uuid) returns text
language sql stable security definer set search_path = '' as $$
  select delivery_app from public.orders where session_id = p_session and delivery_app is not null order by created_at, id limit 1 $$;

/** For the checkout: the app this party came through, or null. */
create function public.party_delivery_app(p_session uuid) returns text
language sql stable security definer set search_path = '' as $$
  select app.session_delivery_app(s.id) from public.table_sessions s where s.id = p_session and app.can_at(s.tenant_id, s.branch_id, 'bill.read') $$;

/** The apps a branch takes and their commission: {"lineman": 30}. A percentage per app; an app left out is not offered. */
create function public.set_delivery_apps(p_branch uuid, p_rates jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.branches where id = p_branch for update;
  if v_tenant is null or not app.can_at(v_tenant, p_branch, 'branch.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if not app.can_at(v_tenant, p_branch, 'branch.settings') then
    raise exception 'ไม่มีสิทธิ์ตั้งค่าแอปเดลิเวอรีของสาขานี้' using errcode = 'PT403';
  end if;
  perform app.assert_feature(v_tenant, 'delivery_apps', 'แอปเดลิเวอรี');
  if jsonb_typeof(p_rates) is distinct from 'object'
     or exists (select 1 from jsonb_each(p_rates) e where app.delivery_app_name(e.key) is null or jsonb_typeof(e.value) <> 'number'
                   or e.value::numeric not between 0 and 100) then
    raise exception 'ค่า GP ต้องอยู่ระหว่าง 0 ถึง 100' using errcode = 'P0001';
  end if;
  update public.branches set settings = coalesce(settings, '{}') || jsonb_build_object('deliveryApps', p_rates) where id = p_branch;
end $$;

/** Paid orders per app over some days, with the commission at today's rate: an estimate to check payouts against. */
create function public.delivery_report(p_branch uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.branches;
begin
  select * into b from public.branches where id = p_branch;
  if b.id is null or not app.can_at(b.tenant_id, b.id, 'report.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'เลือกช่วงวันที่ไม่เกิน 1 ปี' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('app', x.app, 'orders', x.n, 'sales', x.sales, 'rate', x.rate,
                                        'fee', round(x.sales * x.rate / 100, 2), 'net', x.sales - round(x.sales * x.rate / 100, 2)) order by x.sales desc)
      from (select d.app, count(distinct bl.session_id) as n, sum(bl.total) as sales, coalesce((b.settings #>> array['deliveryApps', d.app])::numeric, 0) as rate
              from public.bills bl cross join lateral (select app.session_delivery_app(bl.session_id) as app) d
             where bl.branch_id = b.id and bl.status = 'paid' and d.app is not null
               and bl.closed_at >= (p_from::timestamp at time zone b.timezone) and bl.closed_at < ((p_to + 1)::timestamp at time zone b.timezone)
             group by d.app) x), '[]');
end $$;

-- ---------------------------------------------------------------------------
-- Sales files for the accountant
-- ---------------------------------------------------------------------------

/** Every paid bill and credit note of a branch in one month, for a spreadsheet. Voided bills are left out. */
create function public.accounting_month(p_branch uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b       public.branches;
  v_since timestamptz;
  v_until timestamptz;
begin
  select * into b from public.branches where id = p_branch;
  if b.id is null or not app.can_at(b.tenant_id, b.id, 'report.read') then
    raise exception 'ไม่พบสาขา' using errcode = 'PT404';
  end if;
  perform app.assert_feature(b.tenant_id, 'accounting', 'ไฟล์ส่งบัญชี');
  if p_month is null then
    raise exception 'เลือกเดือน' using errcode = 'P0001';
  end if;
  v_since := date_trunc('month', p_month)::timestamp at time zone b.timezone;
  v_until := (date_trunc('month', p_month) + interval '1 month')::timestamp at time zone b.timezone;
  return coalesce((
    select jsonb_agg(x.r order by x.at, x.id) from (
      select bl.closed_at as at, bl.id, jsonb_build_object(
               'kind', 'bill', 'date', to_char(bl.closed_at at time zone b.timezone, 'YYYY-MM-DD'), 'time', to_char(bl.closed_at at time zone b.timezone, 'HH24:MI'),
               'ref', upper(right(replace(bl.id::text, '-', ''), 8)), 'taxNumber', t.number, 'buyer', t.buyer ->> 'name', 'buyerTaxId', t.buyer ->> 'taxId',
               'subtotal', bl.subtotal, 'discount', bl.discount, 'service', bl.service_charge, 'vat', bl.vat, 'total', bl.total,
               'paid', (select coalesce(jsonb_object_agg(p.method, p.amount), '{}') from (
                          select method, sum(amount) as amount from public.payments where bill_id = bl.id and status = 'confirmed' group by method) p)) as r
        from public.bills bl left join public.tax_invoices t on t.bill_id = bl.id
       where bl.branch_id = b.id and bl.status = 'paid' and bl.closed_at >= v_since and bl.closed_at < v_until
      union all
      select n.issued_at, n.id, jsonb_build_object(
               'kind', 'credit_note', 'date', to_char(n.issued_at at time zone b.timezone, 'YYYY-MM-DD'), 'time', to_char(n.issued_at at time zone b.timezone, 'HH24:MI'),
               'ref', n.number, 'taxNumber', n.invoice_number, 'buyer', n.buyer ->> 'name', 'buyerTaxId', n.buyer ->> 'taxId',
               'subtotal', -(n.total - n.vat), 'discount', 0, 'service', 0, 'vat', -n.vat, 'total', -n.total,
               'paid', jsonb_build_object(n.refund_method, -n.total))
        from public.credit_notes n
       where n.branch_id = b.id and n.issued_at >= v_since and n.issued_at < v_until) x), '[]');
end $$;

-- ---------------------------------------------------------------------------
-- Existing functions, with the parts above
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app.store_order(o orders, p_items jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ins boolean;
  v_bad text;
  v_app text := case when o.channel = 'delivery' and app.has_feature(o.tenant_id, 'delivery_apps') then o.delivery_app end;
begin
  -- Every item must be on this branch's menu: its price is the only one used.
  select coalesce(nullif(trim(i.name), ''), 'รายการ') into v_bad
    from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
    left join public.branch_menu m on m.menu_item_id = i.menu_item_id and m.branch_id = o.branch_id
   where m.menu_item_id is null
   limit 1;
  if found then
    raise exception '% ไม่มีในเมนูของสาขานี้ กรุณาโหลดเมนูใหม่', v_bad using errcode = 'P0001';
  end if;

  -- Only new orders: one already stored is acknowledged below, whatever has sold out since.
  if not exists (select 1 from public.orders where id = o.id) then
    perform app.assert_not_sold_out(o.branch_id, p_items);
  end if;

  insert into public.orders
    (id, tenant_id, branch_id, session_id, channel, pay_timing, status,
     placed_by, customer_ref, device_id, note, client_created_at, delivery_app, delivery_ref)
  values
    (o.id, o.tenant_id, o.branch_id, o.session_id, o.channel,
     coalesce(o.pay_timing, 'after'), 'open',
     o.placed_by, left(o.customer_ref, 64), left(o.device_id, 64), left(o.note, 500),
     least(coalesce(o.client_created_at, now()), now()), v_app, case when v_app is not null then nullif(left(trim(o.delivery_ref), 40), '') end)
  on conflict (id) do nothing;
  ins := found;

  -- A replayed order keeps the items it was first stored with.
  if ins then
    insert into public.order_items
      (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price,
       buffet_included, station_key, modifiers, note, status)
    select i.id, o.tenant_id, o.branch_id, o.id, i.menu_item_id,
           m.name || case when mods.label <> '' then ' · ' || mods.label else '' end,
           i.qty,
           -- Add-ons are charged even on buffet-included items.
           case when inc.included then 0
                else app.channel_price(o.channel, m.price, m.takeaway_price, m.delivery_price) end
           + mods.delta,
           inc.included,
           m.station_key,
           mods.snapshot,
           left(i.note, 200),
           'pending'
      from jsonb_populate_recordset(null::public.order_items, coalesce(p_items, '[]')) as i
      join public.branch_menu m
        on m.menu_item_id = i.menu_item_id and m.branch_id = o.branch_id
      -- Buffet inclusion is decided by the table's package, not by the device.
      cross join lateral (
        select exists (
          select 1 from public.table_sessions s
            join public.buffet_package_items bpi on bpi.package_id = s.buffet_package_id
           where s.id = o.session_id and bpi.menu_item_id = i.menu_item_id
        ) as included
      ) inc
      -- Choices are ids only; names and prices come from the menu.
      cross join lateral app.resolve_modifiers(o.tenant_id, i.menu_item_id, m.name, i.modifiers) mods
    on conflict (id) do nothing;
    -- An order of its own is known by the app's number, on the floor plan and the bill.
    if v_app is not null and o.session_id = o.id then
      update public.table_sessions set label = app.delivery_app_name(v_app) || ' ' || coalesce(nullif(left(trim(o.delivery_ref), 40), ''), split_part(label, ' ', 2)) where id = o.id;
    end if;
    perform app.use_stock(o.id);
    perform app.enqueue_kitchen_jobs(o.id);
  end if;
  return ins;
end $function$;

CREATE OR REPLACE FUNCTION app.enqueue_kitchen_jobs(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o       public.orders;
  v_where text;
  v_first text;
begin
  select * into o from public.orders where id = p_order;
  if not found or not app.has_print_bridge(o.branch_id) then return; end if;

  -- "โต๊ะ T1" for a table; the counter label without its "#ref" (the ticket prints the ref itself).
  select coalesce(
           (select 'โต๊ะ ' || s.label from public.table_sessions s
             where s.id = o.session_id and exists (select 1 from public.table_session_tables t where t.session_id = s.id)),
           app.delivery_app_name(o.delivery_app) || coalesce(' ' || o.delivery_ref, ''),
           split_part(app.counter_label(o.channel, o.id), ' #', 1))
    into v_where;
  select key into v_first from public.kitchen_stations where branch_id = o.branch_id order by name, key limit 1;

  insert into public.print_jobs (tenant_id, branch_id, kind, target, payload, order_id)
  select o.tenant_id, o.branch_id, 'kitchen',
         st.printer || jsonb_build_object('name', st.name, 'key', st.id),
         jsonb_build_object(
           'station', st.name,
           'where', v_where,
           'orderRef', upper(right(replace(o.id::text, '-', ''), 4)),
           'at', o.created_at,
           'note', o.note,
           'items', jsonb_agg(jsonb_build_object('qty', i.qty, 'name', i.name, 'note', i.note) order by i.created_at, i.id)),
         o.id
    from public.order_items i
    join public.kitchen_stations st
      on st.branch_id = o.branch_id and st.key = coalesce(
           (select k.key from public.kitchen_stations k where k.branch_id = o.branch_id and k.key = i.station_key), v_first)
   where i.order_id = o.id and st.output in ('printer', 'both') and st.printer ->> 'host' is not null
   group by st.id, st.name, st.printer;
end $function$;

CREATE OR REPLACE FUNCTION app.check_payment_method()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_accepted jsonb;
begin
  -- What a delivery app collected is not a way to pay at the till; record_payment decides when it may be used.
  if new.method = 'other' then return new; end if;
  select b.settings -> 'paymentMethods' into v_accepted
    from public.branches b where b.id = new.branch_id;
  if v_accepted is not null and jsonb_typeof(v_accepted) = 'array' and jsonb_array_length(v_accepted) > 0
     and not v_accepted ? new.method::text then
    raise exception 'สาขานี้ไม่รับชำระด้วยวิธีนี้ ตั้งค่าได้ที่หน้านโยบายบิล' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.record_payment(p_id uuid, p_bill uuid, p_method payment_method, p_amount numeric, p_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  existing  public.payments;
  b         public.bills;
  remaining numeric;
  confirm   boolean;
begin
  select * into existing from public.payments where id = p_id;
  if found then
    if existing.bill_id <> p_bill then
      raise exception 'payment id already used' using errcode = '23505';
    end if;
    return jsonb_build_object('paymentId', existing.id, 'status', existing.status,
                              'billStatus', (select status from public.bills where id = p_bill));
  end if;

  b := app.bill_for_update(p_bill, 'bill.settle', false);
  remaining := b.total - (select coalesce(sum(amount), 0) from public.payments where bill_id = b.id and status <> 'rejected');
  if p_amount is null or p_amount <= 0 or p_amount > remaining or p_amount <> round(p_amount, 2) then
    raise exception 'ยอดชำระต้องไม่เกินยอดค้าง (%)', remaining using errcode = 'P0001';
  end if;

  if p_method = 'other' and app.session_delivery_app(b.session_id) is null then
    raise exception 'ใช้ได้เฉพาะออร์เดอร์จากแอปเดลิเวอรี' using errcode = 'P0001';
  end if;
  confirm := p_method in ('cash', 'card', 'other') and app.can_at(b.tenant_id, b.branch_id, 'payment.confirm');
  insert into public.payments (id, tenant_id, branch_id, bill_id, method, amount, status, reference,
                               received_by, confirmed_by, confirmed_at)
  values (p_id, b.tenant_id, b.branch_id, b.id, p_method, p_amount,
          case when confirm then 'confirmed' else 'pending' end::public.payment_status,
          left(p_reference, 100), auth.uid(),
          case when confirm then auth.uid() end, case when confirm then now() end);

  perform app.settle_bill(b.id);
  return jsonb_build_object('paymentId', p_id, 'status', case when confirm then 'confirmed' else 'pending' end,
                            'billStatus', (select status from public.bills where id = b.id));
end $function$;

revoke execute on function app.assert_feature(uuid, text, text), app.clear_sold_out_by_stock(), app.move_stock(uuid, uuid, jsonb), app.use_stock(uuid),
  app.return_stock(), app.assert_brand_stock(uuid), app.assert_branch_stock(uuid, text), app.delivery_app_name(text), app.session_delivery_app(uuid)
  from public, anon, authenticated;
revoke execute on function public.ingredient_book(uuid), public.save_ingredient(uuid, uuid, text, text, boolean), public.save_recipe(uuid, jsonb),
  public.stock_overview(uuid), public.stock_history(uuid, uuid), public.record_stock(uuid, uuid, uuid, text, numeric, numeric, text),
  public.set_stock_alert(uuid, uuid, numeric), public.set_stock_sold_out(uuid, boolean), public.party_delivery_app(uuid),
  public.set_delivery_apps(uuid, jsonb), public.delivery_report(uuid, date, date), public.accounting_month(uuid, date) from public, anon;
grant execute on function public.ingredient_book(uuid), public.save_ingredient(uuid, uuid, text, text, boolean), public.save_recipe(uuid, jsonb),
  public.stock_overview(uuid), public.stock_history(uuid, uuid), public.record_stock(uuid, uuid, uuid, text, numeric, numeric, text),
  public.set_stock_alert(uuid, uuid, numeric), public.set_stock_sold_out(uuid, boolean), public.party_delivery_app(uuid),
  public.set_delivery_apps(uuid, jsonb), public.delivery_report(uuid, date, date), public.accounting_month(uuid, date) to authenticated;
