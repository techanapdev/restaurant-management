# App modules

UI and server code per feature. Layout and rules: [docs/standards.md](../../../../docs/standards.md). Business rules belong in `@rm/restaurant` (or
`@rm/platform` for cross-vertical concerns); modules here only load data,
call those rules, and render.

| Module | Scope |
|---|---|
| `dashboards` | platform admin, owner (brand), branch manager — built |
| `search` | the search box in the top bar (⌘K on Apple devices, Ctrl+K elsewhere): a shop's working screens, the pages in its side menu (`lib/shop-pages.ts`, the same list the menu shows) with other words people type for them, and its dishes for people who edit the menu (opens `/t/<id>/menu/items?item=<id>`); also the user's other shops and branches. The list comes from `GET /api/v1/tenants/<id>/search` when the box opens and is filtered in the browser by `@rm/platform/search` — built |
| `app-shell` | the installed app (PWA): registers `public/sw.js`, the install button and guide, and the "new version" notice; `public/offline.html` is what other pages show without a connection — built |
| `pos` | PWA cashier: order entry, offline outbox (IndexedDB), direct ticket printing — built |
| `tables` | floor plan, table sessions, merge/move, buffet timers |
| `qr-order` | customer self-order by table QR / LIFF |
| `kitchen` | station screens over Supabase Realtime — built |
| `orders` | order sync API for staff devices — built |
| `floor` | floor plan: seat, add / move / remove a table, merge, split, close (buttons, or drag a table onto another); to-scale layout editor with drag and drop, built-in fixtures and the shop's own assets — built |
| `qr-order` | customer self-ordering from a table QR (public) — built |
| `table-qr` | which ordering QR a branch uses (`/t/<id>/b/<branch>/qr`): permanent table stickers, printed in bulk, or a new code per visit shown or printed from the floor plan; the first sticker order of a visit can wait for staff, who take it on the floor plan, POS or checkout (`qr_order_requests`, not an order until then) — built |
| `preorder` | ordering ahead from the shop's own link (`/order/<branch>`, settings at `/t/<id>/b/<branch>/preorders`): dishes, a time and pickup or the shop's own delivery; customer link to follow or cancel; staff take, schedule or refuse it from the POS and floor screens, and it becomes an ordinary order when the kitchen should start — built |
| `feedback` | rating a meal after paying: a private code per paid bill (`/r/<token>`) on the receipt or shown at checkout, one answer within 7 days and no contact details; scores per day and comments per branch (`/t/<id>/b/<branch>/feedback`), off until the branch turns it on — built |
| `forecast` | what to expect on one of the next 7 days and the prep list (`/t/<id>/b/<branch>/forecast`): the average of the same weekday, no AI, with how far it was off lately; ingredients to buy with the stock add-on; print for the kitchen or CSV — built |
| `connections` | other systems (`/t/<id>/connections`, owner only): read-only API keys (`/api/v1/open/*`: shop, menu, closed bills; no customer data), and signed webhooks for paid and cancelled bills and closed days, with retries and history; sending is in `lib/webhooks`; the same keys open `/api/mcp`, an MCP server (`server/mcp-server.ts`; changes to the shop in `server/mcp-changes.ts`: proposed first, big ones approved by the owner, undone within 7 days, rules in `propose_ai_change`) that AI apps also reach by signing in (`server/oauth-service.ts`, consent page `/oauth/authorize`) whose eating habits come from `dish-traits.ts` in `@rm/restaurant`, a new shop's start (`server/mcp-setup.ts`: ideas in `shop-ideas.ts`, tables laid out by `table-layout.ts`, approved as one change), returning customers, groups and menu performance from `server/mcp-insight.ts` (counts only, never a group under five; comparing with other shops stays closed until `market_terms` has terms) — built |
| `pickup` | counter pickup, per branch (`/t/<id>/b/<branch>/pickup`): a daily queue number for orders without a table, called when the kitchen finishes the last dish or by hand (kitchen screen, POS), and a public screen with numbers only (`/queue/<token>`) — built |
| `checkout` | bills, split/merge, discounts, payments, receipts, scanning a member's QR, credit notes — built |
| `billing` | split/merge bills, payments, cashier confirmation, tax invoices |
| `buffet` | packages (weekday/weekend, rules, included dishes), branch prices — built |
| `discounts` | preset discount buttons and the points program (brand settings) — built |
| `printing` | print bridges, station and receipt printers, print queue, backup printers, alerts on POS / checkout / kitchen when a slip does not print, reprint — built (the bridge itself is `apps/print-bridge`) |
| `pos-access` | PIN staff, registered branch devices, PIN sign-in screen — built |
| `menu` | menu items and prices per channel (dine-in / takeaway / delivery) — built; option groups (modifiers) editor — built; menu photos (upload, replace, remove; shown in POS and QR) — built; many dishes changed at once, and parts of the menu sold only at certain times (`/t/<id>/menu/times`) — built; branch override editor |
| `access` | shop creation by the setup team (also from drafts of accepted requests), invitation links, owner consent and setup-access renewal — built |
| `shop` | readiness checklist, opening the shop, branch payout details — built |
| `help` | help centre (`/help`, linked from the account menu): what each screen is for and how to use it, one article per task with who may do it and where it is (`content.ts`, written from the screens; shape and search in `@rm/platform/help`) — built |
| `notifications` | in-app notifications (bell, list, mark read) — built |
| `profile` | the signed-in user's name and photo — built |
| `members` | customers (LINE login verified server-side, LINE picture), phone lookup at checkout, points balances and corrections — built |
| `stock` | add-on: the brand's ingredients and recipes with cost per dish (`/t/<id>/menu/ingredients`); per-branch stock that goes down as dishes sell, receiving, waste, counting, low-stock alerts, marking dishes sold out (`/t/<id>/b/<branch>/stock`) — built |
| `delivery-apps` | add-on: which apps a branch takes and their GP, sales per app (`/t/<id>/b/<branch>/delivery`); staff key the orders into POS with the app's number — built |
| `accounting` | add-on: a month's sales, VAT and payment methods per day and per bill as CSV for the accountant (`/t/<id>/b/<branch>/accounting`) — built |
| `staff` | invitations, assignments, transfers, loans, shifts |
| `reports` | per branch (`/t/<id>/b/<branch>/reports`): profit per dish from recipes (stock add-on), every order line as CSV — built |
| `staff-alerts` | on the day-close page: unusual cancels and discounts per person, drawers that do not add up, and the limits — built |
| `landing` | public landing page at `/`: features, screenshots, plans, FAQ, SEO — built |
| `signup` | self sign-up at `/signup`: account + 14-day trial shop (`start_trial`), email-confirmation callback, trial banner and `/t/<id>/plan` — built |
| `reservations` | table booking: public link `/book/<branch>` (customer picks day, time, party, zone; the system picks the smallest free table), customer link to view/cancel, staff phone bookings and seat / cancel / no-show from the floor screen, branch rules at `/t/<id>/b/<branch>/reservations`; no double booking (database exclusion constraint) — built |
| `promotions` | promotion codes, single-use coupons, member referrals (friend discount + reward coupon), owner page `/t/<id>/promotions` with usage report; applied at checkout — built |
| `line` | the shop's page inside LINE (LIFF) at `/liff/<id>`: join with consent, points and their history, a coupon wallet, swapping points, news, own bookings, "ชวนเพื่อน" cards through `shareTargetPicker`, claiming an invitation, news on/off; owner settings at `/t/<id>/line`; coupons sent as LINE messages from the promotions page — built, needs each shop's LINE channels ([setup](../../../../docs/line-setup.md)) |
| `member-area` | what a shop puts on its members' LINE page: rewards for points, and news, new dishes and perks, which can also go out on LINE or by email to members who agreed to that channel; managed in the promotions page, shown by `line` — built |
| `email-news` | the links in emails (confirm the address, stop) and the provider's bounce webhook; sending is in `lib/email` and `member-area` — built ([setup](../../../../docs/email-setup.md)) |
| `tiers` | member levels a shop names itself, by what a member paid in 12 months: points times so much, a birthday coupon, offers for a level and above, and a LINE menu per level — built |
| `line-reports` | daily close in LINE to the people and groups the owner links, a daily round-up with branches not closed yet, and the shop's bot answering in those chats — built ([setup](../../../../docs/line-setup.md)) |
| `subscription` | the shop paying us: a month or a year at a time by PromptPay or card (Omise, test mode only), automatic card renewal by a daily job, payment history, lock on new bills after an unpaid trial — built ([setup](../../../../docs/omise-setup.md)) |
| `leads` | landing contact form (PDPA consent, rate limit, honeypot); answered in `requests` — built |
| `contact` | how a shop reaches its partner or our team: channels, and sending a request — built |
| `requests` | the inbox for those requests and landing-page leads: status, who is on it; accepting a landing-page one drafts its shop — built |
| `plans` | packages set by platform admins at `/admin/plans`, one shop's own terms at `/admin/shops/<id>`, what a shop's plan leaves out (`NotInPlan`) — built |
| `finance` | platform admin: plan income, due and late payments, forecast, partner commission — built |
| `sold-out` | marking a dish sold out at one branch (today, or until brought back) from POS, kitchen and the branch menu — built |
| `history` | who cancelled or changed bills, items, payments, prices and roles, with before / after (`audit.read`) — built |
| `tax-info` | VAT registration, tax ID and each branch's tax address at `/t/<id>/tax` — built |
| `shifts` | a branch's week of shifts, clocking in and out by PIN on a registered device, corrections with a reason, wages, and labour as % of sales (`/t/<shop>/b/<branch>/shifts`); a person's own shifts and hours on `/me` — built |
| `status` | public status page `/status`, a branch's screens, print bridges and slips at `/t/<shop>/b/<branch>/status`, notices written at `/admin/status` — built |
| `offline-cash` | cash without internet: device snapshot, payment outbox, manager review of what does not match — built |
| `partners` | partners, their teams and invitation links (platform admins) — built |
| `partner-home` | a partner's first page: the shops it looks after, when each next pays it (written down by the partner; nothing is charged), and which need a call; every payment received, by month and shop, with cancelling and CSV — built |
| `imports` | moving a shop's data from its previous POS at `/setup/import/<shop>`: upload, match columns, preview, ask the owner, bring in, close; the owner approves on `/t/<shop>/support`. Files are read by `tools/migrator` (`migrate serve`), not here — built |
| `customer-view` | "มุมมองลูกค้า": the real QR ordering, member and booking pages in a phone-sized frame for owners and managers; reads through `STABLE` functions (read-only transaction), every change is refused before it leaves the page — built |
