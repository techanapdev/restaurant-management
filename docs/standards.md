# Coding standards

Goals, in order: **secure, reliable, readable, easy to change.**

## 1. Layers

```
packages/restaurant, packages/platform   Domain rules: pure functions, no I/O, unit-tested.
supabase/migrations                      Data + authorization (RLS). The last line of defence.
apps/web/src/modules/<feature>/server    Services: the only code that talks to the database.
apps/web/src/app/api/v1/**/route.ts      HTTP API: thin adapters over services.
apps/web/src/modules/<feature>/hooks     Client state and side effects.
apps/web/src/modules/<feature>/ui        Presentational components for the feature.
apps/web/src/components/ui               Reusable, feature-agnostic UI primitives.
apps/web/src/app/**/page.tsx             Routing + composition only.
```

Dependencies point down this list only. UI never imports a service; services never
import UI; packages never import the app.

## 2. Feature module layout

```
src/modules/<feature>/
  schema.ts        zod schemas + types for the feature's API contract (shared by route and client)
  api-client.ts    typed calls to this feature's endpoints (client side)
  server/*.ts      services ("server-only"), called by route handlers and Server Components
  hooks/use-*.ts   client logic: state, effects, calling api-client. No JSX.
  ui/*.tsx         presentational: props in, callbacks out. No fetching, no business rules.
  <feature>-screen.tsx   container: wires hooks to ui. The only client file that knows both.
```

## 3. API layer (`/api/v1`)

- Every handler is built with `route()` from `src/lib/api/route.ts`. It authenticates,
  checks same-origin for writes, enforces JSON + a body size limit, validates
  params/query/body with zod, maps errors, and sets `Cache-Control: no-store` + `X-Request-Id`.
- Customer-facing endpoints without a login (QR ordering) use `publicRoute()`: same pipeline
  minus the sign-in check. They may only call database functions that are granted to `anon`
  and check everything themselves (secret token, open table, prices, rate limits).
- Database functions raise `P0001` for business rules (→ 422) and `PT404` for "not found"
  (→ 404). Avoid `P0002`: PostgREST turns it into a bare 500.
- Response envelope: `{ "data": ... }` on success, `{ "error": { code, message, requestId, issues? } }` on failure.
- Status codes: 400 validation, 401 signed out, 403 not allowed, 404 not found, 409 conflict,
  422 business rule, 500 unexpected (generic message; details only in server logs).
- Handlers are a few lines: parse → call a service → return. No SQL, no business rules.
- Server Components call services directly (no HTTP hop); client code calls the API.
- Version in the path (`/v1`). A breaking change gets `/v2`; never change a v1 contract in place.

## 4. Security

- Authorization lives in Postgres (RLS + `SECURITY DEFINER` functions with explicit checks).
  TypeScript permission checks are for showing/hiding UI only.
- Shared building blocks: `src/hooks/use-live-query.ts` (load + Realtime + polling),
  `use-action-runner.ts` (one change at a time, errors, reload), `use-idempotency-key.ts`
  (same id for a retried write), `src/lib/api/access.ts` (`assertBranchAccess`), `src/lib/print.ts`.
- Money writes (orders, bills, payments) go only through database functions that recompute
  amounts server-side; clients have no INSERT/UPDATE on those tables. Every money write carries a
  client-generated id so retries are no-ops. Modules never import another module's
  `server/` or `ui/` internals; shared pieces move to `lib/`, `hooks/` or `components/ui`.
- Services use the request-scoped Supabase client (acts as the user). The service-role
  client (`src/lib/supabase/admin.ts`, `SUPABASE_SECRET_KEY`) is only for writes that follow
  a verification done outside Supabase Auth, and every use is listed here:
  `modules/members/server/line-login.ts` and `modules/line/server/member-service.ts` (after LINE has
  verified the customer's ID token, `lib/line/api.ts`).
  `modules/line/server/coupon-service.ts` (reads the shop's LINE token and records results, only after
  `take_line_coupons` ran as the signed-in user, which checks `promo.manage`).
  `modules/member-area/server/member-area-service.ts` (the same for news messages, after `take_line_post`).
  `modules/member-area/server/post-email-service.ts` (reads the addresses of the emails just taken and records results, only
  after `take_email_post`), `lib/email/consent.ts` (after LINE verified the member) and
  `modules/email-news/server/email-news-service.ts` (whoever holds a link from an email, or a webhook with a valid signature).
  `modules/tiers/server/line-menu-service.ts` (the shop's LINE token for rich menus, only after
  `can_manage_promotions` said yes to the signed-in user) and `lib/line/menus.ts` (which menu a member is due;
  after a bill change, a verified LINE visit, or the daily job).
  `modules/line-reports/server/{report,bot}-service.ts` and `lib/line/shop.ts` (the LINE token, and
  what a linked chat may see; after a day close, a webhook signed with the shop's secret, or the job).
  `modules/subscription/server/subscription-service.ts` (records a plan payment after reading the
  charge back from Omise; started only by `start_subscription_payment` as the owner, a signed webhook
  or the daily job with its secret).
  `modules/reservations/server/booking-service.ts` (the public booking page: functions that apply every
  rule, and the shop's name and pictures once `booking_availability` has accepted the branch).
  `modules/preorder/server/public-service.ts` (the public ordering link: functions that apply every rule).
  `modules/feedback/server/public-service.ts` (rating a meal from a receipt's code: functions that check the code).
  `modules/connections/server/open-api-service.ts` (other systems with an API key: functions that find its shop from the hash;
  `mcp-server.ts` beside it gives AI assistants the same through `openRpc`; `oauth-service.ts` trades their codes and
  tokens, kept only as hashes)
  and `lib/webhooks/send.ts` (messages to addresses the owner set, after a sale or the job).
  Any address from outside (a shop's webhook, an AI app's document) is called through `lib/webhooks/post-public.ts`, never `fetch`: it refuses our own network.
  `modules/imports/server/import-service.ts` (the daily clean-up of uploaded import files, started by the
  job with its secret; everything else there runs as the signed-in person).
  `lib/api/rate-limit.ts` (counts sign-in, PIN, QR and print-bridge requests in
  `public.rate_limit_hit`, which only the service role may call).
- Images: resized in the browser to WebP, shop logos to PNG, promotion pictures to JPEG (`lib/images/upload.ts`, limits in
  `@rm/platform/media`) and uploaded straight to Storage, where bucket policies check the
  owner folder (`<tenant>/<item>/…`, `<user>/…`). Tables store the storage path, never a
  URL; services turn paths into links (public bucket) or signed links (private bucket).
  Every upload gets a new file name; the replaced file is deleted. External images are
  accepted only from known hosts (LINE's CDN for customer pictures).
- Reports from delivery apps are read in the browser (`@rm/platform/sheets`) and never uploaded: only the chosen
  columns are sent, so customer names and phones in them stay on the shop's device.
- Import files (`shop-imports`, private) are the exception to images: CSV and Excel from a shop's previous POS,
  read only by `tools/migrator`, which treats them as hostile. The web server never opens them.
- People outside the shop (our staff, partners) reach its data only through a support grant
  the owner gave (consent on accepting the invitation, or later from the support page), at most 30 days each.
  Only the owner grants it; leaving the partner, or the partner's suspension, ends it.
  Platform staff may see the shop directory (names, branches) but not its data.
- Where money goes (branch payout details) is guarded by a trigger, not only by the API: after
  the shop opens only the owner may change it, and every change notifies the owners. Refusals
  meant for the user use SQLSTATE `PT403` (message shown); plain `42501` gets a generic text.
- Plans are configuration, not code: a shop's limit, price and features come from `app.branch_quota_of`,
  `app.plan_price` and `app.has_feature`, never from `plans` directly. `tenant_terms` holds what the shop agreed to
  until its next payment, plus its own deal.
- Never trust the device for money: prices, buffet inclusion and `placed_by` are decided by
  the database (`sync_orders`).
- Validate every input at the boundary (zod). Cap lengths and batch sizes.
- No secrets in client code or the repo. Only `NEXT_PUBLIC_*` values reach the browser.
- Errors returned to clients never include SQL, stack traces or other tenants' data.

## 5. Reliability

- Writes that can be retried are idempotent (client-generated UUIDv7 ids, `on conflict do nothing`).
- The POS keeps working offline: queued orders in IndexedDB, cached menu, service worker for the shell.
  The kitchen display keeps its last list and queues status changes (`modules/kitchen/lib/bump-queue.ts`).
  Ask `connection` / `useOnline` whether the server can be reached, not `navigator.onLine`: Wi-Fi can be up with no internet.
  The worker keeps only a branch's work screens on the device, never dashboards or customer lists.
- Retry only what can succeed later (network, 5xx, 429). A 4xx is set aside for a person to look at,
  never retried forever.
- Realtime is an optimisation: screens also poll, so a dropped socket can't freeze the kitchen.

## 6. Readability

- Name things by domain terms (order, bill, station, branch); Thai in UI copy, English in code.
- Small files with one job. Prefer plain functions over classes; no clever abstractions.
- Money in TS is integer satang (`Satang`); convert at the API boundary only.
- Comments say *why*, not *what*. Every module has a short header comment or README.

## 6a. Tablets and touch

Staff use iPads as POS, floor and kitchen screens; customers use phones for QR.

- Check every staff screen at 1024×768 (landscape) and 768×1024 (portrait); QR also at 390 wide.
- Two-pane screens (POS, floor, checkout) go side by side from `md` (portrait iPad) or `lg`; below
  that the second pane scrolls in its own area (`grid-rows-[minmax(0,1fr)_auto]`), never off-screen.
- Grids inside a pane size by the pane (`@container`, `@xl:`), not by the window.
- Touch targets are at least 44 px on touch screens: shared `Button`/`Stepper` grow with
  `pointer-coarse:`; use the same variant for custom controls. Don't rely on hover.

## 6b. Look and feedback

One visual language, from `src/app/globals.css` (tokens) and `src/components/ui`:

- Read [design-system.md](design-system.md) before styling anything: one green accent, plain
  greys, nearly square corners, rules instead of cards. Status colours (emerald, amber, red,
  sky) mean status only. No gradients, no emoji or text glyphs as icons: use `<Icon>`.
- Page tops use `PageHeader`; sections use `Panel`; numbers use
  `StatRow` + `Stat`; switching views uses `Tabs`.
- Feedback has one home per kind:
  - a transient result ("saved", "sent to kitchen") → `useToast().success/info/error`;
  - a form or load error the user must act on → inline `ErrorNotice`;
  - anything destructive or hard to undo → `await useConfirm()({ tone: "danger", ... })`,
    never `window.confirm`;
  - nothing yet → `EmptyState` with an icon and the next step.
- Inputs: `Field` + `Input`/`Select`/`Textarea`. Selects stay native (the iPad picker is
  the best one); row and account actions go in `DropdownMenu`; instant on/off is `Switch`.
- Charts live in `src/components/charts` (SVG, no library): `AreaChart` for a value over
  time, `ColumnChart` per hour/category, `BarList` for rankings, `SegmentedBar` for parts
  of a whole, `Sparkline` in a stat. Each has a hover/keyboard readout and a table view.
  Server Components pass `unit`, not a formatter function.

## 7. Tests (definition of done)

- Domain rule → vitest in the package.
- Table, policy or SQL function → pgTAP in `supabase/tests/database`.
- While working, run the tests for what you changed, plus typecheck and lint. CI runs the full suite on every push.
