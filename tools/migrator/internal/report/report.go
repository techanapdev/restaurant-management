// Package report writes what a run found: summary.json (counts, timings, what
// the database would do) and rejected.csv (rows that need fixing, by file and
// row). Neither holds names, phones or emails; rows are referred to by file,
// row number and source key.
package report

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/norm"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/pipeline"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/store"
)

type Counts struct {
	Errors   int `json:"errors"`
	Warnings int `json:"warnings"`
}

type Summary struct {
	Run                   string                  `json:"run"`
	Source                string                  `json:"source"`
	Mode                  string                  `json:"mode"` // plan | apply
	FileHash              string                  `json:"file_hash"`
	Read                  pipeline.Stats          `json:"read"`
	Staged                map[string]int          `json:"staged_rows"`
	Issues                map[string]Counts       `json:"issues"`
	Database              map[string]store.Result `json:"database"`
	MembersWithoutConsent int                     `json:"members_without_consent"`
	Timings               map[string]string       `json:"timings"`
}

func NewSummary(run, src, mode, hash string, res *pipeline.Result) *Summary {
	s := &Summary{Run: run, Source: src, Mode: mode, FileHash: hash, Read: res.Stats, Staged: map[string]int{},
		Issues: map[string]Counts{}, Database: map[string]store.Result{}, Timings: map[string]string{}}
	for _, e := range canon.Order {
		s.Staged[e] = res.Data.Rows(e)
	}
	for _, is := range res.Issues {
		c := s.Issues[is.Entity]
		if is.Level == canon.Error {
			c.Errors++
		} else {
			c.Warnings++
		}
		s.Issues[is.Entity] = c
	}
	for _, m := range res.Data.Members {
		if m.ConsentAt == nil {
			s.MembersWithoutConsent++
		}
	}
	return s
}

// Write saves summary.json and rejected.csv in dir.
func Write(dir string, s *Summary, issues []canon.Issue) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, "summary.json"), b, 0o600); err != nil {
		return err
	}
	f, err := os.OpenFile(filepath.Join(dir, "rejected.csv"), os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	_, _ = f.Write([]byte{0xEF, 0xBB, 0xBF}) // so Excel opens Thai text as UTF-8
	w := csv.NewWriter(f)
	_ = w.Write([]string{"ระดับ", "ข้อมูล", "ไฟล์", "แถว", "รหัสต้นทาง", "เหตุผล"})
	row := func(level, entity, file string, n int, key, reason string) {
		rs := ""
		if n > 0 {
			rs = strconv.Itoa(n)
		}
		_ = w.Write([]string{level, entity, norm.CellSafe(file), rs, norm.CellSafe(key), norm.CellSafe(reason)})
	}
	for _, is := range issues {
		row(string(is.Level), is.Entity, is.File, is.Row, is.Key, is.Reason)
	}
	for _, e := range canon.Order {
		for _, rj := range s.Database[e].Rejects {
			row("error", e, "database", 0, rj.Key, rj.Reason)
		}
	}
	w.Flush()
	return w.Error()
}

// Line prints one entity's database result for the terminal.
func Line(e string, r store.Result) string {
	if r.Skipped {
		return fmt.Sprintf("  %-10s already applied (skipped)", e)
	}
	return fmt.Sprintf("  %-10s created %6d  updated %5d  unchanged %6d  kept edits %3d  rejected %4d",
		e, r.Created, r.Updated, r.Unchanged, r.KeptEdits, r.Rejected)
}
