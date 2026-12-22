// Package source defines what a source adapter is and reads its files as
// streams of rows. Adapters turn rows into canonical records; nothing after
// them knows which POS the shop came from.
package source

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/xuri/excelize/v2"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/norm"
)

// Limits for files we do not trust.
const (
	MaxFileBytes = 200 << 20
	MaxRows      = 3_000_000
	MaxUnzipped  = 1 << 30 // an .xlsx is a zip: refuse zip bombs
)

// File is one input: a CSV, or one sheet of a workbook.
type File struct {
	Path  string
	Sheet string // "" for CSV
	Kind  string // what the adapter calls this input
	// HeaderRow is the 1-based row holding column keys; data starts after it.
	HeaderRow int
}

func (f File) Name() string {
	if f.Sheet != "" {
		return filepath.Base(f.Path) + "#" + f.Sheet
	}
	return filepath.Base(f.Path)
}

// RawRow is one data row, keyed by the header row's column names.
type RawRow struct {
	File  string
	Kind  string
	Row   int
	Cells map[string]string
}

func (r RawRow) Get(col string) string { return norm.Text(r.Cells[col]) }
func (r RawRow) Ref() canon.Ref        { return canon.Ref{File: r.File, Row: r.Row} }

// Part is whatever an adapter's Parse produces for its Collector.
type Part any

type Adapter interface {
	// Name is the source_system recorded on the run (template-v1, loyverse).
	Name() string
	// Files lists the inputs found in dir.
	Files(dir string) ([]File, error)
	// Parse turns one row into parts. It must be pure: it runs on many goroutines.
	Parse(RawRow) ([]Part, []canon.Issue)
	// NewCollector receives every part on a single goroutine, in any order.
	NewCollector(m *mapping.Mapping) Collector
}

type Collector interface {
	Add(Part)
	// Finish assembles the dataset, sorted so output is deterministic, and
	// reports what the mapping is missing.
	Finish() (*canon.Dataset, []canon.Issue, mapping.Missing)
}

// Read streams f's rows to out. Encoding is detected for CSV; cell values only
// are read from workbooks (no formulas run).
func Read(ctx context.Context, f File, out chan<- RawRow) (int, error) {
	st, err := os.Stat(f.Path)
	if err != nil {
		return 0, err
	}
	if st.Size() > MaxFileBytes {
		return 0, fmt.Errorf("%s: larger than %d MB", f.Name(), MaxFileBytes>>20)
	}
	if f.Sheet != "" {
		return readSheet(ctx, f, out)
	}
	return readCSV(ctx, f, out)
}

func readCSV(ctx context.Context, f File, out chan<- RawRow) (int, error) {
	fh, err := os.Open(f.Path)
	if err != nil {
		return 0, err
	}
	defer fh.Close()
	r, _, err := norm.Decode(fh)
	if err != nil {
		return 0, err
	}
	cr := csv.NewReader(r)
	cr.FieldsPerRecord = -1
	cr.LazyQuotes = true
	cr.ReuseRecord = false
	return emit(ctx, f, out, func() ([]string, error) { return cr.Read() })
}

func readSheet(ctx context.Context, f File, out chan<- RawRow) (int, error) {
	wb, err := excelize.OpenFile(f.Path, excelize.Options{UnzipSizeLimit: MaxUnzipped, UnzipXMLSizeLimit: 64 << 20})
	if err != nil {
		return 0, fmt.Errorf("%s: %w", f.Name(), err)
	}
	defer wb.Close()
	rows, err := wb.Rows(f.Sheet)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", f.Name(), err)
	}
	defer rows.Close()
	return emit(ctx, f, out, func() ([]string, error) {
		if !rows.Next() {
			if err := rows.Error(); err != nil {
				return nil, err
			}
			return nil, io.EOF
		}
		return rows.Columns()
	})
}

func emit(ctx context.Context, f File, out chan<- RawRow, next func() ([]string, error)) (int, error) {
	header := max(f.HeaderRow, 1)
	var cols []string
	n := 0
	for row := 1; ; row++ {
		rec, err := next()
		if errors.Is(err, io.EOF) {
			return n, nil
		}
		if err != nil {
			return n, fmt.Errorf("%s row %d: %w", f.Name(), row, err)
		}
		if row < header {
			continue
		}
		if row == header {
			cols = make([]string, len(rec))
			for i, c := range rec {
				cols[i] = norm.Text(c)
			}
			continue
		}
		if blank(rec) {
			continue
		}
		if n++; n > MaxRows {
			return n, fmt.Errorf("%s: more than %d rows", f.Name(), MaxRows)
		}
		cells := make(map[string]string, len(cols))
		for i, c := range cols {
			if i < len(rec) && c != "" {
				cells[c] = rec[i]
			}
		}
		select {
		case out <- RawRow{File: f.Name(), Kind: f.Kind, Row: row, Cells: cells}:
		case <-ctx.Done():
			return n, ctx.Err()
		}
	}
}

func blank(rec []string) bool {
	for _, c := range rec {
		if norm.Text(c) != "" {
			return false
		}
	}
	return true
}

// Issue builds an issue for a row.
func Issue(r RawRow, level canon.Level, entity, key, reason string) canon.Issue {
	return canon.Issue{Level: level, Entity: entity, File: r.File, Row: r.Row, Key: key, Reason: reason}
}
