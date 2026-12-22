// Package store talks to Postgres as the `migrator` role: it can read runs,
// fill the run's staging tables and call migration.apply_run. It cannot read
// or write any shop table; apply_run decides where rows land.
package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/errgroup"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
)

type Store struct {
	pool      *pgxpool.Pool
	batchSize int
}

// Open connects with at most conns connections (Supabase's pooler limits them).
func Open(ctx context.Context, url string, conns, batchSize int) (*Store, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, errors.New("invalid MIGRATOR_DATABASE_URL") // never echo the URL: it holds the password
	}
	cfg.MaxConns = int32(max(conns, 1))
	cfg.ConnConfig.RuntimeParams["application_name"] = "rm-migrator"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("connect: %w", err)
	}
	return &Store{pool: pool, batchSize: max(batchSize, 1)}, nil
}

func (s *Store) Close() { s.pool.Close() }

type EntityState struct {
	Status string          `json:"status"`
	Rows   int             `json:"rows"`
	Result json.RawMessage `json:"result,omitempty"`
}

type Run struct {
	ID              string
	Tenant          string
	Source          string
	FileHash        string
	Status          string
	Approved        bool
	MembersApproved bool
	Entities        map[string]EntityState
}

func (s *Store) Run(ctx context.Context, id string) (*Run, error) {
	r := &Run{}
	var ents []byte
	err := s.pool.QueryRow(ctx, `
		select id::text, tenant_id::text, source_system, file_hash, status,
		       approved_at is not null, members_approved_at is not null, entities
		  from migration.runs where id = $1`, id).
		Scan(&r.ID, &r.Tenant, &r.Source, &r.FileHash, &r.Status, &r.Approved, &r.MembersApproved, &ents)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("run %s not found", id)
	}
	if err != nil {
		return nil, err
	}
	return r, json.Unmarshal(ents, &r.Entities)
}

// table is one staging table: its columns and the rows for an entity.
type table struct {
	name string
	cols []string
	n    int
	row  func(i int) []any
}

func satangCol(v *int64) any {
	if v == nil {
		return nil
	}
	return *v
}

func qty(milli int64) pgtype.Numeric {
	return pgtype.Numeric{Int: big.NewInt(milli), Exp: -3, Valid: true}
}

func nullable(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func tables(run string, entity string, d *canon.Dataset) []table {
	switch entity {
	case canon.Categories:
		return []table{{"stg_categories", []string{"run_id", "source_key", "name", "sort", "src_file", "src_row"}, len(d.Categories),
			func(i int) []any { c := d.Categories[i]; return []any{run, c.Key, c.Name, c.Sort, c.File, c.Row} }}}
	case canon.Modifiers:
		return []table{
			{"stg_modifier_groups", []string{"run_id", "source_key", "name", "min_select", "max_select", "sort", "src_file", "src_row"}, len(d.Groups),
				func(i int) []any {
					g := d.Groups[i]
					return []any{run, g.Key, g.Name, g.Min, g.Max, g.Sort, g.File, g.Row}
				}},
			{"stg_modifier_options", []string{"run_id", "source_key", "group_key", "name", "price_delta", "sort", "src_file", "src_row"}, len(d.Options),
				func(i int) []any {
					o := d.Options[i]
					return []any{run, o.Key, o.GroupKey, o.Name, o.Delta, o.Sort, o.File, o.Row}
				}},
		}
	case canon.Items:
		return []table{
			{"stg_items", []string{"run_id", "source_key", "category_key", "name", "description", "sku", "price", "available", "sort", "src_file", "src_row"}, len(d.Items),
				func(i int) []any {
					it := d.Items[i]
					return []any{run, it.Key, nullable(it.CategoryKey), it.Name, nullable(it.Description), nullable(it.SKU), it.Price, it.Available, it.Sort, it.File, it.Row}
				}},
			{"stg_item_prices", []string{"run_id", "item_key", "branch_code", "price", "available"}, len(d.Prices),
				func(i int) []any {
					p := d.Prices[i]
					var avail any
					if p.Available != nil {
						avail = *p.Available
					}
					return []any{run, p.ItemKey, p.Branch, satangCol(p.Price), avail}
				}},
			{"stg_item_modifiers", []string{"run_id", "item_key", "group_key", "sort"}, len(d.ItemModifiers),
				func(i int) []any { l := d.ItemModifiers[i]; return []any{run, l.ItemKey, l.GroupKey, l.Sort} }},
		}
	case canon.Tables:
		return []table{{"stg_tables", []string{"run_id", "source_key", "branch_code", "label", "zone", "seats", "src_file", "src_row"}, len(d.Tables),
			func(i int) []any {
				t := d.Tables[i]
				return []any{run, t.Key, t.Branch, t.Label, nullable(t.Zone), t.Seats, t.File, t.Row}
			}}}
	case canon.Members:
		return []table{{"stg_members", []string{"run_id", "source_key", "name", "phone", "points", "consent_at", "src_file", "src_row"}, len(d.Members),
			func(i int) []any {
				m := d.Members[i]
				var consent any
				if m.ConsentAt != nil {
					consent = *m.ConsentAt
				}
				return []any{run, m.Key, nullable(m.Name), m.Phone, m.Points, consent, m.File, m.Row}
			}}}
	case canon.Sales:
		return []table{
			{"stg_sales", []string{"run_id", "source_key", "branch_code", "bill_no", "sold_at", "subtotal", "discount", "service_charge", "vat", "total", "payment_method", "status", "src_file", "src_row"}, len(d.Sales),
				func(i int) []any {
					s := d.Sales[i]
					return []any{run, s.Key, s.Branch, s.BillNo, s.SoldAt, s.Subtotal, s.Discount, s.Service, s.VAT, s.Total, s.Payment, s.Status, s.File, s.Row}
				}},
			{"stg_sale_lines", []string{"run_id", "sale_key", "line_no", "item_key", "name", "qty", "unit_price", "amount"}, len(d.Lines),
				func(i int) []any {
					l := d.Lines[i]
					return []any{run, l.SaleKey, l.LineNo, nullable(l.ItemKey), l.Name, qty(l.QtyMilli), l.UnitPrice, l.Amount}
				}},
		}
	}
	return nil
}

// Stage replaces the run's staging rows for one entity and marks it staged, in
// one transaction: a crash leaves the entity unstaged, never half-staged.
func (s *Store) Stage(ctx context.Context, run, entity string, d *canon.Dataset) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck // no-op after commit
	for _, t := range tables(run, entity, d) {
		if _, err := tx.Exec(ctx, "delete from migration."+t.name+" where run_id = $1", run); err != nil {
			return fmt.Errorf("%s: %w", t.name, err)
		}
		for from := 0; from < t.n; from += s.batchSize {
			to := min(from+s.batchSize, t.n)
			_, err := tx.CopyFrom(ctx, pgx.Identifier{"migration", t.name}, t.cols,
				pgx.CopyFromSlice(to-from, func(i int) ([]any, error) { return t.row(from + i), nil }))
			if err != nil {
				return fmt.Errorf("copy %s rows %d–%d: %w", t.name, from+1, to, err)
			}
		}
	}
	if _, err := tx.Exec(ctx, "select migration.mark_staged($1, $2, $3)", run, entity, d.Rows(entity)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// StageAll stages the given entities, up to the pool size at a time.
func (s *Store) StageAll(ctx context.Context, run string, entities []string, d *canon.Dataset) (time.Duration, error) {
	start := time.Now()
	g, ctx := errgroup.WithContext(ctx)
	g.SetLimit(int(s.pool.Config().MaxConns))
	for _, e := range entities {
		g.Go(func() error {
			if err := s.Stage(ctx, run, e, d); err != nil {
				return fmt.Errorf("stage %s: %w", e, err)
			}
			return nil
		})
	}
	err := g.Wait()
	return time.Since(start), err
}

// Result is what apply_run reports for one entity.
type Result struct {
	Entity    string `json:"entity"`
	Created   int    `json:"created"`
	Updated   int    `json:"updated"`
	Unchanged int    `json:"unchanged"`
	KeptEdits int    `json:"kept_edits"`
	Rejected  int    `json:"rejected"`
	Rejects   []struct {
		Key    string `json:"key"`
		Reason string `json:"reason"`
	} `json:"rejects"`
	Skipped bool `json:"skipped,omitempty"`
}

// DryRun applies everything staged and rolls it back inside the database.
func (s *Store) DryRun(ctx context.Context, run string) (map[string]Result, error) {
	var raw []byte
	if err := s.pool.QueryRow(ctx, "select migration.apply_run($1, 'all', true)", run).Scan(&raw); err != nil {
		return nil, err
	}
	out := map[string]Result{}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	for k, v := range m {
		if k == "dry_run" {
			continue
		}
		var r Result
		if err := json.Unmarshal(v, &r); err != nil {
			return nil, err
		}
		out[k] = r
	}
	return out, nil
}

// Apply applies one entity for real, in its own transaction.
func (s *Store) Apply(ctx context.Context, run, entity string) (Result, error) {
	var raw []byte
	var r Result
	if err := s.pool.QueryRow(ctx, "select migration.apply_run($1, $2)", run, entity).Scan(&raw); err != nil {
		return r, err
	}
	return r, json.Unmarshal(raw, &r)
}
