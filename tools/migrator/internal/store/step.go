package store

import (
	"context"
	"encoding/json"

	"github.com/jackc/pgx/v5"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
)

// Step is what a ticket stands for: one thing to do for one import.
type Step struct {
	Step    string          `json:"step"` // inspect | check | apply
	Entity  string          `json:"entity"`
	Source  string          `json:"source"`
	Files   []StepFile      `json:"files"`
	Mapping json.RawMessage `json:"mapping"`
	Run     string          `json:"run"`
}

type StepFile struct {
	Path string `json:"path"` // in the private bucket
	Name string `json:"name"` // what adapters expect it to be called
}

// Claim redeems a one-time ticket. The database checks the person's access again.
func (s *Store) Claim(ctx context.Context, ticket string) (*Step, error) {
	var raw []byte
	if err := s.pool.QueryRow(ctx, "select migration.claim_step($1)", ticket).Scan(&raw); err != nil {
		return nil, err
	}
	st := &Step{}
	return st, json.Unmarshal(raw, st)
}

// StepRun returns the run to stage a check into, and clears any earlier approval.
func (s *Store) StepRun(ctx context.Context, ticket, fileHash string) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx, "select migration.step_run($1, $2)::text", ticket, fileHash).Scan(&id)
	return id, err
}

// EndStep lets the import go on to its next step.
func (s *Store) EndStep(ctx context.Context, ticket string, preview any, ready bool) error {
	var p any
	if preview != nil {
		b, err := json.Marshal(preview)
		if err != nil {
			return err
		}
		p = string(b)
	}
	_, err := s.pool.Exec(ctx, "select migration.end_step($1, $2::jsonb, $3)", ticket, p, ready)
	return err
}

// FinishRun closes a run and deletes its staging rows (names and phones).
func (s *Store) FinishRun(ctx context.Context, run string) error {
	_, err := s.pool.Exec(ctx, "select migration.finish_run($1)", run)
	return err
}

var mainTable = map[string]string{canon.Categories: "stg_categories", canon.Modifiers: "stg_modifier_options",
	canon.Items: "stg_items", canon.Tables: "stg_tables", canon.Members: "stg_members", canon.Sales: "stg_sales"}

// RejectRows finds the source rows of keys the database turned down.
func (s *Store) RejectRows(ctx context.Context, run, entity string, keys []string) (map[string]canon.Ref, error) {
	out := map[string]canon.Ref{}
	if len(keys) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, "select source_key, coalesce(src_file, ''), coalesce(src_row, 0) from migration."+
		mainTable[entity]+" where run_id = $1 and source_key = any($2)", run, keys)
	if err != nil {
		return nil, err
	}
	var k string
	var ref canon.Ref
	_, err = pgx.ForEachRow(rows, []any{&k, &ref.File, &ref.Row}, func() error { out[k] = ref; return nil })
	return out, err
}
