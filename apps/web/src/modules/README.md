# App modules

UI and server code per feature. Business rules belong in `@rm/restaurant` (or
`@rm/platform` for cross-vertical concerns); modules here only load data,
call those rules, and render.

| Module | Scope |
|---|---|
| `dashboards` | platform admin, owner (brand), branch manager — built |
| `pos` | PWA cashier: order entry, offline queue (`@rm/restaurant/offline`), direct printing — next |
| `tables` | floor plan, table sessions, merge/move, buffet timers |
| `qr-order` | customer self-order by table QR / LIFF |
| `kitchen` | station screens over Supabase Realtime |
| `billing` | split/merge bills, payments, cashier confirmation, tax invoices |
| `menu` | brand master, branch overrides, buffet packages |
| `stock` | recipes, per-branch stock, suppliers, waste |
| `staff` | invitations, assignments, transfers, loans, shifts |
| `reports` | sales reports, daily close |
