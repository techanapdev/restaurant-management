# Restaurant Management (multi-tenant POC)

A multi-tenant restaurant management system: POS, tables, QR self-order, kitchen
stations, bills, stock, staff and dashboards. It sits on a shared platform layer
(tenancy, RBAC, billing, booking, LINE OA, notifications, membership) that a
future salon app will reuse.

Architecture decisions: [architecture doc](https://claude.ai/artifact/FQQtBd3yZz5w9xa1YUHtyo) · summary in [docs/architecture.md](docs/architecture.md).

## Layout

```
apps/web                 Next.js 16 (App Router) — dashboards now; POS PWA, QR menu, kitchen screens next
  src/modules/*          UI + data loading per feature (see src/modules/README.md)
packages/platform        Shared platform modules (no restaurant imports)
packages/restaurant      Pure restaurant domain logic: money, bills, split, buffet, kitchen routing,
                         offline queue. No framework imports, so heavy endpoints can move to route.go/Go.
packages/db              Generated Supabase types
supabase/migrations      Schema + RLS (source of truth for authorization)
supabase/tests/database  pgTAP tests for RLS/RBAC
```

## Getting started

Requires Node 22+, pnpm 10, Docker, and the Supabase CLI.

```bash
pnpm install
supabase start            # local Postgres/Auth on ports 553xx (see supabase/config.toml)
supabase db reset         # migrations + seed
cp apps/web/.env.example apps/web/.env.local   # paste the publishable key from `supabase status`
pnpm dev                  # http://localhost:3000
```

Demo logins come from `supabase/seed.sql` (password is in that file):
`admin@demo.local` (platform), `owner@demo.local` (brand), `manager@demo.local` and `cashier@demo.local` (Siam branch).

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm test   # TS packages + app
supabase test db                           # RLS/RBAC pgTAP tests
pnpm db:types                              # regenerate packages/db types after a migration
```

## Deploy

`apps/web` deploys to Vercel in Singapore (`sin1`, see `apps/web/vercel.json`); set the
Vercel project's root directory to `apps/web`. The database is a Supabase project in Singapore.
