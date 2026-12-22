-- =============================================================================
-- Restaurant module core: brand menu + branch overrides, kitchen stations,
-- tables / table sessions, buffet packages, orders (separate from bills),
-- bills and payments. Order and order item ids are generated on the POS device
-- so offline queues can be replayed without creating duplicates.
-- =============================================================================

create type public.order_channel     as enum ('dine_in', 'takeaway', 'qr', 'line', 'delivery');
create type public.pay_timing        as enum ('before', 'after');
create type public.order_status      as enum ('open', 'completed', 'voided');
create type public.order_item_status as enum ('pending', 'sent', 'preparing', 'ready', 'served', 'voided');
create type public.session_status    as enum ('open', 'billing', 'closed');
create type public.bill_status       as enum ('open', 'paid', 'voided');
create type public.payment_method    as enum ('cash', 'promptpay', 'card', 'transfer', 'other');
create type public.payment_status    as enum ('pending', 'confirmed', 'rejected');
create type public.station_output    as enum ('screen', 'printer', 'both');

-- -----------------------------------------------------------------------------
-- Menu (brand master) and branch overrides
-- -----------------------------------------------------------------------------
create table public.menu_categories (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  name       text not null,
  sort       int  not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, tenant_id)
);
create index on public.menu_categories (tenant_id);

create table public.menu_items (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  category_id uuid,
  name        text not null,
  description text,
  price       numeric(12, 2) not null check (price >= 0),
  -- Logical station (e.g. 'grill', 'drinks'); each branch maps it to a
  -- physical screen/printer in kitchen_stations.
  station_key text,
  image_url   text,
  -- Options/modifiers schema, tags, allergens.
  attributes  jsonb not null default '{}',
  sort        int  not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (category_id, tenant_id) references public.menu_categories (id, tenant_id),
  unique (id, tenant_id)
);
create index on public.menu_items (tenant_id, category_id);
create trigger menu_items_touch before update on public.menu_items
  for each row execute function app.touch_updated_at();

create table public.menu_item_branch_overrides (
  tenant_id    uuid not null,
  branch_id    uuid not null,
  menu_item_id uuid not null,
  price        numeric(12, 2) check (price >= 0),
  available    boolean,
  station_key  text,
  updated_at   timestamptz not null default now(),
  primary key (branch_id, menu_item_id),
  foreign key (branch_id, tenant_id)    references public.branches (id, tenant_id) on delete cascade,
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete cascade
);
create index on public.menu_item_branch_overrides (tenant_id);
create trigger overrides_touch before update on public.menu_item_branch_overrides
  for each row execute function app.touch_updated_at();

-- Effective menu per branch. security_invoker keeps the callers' RLS.
create view public.branch_menu with (security_invoker = true) as
select b.id                                    as branch_id,
       mi.tenant_id,
       mi.id                                   as menu_item_id,
       mi.category_id,
       mi.name,
       mi.description,
       mi.image_url,
       mi.attributes,
       mi.sort,
       coalesce(o.price, mi.price)             as price,
       mi.active and coalesce(o.available, true) as available,
       coalesce(o.station_key, mi.station_key) as station_key
  from public.menu_items mi
  join public.branches b on b.tenant_id = mi.tenant_id
  left join public.menu_item_branch_overrides o
         on o.branch_id = b.id and o.menu_item_id = mi.id;

-- -----------------------------------------------------------------------------
-- Kitchen stations (per branch: where a station's tickets go)
-- -----------------------------------------------------------------------------
create table public.kitchen_stations (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  branch_id  uuid not null,
  key        text not null,
  name       text not null,
  output     public.station_output not null default 'screen',
  -- e.g. {"kind":"escpos-network","host":"192.168.1.50","port":9100}
  printer    jsonb,
  created_at timestamptz not null default now(),
  unique (branch_id, key),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade,
  check (output = 'screen' or printer is not null)
);
create index on public.kitchen_stations (tenant_id);

-- -----------------------------------------------------------------------------
-- Tables, buffet packages, table sessions
-- -----------------------------------------------------------------------------
create table public.dining_tables (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  branch_id  uuid not null,
  label      text not null,
  zone       text,
  seats      int  not null default 4 check (seats > 0),
  -- Position on the floor plan: {"x":..,"y":..,"w":..,"h":..,"shape":"rect"}
  layout     jsonb not null default '{}',
  -- Printed on the table's QR sticker; rotate to invalidate old stickers.
  qr_token   uuid not null unique default gen_random_uuid(),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (branch_id, label),
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id) on delete cascade
);
create index on public.dining_tables (tenant_id);

-- Buffet = a package bound to a table session: per-head prices, time limit,
-- allowed items, configurable rules.
create table public.buffet_packages (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants (id) on delete cascade,
  name             text not null,
  price_adult      numeric(12, 2) not null check (price_adult >= 0),
  price_child      numeric(12, 2) check (price_child >= 0),
  duration_minutes int check (duration_minutes > 0),
  -- {"overtime_fee_per_15min":..,"leftover_fee_per_100g":..,
  --  "max_items_per_round":..,"round_minutes":..}
  rules            jsonb not null default '{}',
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (id, tenant_id)
);
create index on public.buffet_packages (tenant_id);

create table public.buffet_package_items (
  tenant_id    uuid not null,
  package_id   uuid not null,
  menu_item_id uuid not null,
  primary key (package_id, menu_item_id),
  foreign key (package_id, tenant_id)   references public.buffet_packages (id, tenant_id) on delete cascade,
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete cascade
);
create index on public.buffet_package_items (tenant_id);

-- A seating: one party at one or more tables (merge) or a virtual table
-- (no physical table, e.g. walk-in counter). Orders and bills hang off it.
create table public.table_sessions (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null,
  branch_id         uuid not null,
  label             text not null,
  status            public.session_status not null default 'open',
  guests_adult      int not null default 1 check (guests_adult >= 0),
  guests_child      int not null default 0 check (guests_child >= 0),
  buffet_package_id uuid,
  opened_by         uuid references auth.users (id) default auth.uid(),
  opened_at         timestamptz not null default now(),
  -- Buffet time limit; null when not a buffet.
  due_at            timestamptz,
  closed_at         timestamptz,
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id)         references public.branches (id, tenant_id),
  foreign key (buffet_package_id, tenant_id) references public.buffet_packages (id, tenant_id)
);
create index on public.table_sessions (branch_id, status);

create table public.table_session_tables (
  tenant_id  uuid not null,
  session_id uuid not null,
  table_id   uuid not null,
  primary key (session_id, table_id),
  foreign key (session_id, tenant_id) references public.table_sessions (id, tenant_id) on delete cascade,
  foreign key (table_id, tenant_id)   references public.dining_tables (id, tenant_id)
);
create index on public.table_session_tables (table_id);

-- -----------------------------------------------------------------------------
-- Orders (what the kitchen makes) - ids generated on the device
-- -----------------------------------------------------------------------------
create table public.orders (
  id                uuid primary key,
  tenant_id         uuid not null,
  branch_id         uuid not null,
  session_id        uuid,
  channel           public.order_channel not null,
  pay_timing        public.pay_timing not null default 'after',
  status            public.order_status not null default 'open',
  placed_by         uuid references auth.users (id),
  -- For QR/LINE orders: LINE user id or member id.
  customer_ref      text,
  device_id         text,
  note              text,
  client_created_at timestamptz not null,
  created_at        timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id)  references public.branches (id, tenant_id),
  foreign key (session_id, tenant_id) references public.table_sessions (id, tenant_id)
);
create index on public.orders (branch_id, created_at desc);
create index on public.orders (session_id);

create table public.order_items (
  id              uuid primary key,
  tenant_id       uuid not null,
  branch_id       uuid not null,
  order_id        uuid not null,
  menu_item_id    uuid,
  name            text not null,             -- snapshot at order time
  qty             int  not null check (qty > 0),
  unit_price      numeric(12, 2) not null check (unit_price >= 0),
  buffet_included boolean not null default false,
  station_key     text,
  modifiers       jsonb not null default '[]',
  note            text,
  status          public.order_item_status not null default 'pending',
  status_at       timestamptz not null default now(),
  void_reason     text,
  voided_by       uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (order_id, tenant_id)     references public.orders (id, tenant_id) on delete cascade,
  foreign key (branch_id, tenant_id)    references public.branches (id, tenant_id),
  foreign key (menu_item_id, tenant_id) references public.menu_items (id, tenant_id) on delete set null (menu_item_id)
);
create index on public.order_items (order_id);
create index on public.order_items (branch_id, station_key, status) where status in ('sent', 'preparing', 'ready');

-- -----------------------------------------------------------------------------
-- Bills (what the customer pays) and payments
-- -----------------------------------------------------------------------------
create table public.bills (
  id             uuid primary key,
  tenant_id      uuid not null,
  branch_id      uuid not null,
  session_id     uuid,
  status         public.bill_status not null default 'open',
  subtotal       numeric(12, 2) not null default 0,
  discount       numeric(12, 2) not null default 0,
  service_charge numeric(12, 2) not null default 0,
  vat            numeric(12, 2) not null default 0,
  total          numeric(12, 2) not null default 0,
  -- Full tax invoice details the customer filled in (name, tax id, address).
  tax_invoice    jsonb,
  opened_by      uuid references auth.users (id) default auth.uid(),
  opened_at      timestamptz not null default now(),
  closed_by      uuid references auth.users (id),
  closed_at      timestamptz,
  unique (id, tenant_id),
  foreign key (branch_id, tenant_id)  references public.branches (id, tenant_id),
  foreign key (session_id, tenant_id) references public.table_sessions (id, tenant_id)
);
create index on public.bills (branch_id, opened_at desc);
create index on public.bills (session_id);

-- Which order items (or what part of them, for split bills) a bill charges.
-- Buffet per-head charges have no order item.
create table public.bill_lines (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  bill_id       uuid not null,
  order_item_id uuid,
  description   text not null,
  qty           numeric(10, 3) not null check (qty > 0),
  unit_price    numeric(12, 2) not null,
  amount        numeric(12, 2) not null,
  foreign key (bill_id, tenant_id)       references public.bills (id, tenant_id) on delete cascade,
  foreign key (order_item_id, tenant_id) references public.order_items (id, tenant_id)
);
create index on public.bill_lines (bill_id);
create index on public.bill_lines (order_item_id);

create table public.payments (
  id           uuid primary key,
  tenant_id    uuid not null,
  branch_id    uuid not null,
  bill_id      uuid not null,
  method       public.payment_method not null,
  amount       numeric(12, 2) not null check (amount > 0),
  status       public.payment_status not null default 'pending',
  reference    text,
  received_by  uuid references auth.users (id) default auth.uid(),
  confirmed_by uuid references auth.users (id),
  confirmed_at timestamptz,
  created_at   timestamptz not null default now(),
  foreign key (bill_id, tenant_id)   references public.bills (id, tenant_id),
  foreign key (branch_id, tenant_id) references public.branches (id, tenant_id)
);
create index on public.payments (bill_id);
create index on public.payments (branch_id, status) where status = 'pending';

-- Cashier must hold payment.confirm to mark a payment confirmed (POC: money
-- goes straight to the shop; a person confirms they saw it arrive).
create or replace function app.check_payment_confirm() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.status <> 'pending' then
    if app.is_client_write() and not app.can_at(new.tenant_id, new.branch_id, 'payment.confirm') then
      raise exception 'confirming payments needs payment.confirm' using errcode = '42501';
    end if;
    new.confirmed_by := auth.uid();
    new.confirmed_at := now();
  end if;
  return new;
end $$;
create trigger payments_confirm before update on public.payments
  for each row execute function app.check_payment_confirm();

-- Voiding an item needs order.void.
create or replace function app.check_order_item_void() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'voided' and old.status <> 'voided' then
    if app.is_client_write() and not app.can_at(new.tenant_id, new.branch_id, 'order.void') then
      raise exception 'voiding items needs order.void' using errcode = '42501';
    end if;
    new.voided_by := auth.uid();
  end if;
  if new.status is distinct from old.status then
    new.status_at := now();
  end if;
  return new;
end $$;
create trigger order_items_void before update on public.order_items
  for each row execute function app.check_order_item_void();

-- -----------------------------------------------------------------------------
-- Audit sensitive changes
-- -----------------------------------------------------------------------------
create trigger audit after insert or update or delete on public.menu_items
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.menu_item_branch_overrides
  for each row execute function app.audit();
create trigger audit after update or delete on public.order_items
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.bills
  for each row execute function app.audit();
create trigger audit after insert or update or delete on public.payments
  for each row execute function app.audit();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.menu_categories            enable row level security;
alter table public.menu_items                 enable row level security;
alter table public.menu_item_branch_overrides enable row level security;
alter table public.kitchen_stations           enable row level security;
alter table public.dining_tables              enable row level security;
alter table public.buffet_packages            enable row level security;
alter table public.buffet_package_items       enable row level security;
alter table public.table_sessions             enable row level security;
alter table public.table_session_tables       enable row level security;
alter table public.orders                     enable row level security;
alter table public.order_items                enable row level security;
alter table public.bills                      enable row level security;
alter table public.bill_lines                 enable row level security;
alter table public.payments                   enable row level security;

-- Brand-level master data: read anywhere in the tenant, write brand-wide.
do $$
declare t text;
begin
  foreach t in array array['menu_categories', 'menu_items', 'buffet_packages', 'buffet_package_items'] loop
    execute format($f$
      create policy "read brand data" on public.%1$I for select to authenticated
        using (tenant_id in (select app.my_tenant_ids('menu.read')));
      create policy "write brand data" on public.%1$I for all to authenticated
        using (tenant_id in (select app.my_brand_tenant_ids('menu.write')))
        with check (tenant_id in (select app.my_brand_tenant_ids('menu.write')));
    $f$, t);
  end loop;
end $$;

create policy "read overrides" on public.menu_item_branch_overrides for select to authenticated
  using (tenant_id in (select app.my_tenant_ids('menu.read')));
create policy "write overrides" on public.menu_item_branch_overrides for all to authenticated
  using (branch_id in (select app.my_branch_ids('menu.override')))
  with check (branch_id in (select app.my_branch_ids('menu.override')));

create policy "read stations" on public.kitchen_stations for select to authenticated
  using (branch_id in (select app.my_branch_ids('branch.read')));
create policy "manage stations" on public.kitchen_stations for all to authenticated
  using (branch_id in (select app.my_branch_ids('settings.manage')))
  with check (branch_id in (select app.my_branch_ids('settings.manage')));

create policy "read tables" on public.dining_tables for select to authenticated
  using (branch_id in (select app.my_branch_ids('table.read')));
create policy "manage tables" on public.dining_tables for all to authenticated
  using (branch_id in (select app.my_branch_ids('table.manage')))
  with check (branch_id in (select app.my_branch_ids('table.manage')));

create policy "read sessions" on public.table_sessions for select to authenticated
  using (branch_id in (select app.my_branch_ids('table.read')));
create policy "open/update sessions" on public.table_sessions for insert to authenticated
  with check (branch_id in (select app.my_branch_ids('order.write')));
create policy "update sessions" on public.table_sessions for update to authenticated
  using (branch_id in (select app.my_branch_ids('order.write')))
  with check (branch_id in (select app.my_branch_ids('order.write')));

create policy "read session tables" on public.table_session_tables for select to authenticated
  using (session_id in (select s.id from public.table_sessions s));
create policy "write session tables" on public.table_session_tables for all to authenticated
  using (session_id in (select s.id from public.table_sessions s
                         where s.branch_id in (select app.my_branch_ids('order.write'))))
  with check (session_id in (select s.id from public.table_sessions s
                              where s.branch_id in (select app.my_branch_ids('order.write'))));

-- Orders: kitchen and floor read; floor/cashier write. No deletes (void instead).
create policy "read orders" on public.orders for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.read')));
create policy "place orders" on public.orders for insert to authenticated
  with check (branch_id in (select app.my_branch_ids('order.write')));
create policy "update orders" on public.orders for update to authenticated
  using (branch_id in (select app.my_branch_ids('order.write')))
  with check (branch_id in (select app.my_branch_ids('order.write')));

create policy "read order items" on public.order_items for select to authenticated
  using (branch_id in (select app.my_branch_ids('order.read')));
create policy "add order items" on public.order_items for insert to authenticated
  with check (branch_id in (select app.my_branch_ids('order.write')));
create policy "update order items" on public.order_items for update to authenticated
  using (
    branch_id in (select app.my_branch_ids('order.write'))
    or branch_id in (select app.my_branch_ids('kitchen.update'))
  )
  with check (
    branch_id in (select app.my_branch_ids('order.write'))
    or branch_id in (select app.my_branch_ids('kitchen.update'))
  );
revoke delete on public.orders, public.order_items from authenticated;

create policy "read bills" on public.bills for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read')));
create policy "settle bills" on public.bills for all to authenticated
  using (branch_id in (select app.my_branch_ids('bill.settle')))
  with check (branch_id in (select app.my_branch_ids('bill.settle')));

create policy "read bill lines" on public.bill_lines for select to authenticated
  using (bill_id in (select b.id from public.bills b));
create policy "write bill lines" on public.bill_lines for all to authenticated
  using (bill_id in (select b.id from public.bills b
                      where b.branch_id in (select app.my_branch_ids('bill.settle'))))
  with check (bill_id in (select b.id from public.bills b
                           where b.branch_id in (select app.my_branch_ids('bill.settle'))));

create policy "read payments" on public.payments for select to authenticated
  using (branch_id in (select app.my_branch_ids('bill.read')));
create policy "record payments" on public.payments for insert to authenticated
  with check (branch_id in (select app.my_branch_ids('bill.settle')) and status = 'pending');
create policy "confirm payments" on public.payments for update to authenticated
  using (branch_id in (select app.my_branch_ids('payment.confirm')))
  with check (branch_id in (select app.my_branch_ids('payment.confirm')));
revoke delete on public.payments from authenticated;

-- -----------------------------------------------------------------------------
-- Offline sync: replay a POS queue. Runs as the caller (RLS applies). Rows
-- already received are skipped, so the same batch can be sent many times.
-- p_batch = [{"order": {...orders columns...}, "items": [{...order_items...}]}]
-- -----------------------------------------------------------------------------
create or replace function public.sync_orders(p_batch jsonb)
returns table (order_id uuid, inserted boolean)
language plpgsql security invoker set search_path = '' as $$
declare
  e   jsonb;
  o   public.orders;
  ins boolean;
begin
  for e in select * from jsonb_array_elements(p_batch) loop
    o := jsonb_populate_record(null::public.orders, e -> 'order');

    insert into public.orders
      (id, tenant_id, branch_id, session_id, channel, pay_timing, status,
       placed_by, customer_ref, device_id, note, client_created_at)
    values
      (o.id, o.tenant_id, o.branch_id, o.session_id, o.channel,
       coalesce(o.pay_timing, 'after'), coalesce(o.status, 'open'),
       coalesce(o.placed_by, auth.uid()), o.customer_ref, o.device_id, o.note,
       coalesce(o.client_created_at, now()))
    on conflict (id) do nothing;
    ins := found;

    insert into public.order_items
      (id, tenant_id, branch_id, order_id, menu_item_id, name, qty, unit_price,
       buffet_included, station_key, modifiers, note, status)
    select i.id, o.tenant_id, o.branch_id, o.id, i.menu_item_id, i.name, i.qty, i.unit_price,
           coalesce(i.buffet_included, false), i.station_key, coalesce(i.modifiers, '[]'),
           i.note, coalesce(i.status, 'pending')
      from jsonb_populate_recordset(null::public.order_items, coalesce(e -> 'items', '[]')) as i
    on conflict (id) do nothing;

    order_id := o.id;
    inserted := ins;
    return next;
  end loop;
end $$;
revoke execute on function public.sync_orders from public, anon;
grant execute on function public.sync_orders to authenticated;

-- Kitchen screens subscribe to order item changes over Supabase Realtime
-- (postgres_changes honours RLS, so each screen only sees its branch).
alter publication supabase_realtime add table public.orders, public.order_items;
