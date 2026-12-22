# Agent notes

- Monorepo: pnpm workspaces + Turborepo. App in `apps/web` (Next.js 16; read
  `apps/web/node_modules/next/dist/docs/` before writing Next.js code — APIs differ from older versions).
- Authorization is enforced by RLS in `supabase/migrations`. Any new tenant table needs `tenant_id`,
  composite FKs to `branches (id, tenant_id)` where branch-scoped, RLS policies using `app.my_*_ids()`,
  and a pgTAP test in `supabase/tests/database`.
- Never edit an applied migration once it's on `main`; add a new one. Run `pnpm db:types` after.
- Keep `packages/platform/src/rbac/catalogue.ts` in sync with the RBAC catalogue migration (a test checks).
- Money in TS is integer satang (`@rm/restaurant` `Satang`); Postgres stores numeric(12,2) baht.
- Business rules go in `packages/restaurant` / `packages/platform` as pure functions with vitest tests.
- Local Supabase uses ports 553xx to avoid clashing with other local projects.
