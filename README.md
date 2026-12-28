# Restaurant Management (multi-tenant POC)

A multi-tenant restaurant management system: POS, tables, QR self-order, kitchen
stations, bills, stock, staff and dashboards. It sits on a shared platform layer
(tenancy, RBAC, billing, booking, LINE OA, notifications, membership) that a
future salon app will reuse.

Coding standards: [docs/standards.md](docs/standards.md). Architecture decisions: [architecture doc](https://claude.ai/artifact/FQQtBd3yZz5w9xa1YUHtyo) · summary in [docs/architecture.md](docs/architecture.md).

## Layout

```
apps/web                 Next.js 16 (App Router): dashboards, offline POS (PWA), kitchen display
apps/print-bridge        Small Node program for a computer in the shop: prints jobs on LAN ESC/POS printers
  src/app/api/v1         HTTP API (thin route handlers)
  src/modules/*          Per feature: schema, server services, hooks, ui, screen (see docs/standards.md)
  src/components/ui      Reusable UI primitives
packages/platform        Shared platform modules (no restaurant imports)
packages/restaurant      Pure restaurant domain logic: money, bills, split, buffet, kitchen routing,
                         offline queue. No framework imports, so heavy endpoints can move to route.go/Go.
packages/db              Generated Supabase types
supabase/migrations      Schema + RLS (source of truth for authorization)
supabase/tests/database  pgTAP tests for RLS/RBAC
```

## Getting started

New here, or a designer who wants to look around? [docs/start-here.md](docs/start-here.md) (Thai). With Node 22+
and Docker running, one command installs everything and opens the site with demo data:

```bash
node tools/quickstart/start.mjs
```

By hand: Node 22+, pnpm 10, Docker, and the Supabase CLI.

```bash
pnpm install
pnpm db:start            # local Postgres/Auth on ports 553xx (see supabase/config.toml)
supabase db reset         # migrations + seed
cp apps/web/.env.example apps/web/.env.local   # paste the publishable key from `supabase status`
pnpm dev                  # http://localhost:3000
pnpm preview              # production build on http://localhost:3100, in its own folder
```

Demo logins come from `supabase/seed.sql` (password is in that file):
`admin@demo.local` (platform), `owner@demo.local` (brand), `manager@demo.local` and `cashier@demo.local` (Siam branch).
Every test account, customers included, and how to open the LINE member page locally: [docs/test-accounts.md](docs/test-accounts.md).

## Device screens

- POS: `/t/<tenant>/b/<branch>/pos`. Works offline: orders queue in IndexedDB and upload when the
  connection returns; kitchen tickets print straight from the POS (run Chrome with `--kiosk-printing`
  to skip the print dialog).
- Floor plan: `/t/<tenant>/b/<branch>/floor`. Seat a party at one or more tables (optionally a
  buffet package), add tables, merge parties, show/print the table's ordering QR, close the table.
- Setting up a new shop: our staff or a partner member signs in (`setup@demo.local` in the seed)
  and lands on `/setup`. Creating a shop makes its first branch and an owner invitation link
  (`/invite/<token>`, 14 days; no email is sent yet, so copy the link to the owner). The owner signs
  up or in with the invited email and may tick consent: the person who created the shop then
  works in it as brand manager for 30 days. The owner renews or revokes that on
  `/t/<tenant>/support`. Partners can no longer grant themselves access.
- Shop-type templates (`shop_templates`): cafe, made-to-order, shabu/buffet, other. Creating a
  shop lays down its menu categories, kitchen stations, bill policy (VAT, service charge, who
  pays first per channel, QR on/off) and, for shabu, a buffet package left off until priced.
  The POS follows the branch's `payTiming`: in a cafe an eat-in order taken at the counter is
  paid first ("ส่งและชำระเงิน"). Any order without a table gets its own counter party.
- Opening the shop and payout: `/t/<tenant>/payout`. The setup team fills in each branch's
  PromptPay / bank account; the page lists what is still missing (tax details, payout per
  branch, a priced menu, priced buffet packages) and the owner presses "เปิดร้าน". After that
  only the owner can change payout details (a trigger guards `branches.settings.payment` on
  every write path), and every change notifies the owners (bell in the header, `/notifications`;
  digits masked). No LINE/email delivery yet.
- PIN sign-in for staff without email: the branch manager registers each shared device (iPad,
  POS terminal) on `/t/<tenant>/b/<branch>/pos-access` (`staff.manage` / `branch.settings`) and
  adds PIN staff (name, role, 6-digit PIN). On that device `/pos-login` lists the branch's PIN
  staff: tap a name, type the PIN. The device holds a random secret in an httpOnly cookie (the
  database keeps its SHA-256); PINs are bcrypt-hashed; 5 wrong PINs lock the person for 5
  minutes. A PIN opens a normal session for an internal account, so RLS applies as usual.
  "สลับผู้ใช้" on the POS signs out back to the PIN screen. Demo: น้องมิว, PIN in `seed.sql`.
- Menu and prices: `/t/<tenant>/menu/items` (`menu.write`): items, categories, kitchen station,
  on/off sale, and three prices: dine-in (the base), takeaway and delivery (empty = same as
  dine-in). Branch overrides (`menu_item_branch_overrides`) can change any of the three. The
  database prices every order line for its channel (`app.channel_price`, mirrored by
  `priceFor` in `@rm/restaurant`); the POS re-prices the cart when the channel switches between
  ทานที่ร้าน / กลับบ้าน / เดลิเวอรี. QR and LINE pay the dine-in price. A box fee is an ordinary
  menu item ("ค่ากล่อง").
- Many dishes at once: "แก้หลายเมนู" on the same page calls `bulk_edit_menu` (all or none; refused when a
  dish changed since it was loaded). Menus by time of day: `/t/<tenant>/menu/times`; a dish's own times replace
  its category's. The table QR and pre-orders enforce them in the database (15 minutes' grace at the table);
  the POS only marks the dish, so orders taken offline are never refused for the hour.
- Buffet: packages on `/t/<tenant>/menu/buffets` (`menu.write`): adult/child prices for weekdays
  and Sat-Sun (branch time zone, by when the party sat down), time limit, included dishes, and
  rules: dishes per round for QR, overtime fee, leftover fee per started 100 g. Each branch can
  set its own prices (`/t/<tenant>/b/<branch>/buffet-prices`, `branch.settings`; empty = the
  brand's). Customers ordering by QR see how many buffet dishes are left this round and the
  database refuses more (`qr_place_order`); staff ordering from the POS are not limited — that is
  the staff override. At checkout the cashier enters the weight of leftovers and the charge is
  added to the bill (`set_leftover`).
- Menu options (modifiers): `/t/<tenant>/menu/modifiers` (`menu.write`). Reusable groups (e.g.
  sweetness, spice, toppings) with min/max choices and priced options, linked to menu items. The
  POS and QR menus ask for the choices before adding; devices send only option ids and the
  database checks them and prices the line (menu price + add-ons). The stored item name carries
  the choices, so kitchen screens, tickets, bills and receipts show them.
- Menu photos: in the dish's own form at `/t/<tenant>/menu/items` (`menu.write`). Photos are resized in the browser to WebP
  (≤1200px) and uploaded to the public `menu-images` bucket; shown in the POS and QR menus.
- My profile: `/me`. Name and photo (≤512px, private `avatars` bucket, signed links for
  colleagues); shown in the header.
- Customers: `/t/<tenant>/members` (`member.read`). Customers come in through the shop's LINE
  (LIFF) login: `POST /api/v1/tenants/:id/line-login` verifies the ID token with LINE for the
  tenant's `line_login_channel_id`, then records the name and LINE picture link. Needs
  `SUPABASE_SECRET_KEY` on the server (see `.env.example`).
- Floor plan editor: `/t/<tenant>/b/<branch>/floor/layout` ("จัดผัง", needs `table.manage`).
  Draw each area (floor, terrace) to scale in cm; place tables (rect / round / booth, any rotation),
  coloured zones and fixtures (walls, doors, kitchen, bar, counter, ...). Drag to move, corner handle
  to resize; arrows nudge 10 cm, R rotates, ⌘Z undo, ⌘D duplicate. Saving sends the version it
  started from (someone else saved first → 409, reload). A table's zone is derived from where it
  stands. The floor plan shows the drawing with live table status; unplaced tables stay listed.
- Which QR a branch uses is set at `/t/<id>/b/<branch>/qr`: table stickers (default) or a new code per visit.
  Printing visit codes needs a print bridge built from this version or later.
- Customer QR ordering: `/q/<token>`. No login; ordering works only while staff have the
  table open, prices come from the server, and orders are rate limited per table.
- Takeaway: on the POS, "ส่งและชำระเงิน" sends the order and opens checkout; "ส่ง (จ่ายทีหลัง)"
  leaves it in the floor plan's "หน้าร้าน · รอชำระ" strip (also where orders taken offline end up).
  Each takeaway / delivery order without a table gets its own counter party on the server.
- Full tax invoices (ใบกำกับภาษีเต็มรูป): on a paid bill, "ใบกำกับภาษี" asks for the buyer's name,
  tax id (check digit verified), branch and address. Numbers run without gaps per branch and month
  (`TI-<branch>-YYMM-00001`); one invoice per bill, reprints show the same one. Needs the tenant's
  `vat_registered`, `tax_id` (and `legal_name`) and the branch's `settings.tax.address`.
- Customer view: `/t/<tenant>/b/<branch>/customer-view` (`branch.settings`). The real ordering,
  member and booking pages in a phone-sized frame. Nothing pressed there is sent.
- Who pays for the plan: `tenants.managed_by`. `platform`: the owner pays us and sees the plan page.
  `partner`: the partner bills the shop, so its owner sees no plans or prices, cannot pay us and is
  never locked. Handing the shop over to us (`take_over_tenant`) switches it.
- Contact buttons on the plan page: LINE, phone and email from `contact_channels`, plus "contact me back", which
  puts a request in the partner's inbox (or ours). Partner members fill theirs in on `/setup`, platform
  admins fill ours in on `/admin`; a channel left empty has no button.
- Bills and orders from earlier days: owners and managers only (RLS, `app.my_history_since()`). Cashiers, waiters and the
  kitchen see today's (or the last 12 hours, for shops open past midnight) and anything still open. Managers pick a day
  in the day-close page to reprint or issue a tax invoice.
- Alerts about staff: triggers count a person's cancelled dishes and hand-given discounts per day, and check each closed
  drawer, against the branch's limits (`branches.settings.watch`). Owners and managers are notified once per person, day
  and kind (`staff_alerts`), never the person it is about, and again if it grows after being checked.
- Requests: `/requests` lists landing-page leads and shops asking to be contacted (`sales_leads`), 20 a page, searched
  in the database. Platform admins see all, partners their own shops'. The shop sees the status on its plan page. A
  landing-page request opens a shop with the form filled in from what the customer typed.
- Platform income: `/admin/finance` (admins): recurring income, payments due, late shops, a six-month forecast and
  partner commission. Payments run on Omise test keys only for now.
- Sales summaries (branch and shop dashboards) need `report.read`: branch managers and up. Cashiers land on the
  POS, waiters on the floor plan and the kitchen on its screen (`workScreen` in `packages/platform/src/rbac`).
- How long a sign-in lasts (`packages/platform/src/session`): branch managers and up 30 days from the
  last use; cashiers, waiters, kitchen and every PIN sign-in 16 hours from signing in.
- Checkout: `/t/<tenant>/b/<branch>/checkout/<session>` (from the floor plan's "เช็กบิล"). Bill the
  party (items, buffet per head, overtime), split evenly or by item, merge bills back, discount
  (managers, with a reason), take cash / card / PromptPay QR / transfer, confirm transfers, print a
  receipt. The table closes itself when the last bill is paid.
- Discounts and points: `/t/<tenant>/discounts`.
  - Preset buttons (`promo.manage`): percent or baht. Cashiers (`bill.settle`) apply them at
    checkout; free-form amounts stay with managers (`order.void`). A percent preset is
    recomputed whenever the bill's lines change.
  - Points program (`member.manage`): baht per point, value of a point, minimum redemption.
  - Or scans the QR on the member's LINE page ("สแกน QR ลูกค้า"; camera, USB/Bluetooth scanner or 8 typed
    digits). It works once, for 2 minutes, and can carry a coupon (`scan_member_code`).
  - At checkout the cashier finds a member by phone (`0812345678`, `081-234-5678` and
    `+66 81 234 5678` are the same) or adds one with a name, and can use points as a discount.
  - Points move only when the bill is paid, in the same transaction: redeemed points are taken
    and earned ones (on the net total, whole points) added, so a balance can't be spent twice.
    `points_ledger` records every change.
  - A bill with points applied can't be split or merged until the points are taken off.
  - Members (`/t/<tenant>/members`) show balances; `member.manage` can correct them with a reason.
  - No automatic promotions (by design).
- Printers: `/t/<tenant>/b/<branch>/printers` (`branch.settings`). Browsers and iPads can't reach
  LAN printers (port 9100), so a print bridge runs on any always-on computer in the shop (Node 22):
  `pnpm --filter @rm/print-bridge build`, copy `apps/print-bridge/dist/print-bridge.mjs` there, add a
  bridge on the page (its token is shown once, only a SHA-256 is stored) and run
  `node --env-file=print-bridge.env print-bridge.mjs`. It only makes outgoing HTTPS and WebSocket calls: the database tells it at once when a slip
  waits, and it also asks every 10 seconds (every 2 when it cannot listen, or a slip failed).
  - Each kitchen station: screen, printer or both, with the printer's IP and paper (80 or 58 mm).
    Every order (POS or QR) queues one ticket per printer station in the database, so QR orders
    print too; the POS stops printing tickets itself when a bridge does.
  - Receipt printer (80 or 58 mm): receipts and tax invoices from checkout go to it; without one
    they print on the cashier's device as before.
  - Jobs retry 8 times over about 2.5 minutes; the page shows the latest jobs and errors.
  - Thai is sent as TIS-620 with `ESC t 26` (Epson's Thai code page). Printers of other brands
    may number it differently: set `PRINTER_CODEPAGE` in `print-bridge.env` and use the test page.
  - The bridge only prints to private IPv4 addresses (192.168/16, 10/8, 172.16/12) unless
    `PRINTER_ALLOW_ANY=1`.
- Kitchen display: `/t/<tenant>/b/<branch>/kitchen?station=hot`. Live over Supabase Realtime, polls
  every 30 s as a fallback.

## API (v1)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/me/access` | caller's tenants, branches, roles, permissions |
| GET | `/api/v1/branches/:id/pos-config` | branch, billing policy, kitchen stations |
| GET | `/api/v1/branches/:id/menu` | available items with branch prices |
| GET | `/api/v1/branches/:id/kitchen-items?station=` | open kitchen work |
| POST | `/api/v1/orders/sync` | idempotent upload of queued orders |
| PATCH | `/api/v1/order-items/:id` | kitchen bump / void |
| GET | `/api/v1/branches/:id/floor` | tables, open parties, buffet packages, floor areas |
| POST | `/api/v1/shops` | Setup team creates a shop, first branch and owner invitation |
| GET | `/api/v1/invitations/:token` | Public: what an invitation is for |
| POST | `/api/v1/invitations/:token/accept` | Join; an owner may consent to the setup team (30 days) |
| GET | `/api/v1/tenants/:id/support-access` | Owner: who has had setup access |
| POST | `/api/v1/support-access/:id/renew` | Owner: another 30 days |
| DELETE | `/api/v1/support-access/:id` | End the access now |
| GET | `/api/v1/tenants/:id/readiness` | What is left before the shop can open |
| POST | `/api/v1/tenants/:id/open` | Owner opens the shop |
| PUT | `/api/v1/branches/:id/payout` | PromptPay / bank account (owner only once open) |
| GET | `/api/v1/me/notifications` | My notifications |
| POST | `/api/v1/me/notifications/read` | Mark them read |
| GET/POST | `/api/v1/tenants/:id/modifier-groups` | Option groups / create one |
| PUT/DELETE | `/api/v1/modifier-groups/:id` | Save a whole group / stop offering it |
| POST | `/api/v1/tenants/:id/menu-items/bulk` | Change many dishes at once |
| POST/PUT/DELETE | `/api/v1/tenants/:id/menu-times[/:timeId]` | When categories or dishes are sold |
| GET/POST | `/api/v1/tenants/:id/menu-items` | Brand menu with channel prices / add an item |
| PUT | `/api/v1/menu-items/:id` | Save an item (name, category, prices, station, on sale) |
| POST | `/api/v1/tenants/:id/menu-categories` | Add a category |
| GET/POST | `/api/v1/tenants/:id/buffet-packages` | Packages with items and branch prices / new package |
| PUT | `/api/v1/buffet-packages/:id` | Save prices, rules and included dishes |
| PUT | `/api/v1/branches/:id/buffet-packages/:pkg/prices` | A branch's own buffet prices (empty: the brand's) |
| PUT | `/api/v1/table-sessions/:id/leftover` | Weighed leftovers in grams (0 clears); rebuilds the bill |
| GET | `/api/v1/branches/:id/printing` | Printers, bridges and the latest print jobs |
| POST | `/api/v1/branches/:id/print-bridges` | Add a print bridge (returns its token once) |
| DELETE | `/api/v1/print-bridges/:id` | Revoke a print bridge |
| PUT | `/api/v1/kitchen-stations/:id/printer` | Station output (screen/printer/both) and printer address |
| PUT | `/api/v1/branches/:id/receipt-printer` | Receipt printer (null: print on the cashier's device) |
| POST | `/api/v1/branches/:id/print-test` | Test page on a station's printer or the receipt printer |
| POST | `/api/v1/bills/:id/print` | Queue a formatted receipt / tax invoice for the receipt printer |
| GET, PUT | `/api/v1/branches/:id/qr-settings` | Which ordering QR the branch uses, and its table stickers |
| GET | `/api/v1/branches/:id/qr-orders` | QR orders waiting for staff |
| POST | `/api/v1/qr-orders/:id` | Take or refuse a waiting QR order |
| GET, POST | `/api/v1/table-sessions/:id/qr` | The visit's code; POST replaces it |
| POST | `/api/v1/table-sessions/:id/qr/print` | Print the visit's code on the receipt printer |
| GET | `/api/v1/branches/:id/pickup` | Open pickup queue numbers and the last few handed over |
| GET, POST | `/api/v1/pickup/:orderId` | An order's queue number / call it or hand the order over |
| PUT, POST | `/api/v1/branches/:id/pickup-settings` | Queue numbers on or off / a new link for the customer screen |
| GET | `/api/v1/branches/:id/preorders` | Orders ahead not handed over yet |
| POST | `/api/v1/preorders/:id` | Take an order ahead, send it to the kitchen, or refuse it |
| PUT | `/api/v1/branches/:id/preorder-settings` | How the branch takes orders ahead |
| PUT | `/api/v1/branches/:id/feedback` | Ask customers to rate their meal, or stop |
| POST | `/api/v1/bills/:id/feedback-link` | A paid bill's rating code for the customer |
| POST | `/api/v1/tenants/:id/api-keys` | A read-only API key, shown once (owner) |
| DELETE | `/api/v1/api-keys/:id` | Revoke a key |
| POST | `/api/v1/tenants/:id/webhooks` | Tell an address about sales; its signing secret is shown once (owner) |
| PUT, DELETE | `/api/v1/shop-webhooks/:id` | Pause or go on / remove |
| POST | `/api/v1/shop-webhooks/:id/test` | Send a trial message |
| POST | `/api/v1/webhook-deliveries/:id/resend` | Send a failed message again |
| POST | `/api/v1/print-bridge/claim` | Bridge (Bearer token): take waiting jobs |
| POST | `/api/v1/print-bridge/channel` | Bridge: where it listens for new slips |
| POST | `/api/v1/print-bridge/jobs/:id` | Bridge: report a job printed or failed |
| PUT | `/api/v1/bills/:id/preset` | Apply a preset discount (null removes it) |
| PUT | `/api/v1/bills/:id/member` | Member on the bill (null detaches; points come off) |
| PUT | `/api/v1/bills/:id/points` | Points to use on the bill (0 removes them) |
| POST | `/api/v1/tenants/:id/members/lookup` | Find a member by phone (body), or add one with a name |
| POST | `/api/v1/customers/:id/points` | Correct a member's points with a reason |
| POST | `/api/v1/tenants/:id/discount-presets` | New preset button |
| PUT/DELETE | `/api/v1/discount-presets/:id` | Edit, hide or delete a preset |
| PUT | `/api/v1/tenants/:id/loyalty` | Points program settings |
| GET | `/api/v1/branches/:id/pos-access` | PIN staff and registered devices |
| POST | `/api/v1/branches/:id/pos-devices` | Register the calling device (sets its cookie) |
| DELETE | `/api/v1/pos-devices/:id` | Revoke a device |
| POST | `/api/v1/branches/:id/pin-staff` | Add PIN staff |
| PUT/DELETE | `/api/v1/pin-staff/:userId[/pin]` | New PIN (unlocks) / remove |
| POST | `/api/v1/pos-login` | PIN sign-in (public; registered device only) |
| PUT/DELETE | `/api/v1/menu-items/:id/image` | Attach an uploaded menu photo / remove it |
| GET/PATCH | `/api/v1/me` | My profile / change my display name |
| PUT/DELETE | `/api/v1/me/avatar` | Attach my uploaded photo / remove it |
| POST | `/api/v1/tenants/:id/line-login` | Public: LIFF login, verified with LINE, records the customer |
| POST | `/api/v1/branches/:id/floor-areas` | Add an area to the floor plan |
| PUT/DELETE | `/api/v1/floor-areas/:id` | Save an area's whole drawing (with version) / delete it |
| POST | `/api/v1/branches/:id/table-sessions` | seat a party |
| PATCH | `/api/v1/table-sessions/:id` | guest counts |
| POST | `/api/v1/table-sessions/:id/tables` | add a table to the party |
| POST | `/api/v1/table-sessions/:id/merge` | merge another party in |
| PATCH/DELETE | `/api/v1/table-sessions/:id/tables/:tableId` | swap a party's table for a free one / take it away |
| GET | `/api/v1/table-sessions/:id/orders` | the party's orders (to choose from when splitting) |
| POST | `/api/v1/table-sessions/:id/split` | part of the party becomes its own: tables, guests, whole orders |
| DELETE | `/api/v1/dining-tables/:id` | remove a table from the branch (not while seated or booked) |
| POST | `/api/v1/tenants/:id/floor-assets` | add the shop's own floor plan asset |
| PUT/DELETE | `/api/v1/floor-assets/:id` | change it / take it out of the list |
| GET | `/api/v1/branches/:id/customer-view/:part?tableId=` | a table's ordering page for owners and managers (`menu`, `orders`, `promo`); read only |
| POST | `/api/v1/table-sessions/:id/close` | free the tables |
| POST | `/api/v1/dining-tables/:id/rotate-qr` | new QR code (old stickers stop working) |
| GET | `/api/v1/table-sessions/:id/checkout` | the party's bills, lines, payments |
| POST | `/api/v1/table-sessions/:id/bills` | bill everything not yet billed |
| POST | `/api/v1/table-sessions/:id/reopen` | back to ordering (drops unpaid bills) |
| POST | `/api/v1/bills/:id/split` | split evenly into N bills |
| POST | `/api/v1/bills/:id/move` | move lines (or part of them) to a new bill |
| POST | `/api/v1/bills/:id/merge` | merge another unpaid bill back in |
| PUT | `/api/v1/bills/:id/discount` | discount with reason (managers) |
| GET/POST | `/api/v1/bills/:id/tax-invoice` | Read (reprint) / issue the full tax invoice |
| POST | `/api/v1/bills/:id/payments` | record a payment (idempotent by id); `received` confirms PromptPay or a transfer at once, and a slip number pays one bill only |
| POST | `/api/v1/payments/:id/confirm` | confirm / reject a transfer |
| GET | `/api/v1/branches/:id/menu-profit?from=&to=` | sales, recipe cost per dish (stock add-on) |
| GET | `/api/v1/branches/:id/order-lines?from=&to=` | every dish ordered, 31 days at most, 4,000 lines a page |
| GET, PUT | `/api/v1/branches/:id/staff-alerts` | unusual cancels, discounts and cash differences / when to alert |
| POST | `/api/v1/staff-alerts/:id/check` | someone looked into it (not the person it is about) |
| GET / POST | `/api/v1/branches/:id/shifts` | A week's plan and hours (`?week=` its Monday) / plan a shift (shift.manage) |
| PUT / DELETE | `/api/v1/branches/:id/shifts/:shiftId` | Change or remove a planned shift |
| POST | `/api/v1/branches/:id/shifts/copy` | Fill a week with the plan of the week before |
| POST / PUT | `/api/v1/branches/:id/time-entries[/:entryId]` | Add or correct someone's hours, with a reason (never your own) |
| POST | `/api/v1/branches/:id/time-entries/:entryId/void` | Take out hours clocked by mistake |
| PUT | `/api/v1/branches/:id/wages` | What someone is paid from a day on |
| GET | `/api/v1/branches/:id/labour` | Labour cost next to sales per day and person |
| POST | `/api/v1/pos-clock` | Clock in or out by PIN on a registered device |
| POST | `/api/v1/me/clock` | The same for the signed-in person |
| GET | `/api/v1/status` | public: each part of the system checked now, and open notices |
| POST / PUT | `/api/v1/system-notices[/:id]` | Platform admin: announce a problem or planned work, close it |
| POST | `/api/v1/branches/:id/screens` | A POS, floor or kitchen screen says it is connected |
| GET | `/api/v1/branches/:id/connection` | Screens, print bridges and slips waiting (branch.settings) |
| GET | `/api/v1/version` | public: the running build, so open screens can offer to reload |
| GET | `/api/v1/pickup-display/:token` | public: queue numbers for the customer screen |
| GET, POST | `/api/v1/preorder/:branchId` | public: menu and free times / order ahead |
| GET, DELETE | `/api/v1/preorder/r/:token` | public: a customer's order / cancel it |
| GET, POST | `/api/v1/feedback/:token` | public: the shop behind a receipt's rating code / rate the meal once |
| GET | `/api/v1/open/shop` | API key: the shop and its branches |
| GET | `/api/v1/open/menu` | API key: dishes, prices and branch differences |
| GET | `/api/v1/open/bills?since&until&branch_id&cursor&limit` | API key: closed bills with lines and payments |
| POST | `/api/mcp` | API key, or a token from signing in: the shop for AI assistants (Model Context Protocol): shop, menu, sales, top dishes, eating habits, promotions; when the owner allowed it, propose, apply and undo changes to prices, dishes and promotions |
| POST | `/api/v1/ai-changes/:id` | Approve, turn down or undo what an AI app asked to change (owner) |
| GET | `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource[/api/mcp]` | public: where AI apps sign in |
| POST | `/api/oauth/token` | public client with PKCE: trade a code or refresh token (form-encoded) |
| POST | `/api/v1/tenants/:tenantId/ai-apps` | owner: let an AI app in (from the consent page `/oauth/authorize`) |
| DELETE | `/api/v1/ai-apps/:appId` | owner: disconnect an AI app |
| GET | `/api/v1/jobs/webhooks` | scheduler, every minute: send webhooks that wait or are due for another try |
| GET | `/api/v1/qr/:token/menu` | public: menu for the table |
| GET/POST | `/api/v1/qr/:token/orders` | public: table's orders / place an order |

Responses: `{ "data": … }` or `{ "error": { code, message, requestId } }`.

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm test   # TS packages + app
supabase test db                           # RLS/RBAC pgTAP tests
pnpm db:types                              # regenerate packages/db types after a migration
```

## Deploy

`apps/web` deploys to Vercel in Singapore (`sin1`, see `apps/web/vercel.json`); set the
Vercel project's root directory to `apps/web`. The database is a Supabase project in Singapore.
