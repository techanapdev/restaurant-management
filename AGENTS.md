# Agent notes

## Setting the project up for someone

For a fresh clone, or when asked to install, run or show the project. Many who ask are designers: do the steps
yourself, explain in plain words (Thai if they write Thai), and don't ask them to read code.

1. Check `node --version` (22+) and `docker info`. If one is missing or Docker is not running, say which, give the
   link (https://nodejs.org, https://www.docker.com/products/docker-desktop) and wait. Ask before installing
   anything on their computer. pnpm and the Supabase CLI are fetched by the script when they are missing.
2. From the repo root run `node tools/quickstart/start.mjs` in the background and leave it running. It installs
   packages, starts a local database with demo data, writes `apps/web/.env.local` and starts the site. The first run
   downloads a few GB. Running it again is safe.
3. It is up when the output says `Ready in`. Use the address it prints (port 3000, or the next free one) and check
   that `/login` answers 200.
4. Give them that address and [docs/start-here.md](docs/start-here.md): which demo account to use and where the
   screens are. They sign in themselves; the local demo password is on the first line of `supabase/seed.sql`.

If it stops, it prints why. Docker short of memory shows as an unhealthy container or pages that time out: give it
4 GB or more. `--reset` wipes the local database back to the demo data, so ask first. `--setup-only` does not start the site.

While setting up or looking around:

- Change no project files. For a design change, make a branch and a pull request; never push to `main`, which
  deploys the demo site. Look and components: [docs/design-system.md](docs/design-system.md),
  `apps/web/src/components/ui`, `apps/web/src/app/globals.css`.
- Never commit `.env.local`, `.demo/`, keys or passwords, and don't repeat them in chat, docs or Figma: this repo is public.
- Work only against the local database. Don't run `supabase link`, `supabase db push` or anything else against a hosted project.

## Working on the code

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
