// Command migrate imports a shop's data from its previous POS.
//
//	migrate gen    --out DIR [--seed N --days N --bills N --members N]   fake exports for testing
//	migrate hash   --source S --files DIR                                hash to open a run with
//	migrate plan   --run ID --source S --files DIR [--mapping F]         read, check, stage, dry run, report
//	migrate apply  --run ID --source S --files DIR [--mapping F]         stage what is missing, apply entity by entity
//	migrate status --run ID
//
// The database URL comes from MIGRATOR_DATABASE_URL and must log in as the
// `migrator` role. Runs are opened by the setup team (create_migration_run) and
// approved by the owner (approve_migration_run); this tool never does either.
package main

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/fake"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/pipeline"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/report"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/loyverse"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/template"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/store"
)

// Exit codes.
const (
	exitOK      = 0
	exitFail    = 1
	exitMapping = 2 // a person must fill mapping.yaml
	exitCrash   = 3 // MIGRATOR_FAIL_AFTER test hook
)

func main() {
	if len(os.Args) < 2 {
		usage()
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	var err error
	code := exitOK
	switch os.Args[1] {
	case "gen":
		err = gen(os.Args[2:])
	case "hash":
		err = hash(os.Args[2:])
	case "plan":
		code, err = run(ctx, "plan", os.Args[2:])
	case "apply":
		code, err = run(ctx, "apply", os.Args[2:])
	case "status":
		err = status(ctx, os.Args[2:])
	default:
		usage()
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "migrate:", err)
		if code == exitOK {
			code = exitFail
		}
	}
	os.Exit(code)
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: migrate gen|hash|plan|apply|status [flags]   (migrate <cmd> -h for flags)")
	os.Exit(exitFail)
}

func adapter(name string) (source.Adapter, error) {
	switch name {
	case "template-v1":
		return template.Adapter{}, nil
	case "loyverse":
		return loyverse.Adapter{}, nil
	}
	return nil, fmt.Errorf("unknown --source %q (template-v1, loyverse)", name)
}

func gen(args []string) error {
	fs := flag.NewFlagSet("gen", flag.ExitOnError)
	out := fs.String("out", "", "output directory")
	o := fake.Options{}
	fs.Uint64Var(&o.Seed, "seed", 1, "random seed")
	fs.IntVar(&o.Days, "days", 120, "days of sales")
	fs.IntVar(&o.BillsPerDay, "bills", 150, "bills per store per day")
	fs.IntVar(&o.Members, "members", 2000, "members in the template shop")
	_ = fs.Parse(args)
	if *out == "" {
		return errors.New("--out is required")
	}
	if _, err := fake.Template(filepath.Join(*out, "template"), o); err != nil {
		return err
	}
	if err := fake.Loyverse(filepath.Join(*out, "loyverse"), o); err != nil {
		return err
	}
	fmt.Printf("wrote %s/template and %s/loyverse (seed %d, %d days)\n", *out, *out, o.Seed, o.Days)
	return nil
}

// fileHash is sha256 over each input's name and content, in a fixed order.
func fileHash(a source.Adapter, dir string) (string, error) {
	files, err := a.Files(dir)
	if err != nil {
		return "", err
	}
	paths := map[string]bool{}
	for _, f := range files {
		paths[f.Path] = true
	}
	sorted := make([]string, 0, len(paths))
	for p := range paths {
		sorted = append(sorted, p)
	}
	slices.Sort(sorted)
	h := sha256.New()
	for _, p := range sorted {
		fh, err := os.Open(p)
		if err != nil {
			return "", err
		}
		fmt.Fprintf(h, "%s\x00", filepath.Base(p))
		_, err = io.Copy(h, fh)
		fh.Close()
		if err != nil {
			return "", err
		}
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func hash(args []string) error {
	fs := flag.NewFlagSet("hash", flag.ExitOnError)
	src := fs.String("source", "", "template-v1 | loyverse")
	dir := fs.String("files", "", "directory with the export")
	_ = fs.Parse(args)
	a, err := adapter(*src)
	if err != nil {
		return err
	}
	h, err := fileHash(a, *dir)
	if err != nil {
		return err
	}
	fmt.Println(h)
	return nil
}

func run(ctx context.Context, mode string, args []string) (int, error) {
	fs := flag.NewFlagSet(mode, flag.ExitOnError)
	runID := fs.String("run", "", "run id (from create_migration_run)")
	src := fs.String("source", "", "template-v1 | loyverse")
	dir := fs.String("files", "", "directory with the export")
	mapPath := fs.String("mapping", "", "mapping.yaml (default: <files>/mapping.yaml)")
	outDir := fs.String("out", "", "report directory (default: ./report-<run>)")
	workers := fs.Int("workers", 0, "parse workers (default GOMAXPROCS)")
	batch := fs.Int("batch-size", 5000, "rows per COPY batch")
	conns := fs.Int("db-conns", 4, "database connections")
	_ = fs.Parse(args)
	if *runID == "" || *dir == "" {
		return exitFail, errors.New("--run and --files are required")
	}
	a, err := adapter(*src)
	if err != nil {
		return exitFail, err
	}
	if *mapPath == "" {
		*mapPath = filepath.Join(*dir, "mapping.yaml")
	}
	if *outDir == "" {
		*outDir = "report-" + *runID
	}
	url := os.Getenv("MIGRATOR_DATABASE_URL")
	if url == "" {
		return exitFail, errors.New("set MIGRATOR_DATABASE_URL (log in as the migrator role)")
	}

	m, err := mapping.Load(*mapPath)
	if err != nil {
		return exitFail, err
	}
	hash, err := fileHash(a, *dir)
	if err != nil {
		return exitFail, err
	}
	db, err := store.Open(ctx, url, *conns, *batch)
	if err != nil {
		return exitFail, err
	}
	defer db.Close()
	r, err := db.Run(ctx, *runID)
	if err != nil {
		return exitFail, err
	}
	if r.Source != a.Name() {
		return exitFail, fmt.Errorf("run %s is for %s, not %s", r.ID, r.Source, a.Name())
	}
	if r.FileHash != hash {
		return exitFail, errors.New("files differ from the ones this run was opened with: open a new run for new files")
	}
	if r.Status != "open" {
		return exitFail, fmt.Errorf("run is %s", r.Status)
	}

	t0 := time.Now()
	res, err := pipeline.Run(ctx, a, *dir, m, pipeline.Options{Workers: *workers})
	if err != nil {
		return exitFail, err
	}
	sum := report.NewSummary(r.ID, a.Name(), mode, hash, res)
	sum.Timings["read_parse_check"] = time.Since(t0).Round(time.Millisecond).String()
	fmt.Printf("read %d rows from %d inputs in %s (%d workers, peak heap %d MB)\n",
		res.Stats.Rows, len(res.Stats.Files), sum.Timings["read_parse_check"], res.Stats.Workers, res.Stats.PeakHeapMB)
	errs, warns := 0, 0
	for _, c := range sum.Issues {
		errs += c.Errors
		warns += c.Warnings
	}
	fmt.Printf("checks: %d rows rejected, %d warnings\n", errs, warns)

	if err := os.MkdirAll(*outDir, 0o700); err != nil {
		return exitFail, err
	}
	if !res.Missing.Empty() {
		if err := m.WithSuggestions(res.Missing).Write(filepath.Join(*outDir, "mapping.yaml")); err != nil {
			return exitFail, err
		}
	}
	if len(res.Missing.Branches) > 0 {
		_ = report.Write(*outDir, sum, res.Issues)
		return exitMapping, fmt.Errorf("mapping needed for %d store(s): fill %s and run plan again",
			len(res.Missing.Branches), filepath.Join(*outDir, "mapping.yaml"))
	}

	// Stage everything not yet applied. (Re)staging is cheap and picks up mapping changes.
	var todo []string
	for _, e := range canon.Order {
		if r.Entities[e].Status != "applied" {
			todo = append(todo, e)
		}
	}
	took, err := db.StageAll(ctx, r.ID, todo, res.Data)
	if err != nil {
		return exitFail, err
	}
	sum.Timings["stage"] = took.Round(time.Millisecond).String()
	fmt.Printf("staged %s in %s\n", strings.Join(todo, ", "), sum.Timings["stage"])

	if mode == "plan" {
		t := time.Now()
		dry, err := db.DryRun(ctx, r.ID)
		if err != nil {
			return exitFail, err
		}
		sum.Timings["dry_run"] = time.Since(t).Round(time.Millisecond).String()
		sum.Database = dry
		fmt.Printf("dry run in %s (nothing written):\n", sum.Timings["dry_run"])
		for _, e := range canon.Order {
			if d, ok := dry[e]; ok {
				fmt.Println(report.Line(e, d))
			}
		}
		if !r.Approved {
			fmt.Println("next: the owner approves the import (and members separately), then run apply")
		}
		return exitOK, report.Write(*outDir, sum, res.Issues)
	}

	failAfter := os.Getenv("MIGRATOR_FAIL_AFTER") // test hook: simulate a crash
	t := time.Now()
	fmt.Println("apply:")
	for _, e := range canon.Order {
		if e == canon.Members && !r.MembersApproved {
			fmt.Printf("  %-10s not approved by the owner: skipped\n", e)
			continue
		}
		out, err := db.Apply(ctx, r.ID, e)
		if err != nil {
			_ = report.Write(*outDir, sum, res.Issues)
			return exitFail, fmt.Errorf("apply %s: %w", e, err)
		}
		sum.Database[e] = out
		fmt.Println(report.Line(e, out))
		if e == failAfter {
			sum.Timings["apply"] = time.Since(t).Round(time.Millisecond).String()
			_ = report.Write(*outDir, sum, res.Issues)
			fmt.Fprintf(os.Stderr, "MIGRATOR_FAIL_AFTER=%s: stopping as if the worker crashed\n", e)
			return exitCrash, nil
		}
	}
	sum.Timings["apply"] = time.Since(t).Round(time.Millisecond).String()
	fmt.Printf("applied in %s\n", sum.Timings["apply"])
	return exitOK, report.Write(*outDir, sum, res.Issues)
}

func status(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("status", flag.ExitOnError)
	runID := fs.String("run", "", "run id")
	_ = fs.Parse(args)
	db, err := store.Open(ctx, os.Getenv("MIGRATOR_DATABASE_URL"), 1, 1)
	if err != nil {
		return err
	}
	defer db.Close()
	r, err := db.Run(ctx, *runID)
	if err != nil {
		return err
	}
	fmt.Printf("run %s  %s  %s  approved=%v members=%v\n", r.ID, r.Source, r.Status, r.Approved, r.MembersApproved)
	for _, e := range canon.Order {
		st := r.Entities[e]
		fmt.Printf("  %-10s %-8s %d rows\n", e, cmp.Or(st.Status, "-"), st.Rows)
	}
	return nil
}
