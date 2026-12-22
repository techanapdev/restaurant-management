# Architecture (summary)

Full decisions and open questions: https://claude.ai/artifact/FQQtBd3yZz5w9xa1YUHtyo

## Tenancy and access
- One database; every tenant table carries `tenant_id` and is protected by RLS.
  Branch tables also carry `branch_id`, with composite FKs `(branch_id, tenant_id)`
  so a row can never point at another tenant's branch.
- 1 tenant = 1 owner = 1 brand. The menu is brand master data, with per-branch overrides
  (`menu_item_branch_overrides`, read through the `branch_menu` view). Stock is per branch (next).
- RBAC = person + role + scope (`role_assignments`): scope is the whole brand (`branch_id` null)
  or one branch. Role `rank` prevents escalation (you only grant roles below your own);
  `single_branch` pins frontline staff to one branch.
- Transfers end the old assignment and open a new one (`decide_transfer`), so history is kept.
  The approver must cover both branches. Loans (`loan_staff`) last one shift.
- Tiers: platform staff (`platform_staff`), partners (`partners`, see only tenants they manage;
  `take_over_tenant` cuts them off), shop roles.
- Support access (`support_grants`) is time-boxed (≤30 days). Every audited write made under
  a grant records `via_grant_id` in `audit_log`, plus the client channel (`x-client-channel`).
- Policies use set-returning helpers in schema `app` (`my_branch_ids(perm)`, …) wrapped in
  `(select …)` so they run once per statement.

## Restaurant core
- Orders (what the kitchen makes) are separate from bills (what the customer pays); `bill_lines`
  allocate order items (fractions allowed) for split bills. Payments start `pending`; a cashier with
  `payment.confirm` confirms (money goes straight to the shop).
- Buffet = a package bound to a `table_session` (per-head prices, time limit, allowed items, rules jsonb).
- Kitchen: menu items have a logical `station_key`; each branch maps it to a screen, a printer, or both.
  Screens use Supabase Realtime on `order_items` (RLS-filtered). Printers are driven straight from the POS.
- Offline POC: order/item ids are UUIDv7 made on the device; `sync_orders` is idempotent.

## Code boundaries
- `packages/restaurant` holds pure logic (no framework) so heavy endpoints can move to route.go/Go.
- `packages/platform` must not import restaurant code; salon will reuse it.
- Authorization lives in the database. TS permission checks are for UI only.
