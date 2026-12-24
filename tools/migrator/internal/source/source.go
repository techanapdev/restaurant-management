// Package source defines what a source adapter is and reads its files as
// streams of rows. Adapters turn rows into canonical records; nothing after
// them knows which POS the shop came from.
package source

import (
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strconv"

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
	MaxColumns   = 500     // used columns; one stray cell far right would otherwise widen every row
)

var (
	ErrTooManyRows    = errors.New("more rows than allowed")
	ErrTooManyColumns = errors.New("more columns than allowed")
)

// File is one input: a CSV, or one sheet of a workbook.
type File struct {
	Path  string
	Sheet string // "" for CSV
	Kind  string // what the adapter calls this input
	// HeaderRow is the 1-based row holding column keys; data starts after it.
	HeaderRow int
	// ByIndex keys cells by column position ("0", "1", …) instead of header name:
	// other systems' files repeat or leave out headers.
	ByIndex bool
	// MaxRows lowers the row limit for files from the web; 0 means MaxRows.
	MaxRows int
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
	n := 0
	err = open(f, func(next func() ([]string, error)) error {
		var err error
		n, err = emit(ctx, f, out, next)
		return err
	})
	return n, err
}

// open hands use a function that returns the next row, io.EOF at the end.
func open(f File, use func(next func() ([]string, error)) error) error {
	if f.Sheet != "" {
		return openSheet(f, use)
	}
	fh, err := os.Open(f.Path)
	if err != nil {
		return err
	}
	defer fh.Close()
	r, _, err := norm.Decode(fh)
	if err != nil {
		return err
	}
	cr := csv.NewReader(r)
	cr.FieldsPerRecord = -1
	cr.LazyQuotes = true
	return use(cr.Read)
}

func openSheet(f File, use func(next func() ([]string, error)) error) error {
	wb, err := excelize.OpenFile(f.Path, excelize.Options{UnzipSizeLimit: MaxUnzipped, UnzipXMLSizeLimit: 64 << 20})
	if err != nil {
		return fmt.Errorf("%s: %w", f.Name(), err)
	}
	defer wb.Close()
	rows, err := wb.Rows(f.Sheet)
	if err != nil {
		return fmt.Errorf("%s: %w", f.Name(), err)
	}
	defer rows.Close()
	return use(func() ([]string, error) {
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
	limit := MaxRows
	if f.MaxRows > 0 {
		limit = min(limit, f.MaxRows)
	}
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
		if rec = trimRight(rec); len(rec) > MaxColumns {
			return n, fmt.Errorf("%s row %d: %w", f.Name(), row, ErrTooManyColumns)
		}
		if row < header {
			continue
		}
		if row == header {
			cols = make([]string, len(rec))
			for i, c := range rec {
				cols[i] = norm.Text(c)
				if f.ByIndex {
					cols[i] = strconv.Itoa(i)
				}
			}
			continue
		}
		if blank(rec) {
			continue
		}
		if n++; n > limit {
			return n, fmt.Errorf("%s: %w (%d)", f.Name(), ErrTooManyRows, limit)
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

// trimRight drops empty cells at the end of a row (formatted but unused columns).
func trimRight(rec []string) []string {
	for len(rec) > 0 && norm.Text(rec[len(rec)-1]) == "" {
		rec = rec[:len(rec)-1]
	}
	return rec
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

// Peek streams f's raw rows, header included and blank ones kept, until ctx is
// cancelled: enough to show a person what a file looks like.
func Peek(ctx context.Context, f File, out chan<- []string) error {
	send := func(next func() ([]string, error)) error {
		for {
			rec, err := next()
			if errors.Is(err, io.EOF) {
				return nil
			}
			if err != nil {
				return err
			}
			if rec = trimRight(rec); len(rec) > MaxColumns {
				return ErrTooManyColumns
			}
			select {
			case out <- rec:
			case <-ctx.Done():
				return ctx.Err()
			}
		}
	}
	return open(f, send)
}

// Hash is sha256 over each input's name and content, in a fixed order.
func Hash(a Adapter, dir string) (string, error) {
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
