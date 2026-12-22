# migrator

Imports a shop's data from its previous POS into our database: menu, modifier
groups, tables, members with points, and sales history. Design:
[ระบบย้ายข้อมูลลูกค้าจาก POS เดิม](https://claude.ai/artifact/96DqiVRsadrxdTL4QsPP95).
Status: proof of concept, tested on generated data only.

## How it is safe

- The worker logs in as the `migrator` database role: no access to shop tables,
  only `migration.stg_*` and `migration.apply_run`
  (`supabase/migrations/20261222000026_data_migration.sql`).
- The tenant comes from the run, never from the files. A run is opened by a
  setup-team member with an active owner grant (`create_migration_run`) and
  approved by the owner (`approve_migration_run`); members need a separate
  approval. Revoking setup access stops further imports.
- Ids are derived from (tenant, source, entity, source key): re-runs and the
  final delta update the same rows. Rows the shop edited in the app are kept.
- Old sales go to `legacy_sales` (read-only history): no stock, no points.
- Members get no marketing consent unless the file has a dated consent.
- Reports name rows by file, row and source key; no names or phones.

## Use

```sh
go build -o migrate ./cmd/migrate
export MIGRATOR_DATABASE_URL=postgresql://migrator:…@host:5432/postgres   # a server secret

./migrate hash  --source loyverse --files ./export        # open a run with this hash
./migrate plan  --run <id> --source loyverse --files ./export
#   -> report-<id>/summary.json, rejected.csv, mapping.yaml (fill blanks, plan again)
./migrate apply --run <id> --source loyverse --files ./export   # after the owner approves
./migrate status --run <id>
```

Sources: `template-v1` (our workbook, see `internal/source/template`) and
`loyverse` (items, customers, receipts, receipts-by-item CSV). Flags:
`--workers`, `--batch-size` (COPY rows, default 5000), `--db-conns` (default 4).

## Pipeline

```
files ─▶ read (goroutine per file) ─▶ parse (worker pool) ─▶ collect (1 goroutine)
      ─▶ check (whole dataset) ─▶ stage (COPY per entity, one tx each) ─▶ apply_run
```

Channels are bounded, so slow stages hold back fast ones. Staging an entity
and marking it staged is one transaction, and each entity is applied in its
own: a crash resumes at the first entity not applied.

## Tests

```sh
go test -race ./...                 # parsers, checks, golden output, worker-count determinism
go test ./internal/norm -fuzz FuzzSatang -fuzztime 30s
sim/simulate.sh                     # end to end on the LOCAL Supabase with fake data
```

`sim/simulate.sh` creates two fake shops, generates exports (`migrate gen`),
and checks: crash and resume equals one pass, totals match the source, a second
run adds nothing, a delta run adds only new bills and keeps an edit made in the
app, other shops are untouched, and revoked access is refused.
