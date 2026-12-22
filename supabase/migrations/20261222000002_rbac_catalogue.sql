-- Reference data for RBAC and plans. Keep in sync with packages/platform/src/rbac/catalogue.ts
-- (a test checks the two agree).

insert into public.plans (key, name, branch_quota, monthly_price, yearly_price) values
  ('starter', 'Starter', 1,  590.00,  5900.00),
  ('growth',  'Growth',  3, 1490.00, 14900.00),
  ('chain',   'Chain',  20, 4900.00, 49000.00);

insert into public.permissions (key, description) values
  ('tenant.read',            'See the brand and its settings'),
  ('tenant.update',          'Edit brand name, theme, tax details'),
  ('branch.read',            'See branches'),
  ('branch.manage',          'Add, close and configure branches'),
  ('branch.settings',        'Edit settings of an assigned branch'),
  ('staff.read',             'See staff and their roles'),
  ('staff.manage',           'Invite staff, assign and end roles'),
  ('staff.transfer.request', 'Ask to move staff to another branch'),
  ('staff.transfer.approve', 'Approve staff transfers between covered branches'),
  ('staff.loan',             'Borrow staff from another branch for one shift'),
  ('support.grant',          'Give our team or a partner time-boxed access'),
  ('audit.read',             'Read the audit log'),
  ('menu.read',              'See menu'),
  ('menu.write',             'Edit brand menu master'),
  ('menu.override',          'Override price/availability at a branch'),
  ('table.read',             'See table layout and status'),
  ('table.manage',           'Edit table layout, open/close tables'),
  ('order.read',             'See orders'),
  ('order.write',            'Take and change orders'),
  ('order.void',             'Void orders and items'),
  ('bill.read',              'See bills'),
  ('bill.settle',            'Split, merge, discount and close bills'),
  ('payment.confirm',        'Confirm a payment was received'),
  ('kitchen.read',           'See kitchen tickets'),
  ('kitchen.update',         'Bump kitchen tickets'),
  ('stock.read',             'See stock levels'),
  ('stock.write',            'Receive, count and waste stock'),
  ('supplier.manage',        'Manage suppliers and purchase orders'),
  ('booking.manage',         'Manage bookings and queue'),
  ('shift.manage',           'Plan shifts, see time clock'),
  ('report.read',            'See sales and cost reports'),
  ('dayclose.perform',       'Close the day'),
  ('promo.manage',           'Manage promotions'),
  ('member.read',            'Look up members and points'),
  ('member.manage',          'Adjust points, manage loyalty program'),
  ('settings.manage',        'Integrations: LINE OA, printers, payment methods');

insert into public.roles (key, name, scope, rank, single_branch) values
  ('owner',          'เจ้าของ',          'tenant', 100, false),
  ('brand_manager',  'ผู้จัดการแบรนด์',   'tenant',  80, false),
  ('area_manager',   'ผู้จัดการเขต',      'branch',  60, false),
  ('branch_manager', 'ผู้จัดการสาขา',     'branch',  40, true),
  ('cashier',        'แคชเชียร์',         'branch',  10, true),
  ('waiter',         'พนักงานเสิร์ฟ',     'branch',  10, true),
  ('kitchen',        'ครัว',             'branch',  10, true);

-- owner: everything
insert into public.role_permissions (role_key, permission_key)
select 'owner', key from public.permissions;

-- brand_manager: everything except ownership-level actions
insert into public.role_permissions (role_key, permission_key)
select 'brand_manager', key from public.permissions
 where key not in ('tenant.update', 'support.grant');

insert into public.role_permissions (role_key, permission_key)
select r, p from (values
  ('area_manager', array[
    'tenant.read','branch.read','branch.settings','staff.read','staff.manage',
    'staff.transfer.request','staff.transfer.approve','staff.loan','audit.read',
    'menu.read','menu.override','table.read','order.read','order.void','bill.read',
    'kitchen.read','stock.read','stock.write','supplier.manage','booking.manage',
    'shift.manage','report.read','member.read']),
  ('branch_manager', array[
    'tenant.read','branch.read','branch.settings','staff.read','staff.manage',
    'staff.transfer.request','staff.loan','menu.read','menu.override','table.read',
    'table.manage','order.read','order.write','order.void','bill.read','bill.settle',
    'payment.confirm','kitchen.read','kitchen.update','stock.read','stock.write',
    'supplier.manage','booking.manage','shift.manage','report.read','dayclose.perform',
    'member.read']),
  ('cashier', array[
    'tenant.read','branch.read','menu.read','table.read','order.read','order.write',
    'bill.read','bill.settle','payment.confirm','kitchen.read','booking.manage','member.read']),
  ('waiter', array[
    'tenant.read','branch.read','menu.read','table.read','order.read','order.write',
    'bill.read','kitchen.read','booking.manage','member.read']),
  ('kitchen', array[
    'tenant.read','branch.read','menu.read','order.read','kitchen.read','kitchen.update',
    'stock.read'])
) as t(r, perms), unnest(perms) as p;
