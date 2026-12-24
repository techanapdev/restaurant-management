// Package template reads template-v1: our own workbook that the setup team or
// the shop fills in when the old POS cannot export (or for paper menus).
//
// One sheet per kind of data. Row 1 holds Thai column titles for people, row 2
// the column keys the reader uses, data starts on row 3. Columns may be in any
// order; unknown columns are ignored.
package template

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/xuri/excelize/v2"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/norm"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
)

// Sheet describes one sheet: its name, kind, and columns (key, Thai title).
type Sheet struct {
	Name    string
	Kind    string
	Columns [][2]string
}

// Sheets is template-v1. The generator writes the same layout.
var Sheets = []Sheet{
	{"หมวด", "categories", [][2]string{{"key", "รหัสหมวด"}, {"name", "ชื่อหมวด"}, {"sort", "ลำดับ"}}},
	{"เมนู", "items", [][2]string{{"key", "รหัสเมนู"}, {"category_key", "รหัสหมวด"}, {"name", "ชื่อเมนู"},
		{"description", "คำอธิบาย"}, {"sku", "SKU"}, {"price", "ราคา (บาท)"}, {"available", "ขายอยู่ (Y/N)"}}},
	{"ราคาสาขา", "branch_prices", [][2]string{{"item_key", "รหัสเมนู"}, {"branch_code", "รหัสสาขา"},
		{"price", "ราคาสาขานี้ (บาท)"}, {"available", "ขายที่สาขานี้ (Y/N)"}}},
	{"กลุ่มตัวเลือก", "modifier_groups", [][2]string{{"key", "รหัสกลุ่ม"}, {"name", "ชื่อกลุ่ม"},
		{"min", "เลือกอย่างน้อย"}, {"max", "เลือกได้สูงสุด"}}},
	{"ตัวเลือก", "modifier_options", [][2]string{{"key", "รหัสตัวเลือก"}, {"group_key", "รหัสกลุ่ม"},
		{"name", "ชื่อตัวเลือก"}, {"price_delta", "ราคาเพิ่ม (บาท)"}}},
	{"เมนู-ตัวเลือก", "item_modifiers", [][2]string{{"item_key", "รหัสเมนู"}, {"group_key", "รหัสกลุ่ม"}}},
	{"โต๊ะ", "tables", [][2]string{{"key", "รหัสโต๊ะ"}, {"branch_code", "รหัสสาขา"}, {"label", "ชื่อโต๊ะ"},
		{"zone", "โซน"}, {"seats", "ที่นั่ง"}}},
	{"สมาชิก", "members", [][2]string{{"key", "รหัสสมาชิก"}, {"name", "ชื่อ"}, {"phone", "เบอร์โทร"},
		{"points", "แต้มคงเหลือ"}, {"consent_at", "วันที่ยินยอมรับข่าวสาร"}}},
}

type Adapter struct{}

func (Adapter) Name() string { return "template-v1" }

// Files finds the one workbook in dir and lists the sheets it has.
func (Adapter) Files(dir string) ([]source.File, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var book string
	for _, e := range entries {
		if strings.HasSuffix(strings.ToLower(e.Name()), ".xlsx") && !strings.HasPrefix(e.Name(), "~$") {
			if book != "" {
				return nil, fmt.Errorf("more than one .xlsx in %s: put one workbook per run", dir)
			}
			book = filepath.Join(dir, e.Name())
		}
	}
	if book == "" {
		return nil, fmt.Errorf("no .xlsx workbook in %s", dir)
	}
	wb, err := excelize.OpenFile(book, excelize.Options{UnzipSizeLimit: source.MaxUnzipped})
	if err != nil {
		return nil, err
	}
	have := wb.GetSheetList()
	_ = wb.Close()
	var files []source.File
	for _, s := range Sheets {
		if slices.Contains(have, s.Name) {
			files = append(files, source.File{Path: book, Sheet: s.Name, Kind: s.Kind, HeaderRow: 2})
		}
	}
	return files, nil
}

func (Adapter) Parse(r source.RawRow) ([]source.Part, []canon.Issue) {
	bad := func(entity, key, reason string) ([]source.Part, []canon.Issue) {
		return nil, []canon.Issue{source.Issue(r, canon.Error, entity, key, reason)}
	}
	key := r.Get("key")
	switch r.Kind {
	case "categories":
		if key == "" || r.Get("name") == "" {
			return bad(canon.Categories, key, "ไม่มีรหัสหรือชื่อหมวด")
		}
		sort, _ := norm.Int(r.Get("sort"))
		return []source.Part{canon.Category{Ref: r.Ref(), Key: key, Name: r.Get("name"), Sort: sort}}, nil

	case "items":
		if key == "" {
			return bad(canon.Items, key, "ไม่มีรหัสเมนู")
		}
		if r.Get("name") == "" {
			return bad(canon.Items, key, "ไม่มีชื่อเมนู")
		}
		price, err := norm.Satang(r.Get("price"))
		if err != nil {
			return bad(canon.Items, key, "ราคาอ่านเป็นตัวเลขไม่ได้: "+r.Get("price"))
		}
		if price < 0 {
			return bad(canon.Items, key, "ราคาติดลบ")
		}
		return []source.Part{canon.Item{Ref: r.Ref(), Key: key, CategoryKey: r.Get("category_key"), Name: r.Get("name"),
			Description: r.Get("description"), SKU: r.Get("sku"), Price: price, Available: norm.Bool(r.Get("available"), true),
			Sort: r.Row}}, nil

	case "branch_prices":
		item, branch := r.Get("item_key"), r.Get("branch_code")
		if item == "" || branch == "" {
			return bad(canon.Items, item, "ราคาสาขาต้องมีรหัสเมนูและรหัสสาขา")
		}
		bp := canon.BranchPrice{Ref: r.Ref(), ItemKey: item, Branch: branch}
		if s := r.Get("price"); s != "" {
			p, err := norm.Satang(s)
			if err != nil || p < 0 {
				return bad(canon.Items, item, "ราคาสาขาไม่ถูกต้อง: "+s)
			}
			bp.Price = &p
		}
		if s := r.Get("available"); s != "" {
			a := norm.Bool(s, true)
			bp.Available = &a
		}
		return []source.Part{bp}, nil

	case "modifier_groups":
		if key == "" || r.Get("name") == "" {
			return bad(canon.Modifiers, key, "ไม่มีรหัสหรือชื่อกลุ่มตัวเลือก")
		}
		lo, err1 := norm.Int(r.Get("min"))
		hi, err2 := norm.Int(r.Get("max"))
		if err1 != nil {
			lo = 0
		}
		if err2 != nil {
			hi = 1
		}
		if lo < 0 || hi < 1 || lo > hi {
			return bad(canon.Modifiers, key, fmt.Sprintf("จำนวนเลือกไม่ถูกต้อง (%d–%d)", lo, hi))
		}
		return []source.Part{canon.ModifierGroup{Ref: r.Ref(), Key: key, Name: r.Get("name"), Min: lo, Max: hi, Sort: r.Row}}, nil

	case "modifier_options":
		if key == "" || r.Get("group_key") == "" || r.Get("name") == "" {
			return bad(canon.Modifiers, key, "ตัวเลือกต้องมีรหัส กลุ่ม และชื่อ")
		}
		var delta int64
		if s := r.Get("price_delta"); s != "" {
			d, err := norm.Satang(s)
			if err != nil {
				return bad(canon.Modifiers, key, "ราคาเพิ่มไม่ถูกต้อง: "+s)
			}
			delta = d
		}
		return []source.Part{canon.ModifierOption{Ref: r.Ref(), Key: key, GroupKey: r.Get("group_key"), Name: r.Get("name"),
			Delta: delta, Sort: r.Row}}, nil

	case "item_modifiers":
		if r.Get("item_key") == "" || r.Get("group_key") == "" {
			return bad(canon.Items, r.Get("item_key"), "ต้องมีรหัสเมนูและรหัสกลุ่ม")
		}
		return []source.Part{canon.ItemModifier{ItemKey: r.Get("item_key"), GroupKey: r.Get("group_key"), Sort: r.Row}}, nil

	case "tables":
		if key == "" || r.Get("label") == "" || r.Get("branch_code") == "" {
			return bad(canon.Tables, key, "โต๊ะต้องมีรหัส สาขา และชื่อ")
		}
		seats := 4
		if s := r.Get("seats"); s != "" {
			n, err := norm.Int(s)
			if err != nil || n <= 0 || n > 100 {
				return bad(canon.Tables, key, "จำนวนที่นั่งไม่ถูกต้อง: "+s)
			}
			seats = n
		}
		return []source.Part{canon.Table{Ref: r.Ref(), Key: key, Branch: r.Get("branch_code"), Label: r.Get("label"),
			Zone: r.Get("zone"), Seats: seats}}, nil

	case "members":
		if key == "" {
			return bad(canon.Members, key, "ไม่มีรหัสสมาชิก")
		}
		phone, err := norm.Phone(r.Get("phone"))
		if err != nil {
			return bad(canon.Members, key, "เบอร์โทรไม่ถูกต้อง")
		}
		points := 0
		if s := r.Get("points"); s != "" {
			n, err := norm.Int(s)
			if err != nil || n < 0 {
				return bad(canon.Members, key, "แต้มไม่ถูกต้อง")
			}
			points = n
		}
		m := canon.Member{Ref: r.Ref(), Key: key, Name: r.Get("name"), Phone: phone, Points: points}
		if s := r.Get("consent_at"); s != "" {
			t, err := norm.Time(s)
			if err != nil {
				return nil, []canon.Issue{source.Issue(r, canon.Warning, canon.Members, key, "วันที่ยินยอมอ่านไม่ได้ จึงถือว่ายังไม่ยินยอม")}
			}
			m.ConsentAt = &t
		}
		return []source.Part{m}, nil
	}
	return nil, nil
}

func (Adapter) NewCollector(*mapping.Mapping) source.Collector {
	return &collector{ds: &canon.Dataset{}}
}

type collector struct{ ds *canon.Dataset }

func (c *collector) Add(p source.Part) {
	switch v := p.(type) {
	case canon.Category:
		c.ds.Categories = append(c.ds.Categories, v)
	case canon.Item:
		c.ds.Items = append(c.ds.Items, v)
	case canon.BranchPrice:
		c.ds.Prices = append(c.ds.Prices, v)
	case canon.ModifierGroup:
		c.ds.Groups = append(c.ds.Groups, v)
	case canon.ModifierOption:
		c.ds.Options = append(c.ds.Options, v)
	case canon.ItemModifier:
		c.ds.ItemModifiers = append(c.ds.ItemModifiers, v)
	case canon.Table:
		c.ds.Tables = append(c.ds.Tables, v)
	case canon.Member:
		c.ds.Members = append(c.ds.Members, v)
	}
}

func (c *collector) Finish() (*canon.Dataset, []canon.Issue, mapping.Missing) {
	return c.ds, nil, mapping.Missing{}
}

// WriteBlank writes the empty workbook people fill in: titles for them on row 1,
// the keys we read on row 2 (greyed out), data from row 3. The import screen
// offers this file, so it always has the layout Parse expects.
func WriteBlank(path string) error {
	wb := excelize.NewFile()
	defer wb.Close()
	head, err := wb.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}})
	if err != nil {
		return err
	}
	keys, err := wb.NewStyle(&excelize.Style{Font: &excelize.Font{Color: "999999", Size: 9}})
	if err != nil {
		return err
	}
	text, err := wb.NewStyle(&excelize.Style{NumFmt: 49}) // as text: keeps the 0 a phone starts with
	if err != nil {
		return err
	}
	for i, s := range Sheets {
		if i == 0 {
			err = wb.SetSheetName("Sheet1", s.Name)
		} else {
			_, err = wb.NewSheet(s.Name)
		}
		if err != nil {
			return err
		}
		last, _ := excelize.ColumnNumberToName(len(s.Columns))
		for c, col := range s.Columns {
			for r, v := range []string{col[1], col[0]} {
				cell, _ := excelize.CoordinatesToCellName(c+1, r+1)
				if err := wb.SetCellStr(s.Name, cell, v); err != nil {
					return err
				}
			}
		}
		if err := errors.Join(
			wb.SetColStyle(s.Name, "A:"+last, text), wb.SetColWidth(s.Name, "A", last, 20),
			wb.SetCellStyle(s.Name, "A1", last+"1", head), wb.SetCellStyle(s.Name, "A2", last+"2", keys),
			wb.SetPanes(s.Name, &excelize.Panes{Freeze: true, YSplit: 2, TopLeftCell: "A3", ActivePane: "bottomLeft"})); err != nil {
			return err
		}
	}
	return wb.SaveAs(path)
}
