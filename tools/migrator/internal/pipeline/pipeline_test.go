package pipeline_test

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/fake"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/pipeline"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/loyverse"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/template"
)

var update = flag.Bool("update", false, "rewrite golden files")

// A small export: a couple of days, a handful of members.
var small = fake.Options{Seed: 7, Days: 2, BillsPerDay: 4, Members: 6}

func exports(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if _, err := fake.Template(filepath.Join(dir, "template"), small); err != nil {
		t.Fatal(err)
	}
	if err := fake.Loyverse(filepath.Join(dir, "loyverse"), small); err != nil {
		t.Fatal(err)
	}
	return dir
}

func loyverseMapping(t *testing.T) *mapping.Mapping {
	t.Helper()
	m, err := mapping.Load(filepath.Join("..", "..", "sim", "mapping-loyverse.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func output(t *testing.T, a source.Adapter, dir string, m *mapping.Mapping, workers int) []byte {
	t.Helper()
	res, err := pipeline.Run(context.Background(), a, dir, m, pipeline.Options{Workers: workers, Buffer: 3})
	if err != nil {
		t.Fatal(err)
	}
	// Generated phones look real: keep only the last two digits in golden files.
	for i := range res.Data.Members {
		ph := res.Data.Members[i].Phone
		res.Data.Members[i].Phone = ph[:3] + strings.Repeat("x", len(ph)-5) + ph[len(ph)-2:]
	}
	b, err := json.MarshalIndent(struct {
		Data    any `json:"data"`
		Issues  any `json:"issues"`
		Missing any `json:"missing"`
	}{res.Data, res.Issues, res.Missing}, "", " ")
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// Golden files pin what each adapter produces from a known export.
func TestGolden(t *testing.T) {
	dir := exports(t)
	for _, tc := range []struct {
		name string
		a    source.Adapter
		m    *mapping.Mapping
	}{
		{"template-v1", template.Adapter{}, mapping.Empty()},
		{"loyverse", loyverse.Adapter{}, loyverseMapping(t)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sub := map[string]string{"template-v1": "template", "loyverse": "loyverse"}[tc.name]
			got := output(t, tc.a, filepath.Join(dir, sub), tc.m, 4)
			golden := filepath.Join("testdata", tc.name+".golden.json")
			if *update {
				if err := os.WriteFile(golden, got, 0o644); err != nil {
					t.Fatal(err)
				}
			}
			want, err := os.ReadFile(golden)
			if err != nil {
				t.Fatalf("%v (run go test ./internal/pipeline -update)", err)
			}
			if !bytes.Equal(got, want) {
				t.Errorf("%s output changed; if intended, run go test ./internal/pipeline -update and review the diff", tc.name)
			}
		})
	}
}

// The worker pool reorders rows; the result must not depend on it.
func TestWorkersDoNotChangeOutput(t *testing.T) {
	dir := exports(t)
	m := loyverseMapping(t)
	one := output(t, loyverse.Adapter{}, filepath.Join(dir, "loyverse"), m, 1)
	for range 3 {
		if many := output(t, loyverse.Adapter{}, filepath.Join(dir, "loyverse"), m, 8); !bytes.Equal(one, many) {
			t.Fatal("8 workers produced different output from 1 worker")
		}
	}
}

// Without a mapping the Loyverse stores are reported, not guessed.
func TestLoyverseNeedsBranchMapping(t *testing.T) {
	dir := exports(t)
	res, err := pipeline.Run(context.Background(), loyverse.Adapter{}, filepath.Join(dir, "loyverse"), mapping.Empty(), pipeline.Options{})
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Missing.Branches) != 3 || len(res.Data.Sales) != 0 {
		t.Fatalf("missing branches %v, sales %d", res.Missing.Branches, len(res.Data.Sales))
	}
}
