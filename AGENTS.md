# Agent notes

**Read [docs/standards.md](docs/standards.md) first**: layers, module layout, API rules, security and testing.

- Monorepo: pnpm workspaces + Turborepo. App in `apps/web` (Next.js 16; read
  `apps/web/node_modules/next/dist/docs/` before writing Next.js code — APIs differ from older versions).
- Authorization is enforced by RLS in `supabase/migrations`. Any new tenant table needs `tenant_id`,
  composite FKs to `branches (id, tenant_id)` where branch-scoped, RLS policies using `app.my_*_ids()`,
  and a pgTAP test in `supabase/tests/database`.
- Never edit an applied migration once it's on `main`; add a new one. Run `pnpm db:types` after.
- Keep `packages/platform/src/rbac/catalogue.ts` in sync with the RBAC catalogue migration (a test checks).
- Money in TS is integer satang (`@rm/restaurant` `Satang`); Postgres stores numeric(12,2) baht.
- Business rules go in `packages/restaurant` / `packages/platform` as pure functions with vitest tests.
- Local Supabase uses ports 553xx to avoid clashing with other local projects. Start it with `pnpm db:start`:
  it runs the Postgres in `supabase/postgres-version` (CI too), newer than the CLI's default.
- New HTTP endpoints: `apps/web/src/app/api/v1/**/route.ts` built with `route()` from `src/lib/api/route.ts`,
  calling a service in `src/modules/<feature>/server`. Client code calls them through the module's `api-client.ts`.
- Orders, table sessions, bills and payments are written only through SECURITY DEFINER functions;
  clients have no direct writes on those tables. Bill totals mirror `computeBill` (pgTAP checks parity).
- `tools/migrator` (Go) imports a shop's data from its previous POS through `migration.apply_run`
  as the `migrator` role; see its README. Keep `apply_entity` joins on plain ids (no `ref_id()` in joins).
- Locally, test only what a change touches (its vitest and pgTAP files, plus typecheck and lint); CI runs the full suite.
  Run everything locally only when a change cuts across modules or shared database rules.
