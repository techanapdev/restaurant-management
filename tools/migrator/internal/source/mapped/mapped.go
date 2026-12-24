// Package mapped reads any CSV or workbook once a person has said what each
// sheet holds and which column is which (source mapped-v1).
//
// It only renames columns: each row becomes a template-v1 row and goes through
// the template's own rules, so there is one set of rules for prices, phones and
// so on. It covers menus (with their options in one cell), tables and members;
// branch prices and sales need our template or a source with its own adapter.
//
// Most exports have no id column, so a missing id is made from what identifies
// the row (dish in its category, table at its branch, phone). The same file
// read again then updates the same rows.
package mapped

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/norm"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/template"
)

const Name = "mapped-v1"

// Fields a sheet of each kind can have; those in Required must have a column.
var Fields = map[string][]string{
	"items":   {"name", "price", "category", "key", "sku", "description", "available", "options"},
	"members": {"phone", "name", "points", "key", "consent_at"},
	"tables":  {"label", "branch", "zone", "seats", "key"},
}

var Required = map[string][]string{"items": {"name", "price"}, "members": {"phone"}, "tables": {"label"}}

type Adapter struct {
	sheets map[string]mapping.Sheet // by source.File name
	order  []mapping.Sheet
}

// New checks the person's choices; Parse can then rely on them.
func New(m *mapping.Mapping) (*Adapter, error) {
	a := &Adapter{sheets: map[string]mapping.Sheet{}}
	for _, s := range m.Sheets {
		if s.Kind == "" {
			continue
		}
		fields, ok := Fields[s.Kind]
		if !ok {
			return nil, fmt.Errorf("mapping: unknown kind %q", s.Kind)
		}
		for f, col := range s.Columns {
			if !slices.Contains(fields, f) || col < 0 || col >= source.MaxColumns {
				return nil, fmt.Errorf("mapping: bad column for %q", f)
			}
		}
		for _, f := range Required[s.Kind] {
			if _, ok := s.Columns[f]; !ok {
				return nil, &source.UserError{Message: "ยังเลือกคอลัมน์ที่จำเป็นไม่ครบ"}
			}
		}
		if _, ok := s.Columns["branch"]; s.Kind == "tables" && !ok && s.Branch == "" {
			return nil, &source.UserError{Message: "เลือกสาขาของโต๊ะ หรือคอลัมน์ที่บอกสาขา"}
		}
		name := file(".", s).Name()
		if _, dup := a.sheets[name]; dup {
			return nil, fmt.Errorf("mapping: sheet listed twice")
		}
		a.sheets[name] = s
		a.order = append(a.order, s)
	}
	if len(a.order) == 0 {
		return nil, &source.UserError{Message: "ยังไม่ได้เลือกว่าไฟล์นี้มีข้อมูลอะไร"}
	}
	return a, nil
}

// file never leaves dir: only the base name of what the mapping says is used.
func file(dir string, s mapping.Sheet) source.File {
	return source.File{Path: filepath.Join(dir, filepath.Base(s.File)), Sheet: s.Sheet, Kind: s.Kind,
		HeaderRow: max(s.HeaderRow, 1), ByIndex: true}
}

func (*Adapter) Name() string { return Name }

func (a *Adapter) Files(dir string) ([]source.File, error) {
	var files []source.File
	for _, s := range a.order {
		files = append(files, file(dir, s))
	}
	return files, nil
}

func (a *Adapter) Parse(r source.RawRow) ([]source.Part, []canon.Issue) {
	s := a.sheets[r.File]
	cells := map[string]string{}
	for field, col := range s.Columns {
		cells[field] = r.Cells[strconv.Itoa(col)]
	}
	r.Cells = cells
	key := r.Get("key")
	var parts []source.Part
	switch s.Kind {
	case "items":
		if key == "" && r.Get("name") != "" {
			key = "name:" + r.Get("category") + "/" + r.Get("name")
		}
		if cat := r.Get("category"); cat != "" {
			cells["category_key"] = "cat:" + cat
			parts = append(parts, canon.Category{Ref: r.Ref(), Key: "cat:" + cat, Name: cat})
		}
	case "members":
		// Not the phone itself: keys end up in reports.
		if p, err := norm.Phone(r.Get("phone")); key == "" && err == nil {
			h := sha256.Sum256([]byte(p))
			key = "tel:" + hex.EncodeToString(h[:12])
		}
		if key == "" {
			return nil, []canon.Issue{source.Issue(r, canon.Error, canon.Members, "", "เบอร์โทรไม่ถูกต้อง")}
		}
	case "tables":
		cells["branch_code"] = cmp.Or(r.Get("branch"), s.Branch)
		if key == "" && r.Get("label") != "" {
			key = "table:" + cells["branch_code"] + "/" + r.Get("label")
		}
	}
	cells["key"] = key
	raw := cells["options"]
	p, issues := template.Adapter{}.Parse(r)
	if len(p) == 0 {
		return nil, issues
	}
	parts = append(parts, p...)
	if s.Kind == "items" {
		opts, err := options(raw, r.Ref(), key)
		if err != nil {
			issues = append(issues, source.Issue(r, canon.Warning, canon.Items, key, "นำเข้าเมนูโดยไม่มีตัวเลือก: "+err.Error()))
		}
		parts = append(parts, opts...)
	}
	return parts, issues
}

func (a *Adapter) NewCollector(m *mapping.Mapping) source.Collector {
	ours := map[string]bool{}
	for _, s := range a.order {
		if s.Branch != "" {
			ours[s.Branch] = true
		}
	}
	return &collector{Collector: template.Adapter{}.NewCollector(m), m: m, ours: ours}
}

type collector struct {
	source.Collector
	m    *mapping.Mapping
	ours map[string]bool // codes picked for a whole sheet: already our branch codes
}

func (c *collector) Finish() (*canon.Dataset, []canon.Issue, mapping.Missing) {
	ds, issues, miss := c.Collector.Finish()

	// A category appears on every one of its dishes: keep the first.
	ds.Categories = first(ds.Categories, func(x canon.Category) (string, canon.Ref) { return x.Key, x.Ref })
	for i := range ds.Categories {
		ds.Categories[i].Sort = i + 1
	}

	ds.Groups = first(ds.Groups, func(x canon.ModifierGroup) (string, canon.Ref) { return x.Key, x.Ref })
	ds.Options = first(ds.Options, func(x canon.ModifierOption) (string, canon.Ref) { return x.Key, x.Ref })

	// A key made from the row says nothing to a person: name what repeats instead.
	ds.Items = once(ds.Items, func(x canon.Item) (string, canon.Ref) { return x.Key, x.Ref }, "name:", canon.Items,
		canon.Error, "ชื่อเมนูซ้ำในหมวดเดียวกัน นำเข้าเฉพาะแถวแรก", &issues)
	ds.Members = once(ds.Members, func(x canon.Member) (string, canon.Ref) { return x.Key, x.Ref }, "tel:", canon.Members,
		canon.Warning, "เบอร์ซ้ำกับแถวก่อนหน้า นำเข้าเฉพาะคนแรก (แต้มไม่ได้รวม)", &issues)
	ds.Tables = once(ds.Tables, func(x canon.Table) (string, canon.Ref) { return x.Key, x.Ref }, "table:", canon.Tables,
		canon.Error, "ชื่อโต๊ะซ้ำในสาขาเดียวกัน นำเข้าเฉพาะแถวแรก", &issues)

	missing := map[string]bool{}
	ds.Tables = slices.DeleteFunc(ds.Tables, func(t canon.Table) bool {
		code := c.m.Branches[t.Branch]
		if code == "" && !c.ours[t.Branch] {
			missing[t.Branch] = true
		}
		return code == mapping.Skip
	})
	for i := range ds.Tables {
		ds.Tables[i].Branch = cmp.Or(c.m.Branches[ds.Tables[i].Branch], ds.Tables[i].Branch)
	}
	for b := range missing {
		miss.Branches = append(miss.Branches, b)
	}
	slices.Sort(miss.Branches)
	return ds, issues, miss
}

// once keeps the first row (in file order) of every made-up key.
func once[T any](xs []T, id func(T) (string, canon.Ref), prefix, entity string, level canon.Level, reason string, out *[]canon.Issue) []T {
	slices.SortStableFunc(xs, func(a, b T) int {
		_, ra := id(a)
		_, rb := id(b)
		return cmp.Or(cmp.Compare(ra.File, rb.File), cmp.Compare(ra.Row, rb.Row))
	})
	seen := map[string]bool{}
	return slices.DeleteFunc(xs, func(x T) bool {
		k, ref := id(x)
		dup := strings.HasPrefix(k, prefix) && seen[k]
		seen[k] = true
		if dup {
			*out = append(*out, canon.Issue{Level: level, Entity: entity, File: ref.File, Row: ref.Row, Reason: reason})
		}
		return dup
	})
}
