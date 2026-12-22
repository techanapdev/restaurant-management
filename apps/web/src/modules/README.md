# App modules

UI and server code per feature. Layout and rules: [docs/standards.md](../../../../docs/standards.md). Business rules belong in `@rm/restaurant` (or
`@rm/platform` for cross-vertical concerns); modules here only load data,
call those rules, and render.

| Module | Scope |
|---|---|
| `dashboards` | platform admin, owner (brand), branch manager — built |
| `pos` | PWA cashier: order entry, offline outbox (IndexedDB), direct ticket printing — built |
| `tables` | floor plan, table sessions, merge/move, buffet timers |
| `qr-order` | customer self-order by table QR / LIFF |
| `kitchen` | station screens over Supabase Realtime — built |
| `orders` | order sync API for staff devices — built |
| `floor` | floor plan: seat, add table, merge, close, table QR codes; to-scale layout editor (areas, zones, fixtures) — built |
| `qr-order` | customer self-ordering from a table QR (public) — built |
| `checkout` | bills, split/merge, discounts, payments, receipts — built |
| `billing` | split/merge bills, payments, cashier confirmation, tax invoices |
| `buffet` | packages (weekday/weekend, rules, included dishes), branch prices — built |
| `discounts` | preset discount buttons and the points program (brand settings) — built |
| `printing` | print bridges, station and receipt printers, print queue — built (the bridge itself is `apps/print-bridge`) |
| `pos-access` | PIN staff, registered branch devices, PIN sign-in screen — built |
| `menu` | menu items and prices per channel (dine-in / takeaway / delivery) — built; option groups (modifiers) editor — built; menu photos (upload, replace, remove; shown in POS and QR) — built; branch override editor |
| `access` | shop creation by the setup team, invitation links, owner consent and setup-access renewal — built |
| `shop` | readiness checklist, opening the shop, branch payout details — built |
| `notifications` | in-app notifications (bell, list, mark read) — built |
| `profile` | the signed-in user's name and photo — built |
| `members` | customers (LINE login verified server-side, LINE picture), phone lookup at checkout, points balances and corrections — built |
| `stock` | recipes, per-branch stock, suppliers, waste |
| `staff` | invitations, assignments, transfers, loans, shifts |
| `reports` | sales reports, daily close |
| `landing` | public landing page at `/`: features, screenshots, plans, FAQ, SEO — built |
| `signup` | self sign-up at `/signup`: account + 14-day trial shop (`start_trial`), email-confirmation callback, trial banner and `/t/<id>/plan` — built (no online payment yet) |
| `leads` | landing contact form (PDPA consent, rate limit, honeypot), admin lead list at `/admin/leads` — built |
