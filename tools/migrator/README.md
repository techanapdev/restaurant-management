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
- A run whose data is all in is closed at once and its staging rows (names, phones) deleted.
  It stays open only while members wait for the owner's approval.

## The import screen (`migrate serve`)

The setup team normally uses `/setup/import/<shop>` in the web app instead of the commands below.
The same code does the work: the web app calls this worker, one step per request
(`internal/serve`). Rules for reading and checking files live only here.

```
browser ─upload─▶ private bucket shop-imports/<shop>/<import>/…
browser ─▶ web app ─begin_import_step (as the person)─▶ database: one-time ticket
web app ─ticket + 2-minute links─▶ worker ─claim_step─▶ database checks the person again
worker ─▶ inspect | check (stage, dry run) | apply one entity ─▶ end_step
```

- The worker acts only on a ticket. It keeps nothing between requests, deletes its copy of the
  files after each step, and logs step, source, time and SQLSTATE: never names, keys or error texts.
- Files: up to 20 MB, 200,000 rows and 500 columns each; the unpacked size of a workbook is measured
  before it is parsed (150 MB); macros, `.xls` and anything that is not what its name says are refused.
  Cells are read as values; formulas never run.
- A change of files or matching, or a new check, clears the owner's approval.
- Source `mapped-v1`: any CSV or `.xlsx`. A person picks the columns (`internal/source/mapped` guesses
  first); rows then go through the template's rules. Menus, members and tables only.
  A dish's options fit in one cell: `ความเผ็ด*: น้อย, มาก; ท็อปปิ้ง: ไข่ดาว +10` (`*` = must pick one).
- `public/menu-template.xlsx` is the one-page menu a shop fills in itself, read as `mapped-v1`.

| Worker's environment | |
|---|---|
| `MIGRATOR_DATABASE_URL` | logs in as `migrator`; session mode (port 5432), only the worker has it |
| `MIGRATOR_TOKEN` | 32+ random characters, the same as in the web app |
| `MIGRATOR_STORAGE_ORIGIN` | `https://<ref>.supabase.co`: the only host files are fetched from |
| `PORT` or `MIGRATOR_ADDR` | default `:8080` |

The web app needs `MIGRATOR_URL` and `MIGRATOR_TOKEN`; without them the screen says it is off.
A daily job must call `/api/v1/jobs/import-cleanup` (ends imports left for 7 days, deletes their files).

Run it anywhere that takes a container (`Dockerfile`) with 1 GB of memory and requests of up to
5 minutes, near the database (Singapore): steps for Cloud Run in `docs/operations/import-worker.md`. It handles two steps at a time and says "busy" to a third.

After changing `template.Sheets`, write the workbook people download again (a test checks it):
`go run ./cmd/migrate template --out ../../apps/web/public/import-template.xlsx`, and the one-page menu with
`go run ./cmd/migrate template --menu --out ../../apps/web/public/menu-template.xlsx`

## Use from the command line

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
