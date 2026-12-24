package mapped_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/pipeline"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/mapped"
)

const menu = "รายงานเมนู,,,\nชื่อสินค้า,ราคาขาย,หมวดหมู่,บาร์โค้ด\nชาเย็น,35,เครื่องดื่ม,111\nกาแฟ,40,เครื่องดื่ม,\nข้าวผัด,ฟรี,อาหาร,\n\"=HYPERLINK(\"\"x\"\")\",50,อาหาร,\n"

func dir(t *testing.T) string {
	t.Helper()
	d := t.TempDir()
	if err := os.WriteFile(filepath.Join(d, "1.csv"), []byte(menu), 0o600); err != nil {
		t.Fatal(err)
	}
	wb := excelize.NewFile()
	defer wb.Close()
	_ = wb.SetSheetName("Sheet1", "ลูกค้า")
	_, _ = wb.NewSheet("ผังโต๊ะ")
	for i, r := range [][]any{{"ชื่อลูกค้า", "เบอร์โทร", "แต้ม"}, {"ทดสอบ หนึ่ง", "081-234-5678", 10}, {"ทดสอบ สอง", "0812345678", 5}, {"ทดสอบ สาม", "123", 5}} {
		c, _ := excelize.CoordinatesToCellName(1, i+1)
		_ = wb.SetSheetRow("ลูกค้า", c, &r)
	}
	for i, r := range [][]any{{"โต๊ะ", "สาขา", "ที่นั่ง"}, {"A1", "สยาม", 4}, {"A1", "อารีย์", 2}, {"B1", "ปิดแล้ว", 2}} {
		c, _ := excelize.CoordinatesToCellName(1, i+1)
		_ = wb.SetSheetRow("ผังโต๊ะ", c, &r)
	}
	if err := wb.SaveAs(filepath.Join(d, "2.xlsx")); err != nil {
		t.Fatal(err)
	}
	return d
}

func TestGuessThenRead(t *testing.T) {
	d := dir(t)
	found, err := mapped.Inspect(context.Background(), d, []string{"1.csv", "2.xlsx"})
	if err != nil {
		t.Fatal(err)
	}
	if len(found) != 3 {
		t.Fatalf("found %d sheets", len(found))
	}
	m := mapping.Empty()
	for i, want := range []struct {
		kind   string
		header int
		cols   map[string]int
	}{
		{"items", 2, map[string]int{"name": 0, "price": 1, "category": 2, "sku": 3}},
		{"members", 1, map[string]int{"name": 0, "phone": 1, "points": 2}},
		{"tables", 1, map[string]int{"label": 0, "branch": 1, "seats": 2}},
	} {
		f := found[i]
		if f.Kind != want.kind || f.HeaderRow != want.header || len(f.Columns) != len(want.cols) {
			t.Errorf("sheet %d guessed as %s, row %d, %v", i, f.Kind, f.HeaderRow, f.Columns)
		}
		for k, v := range want.cols {
			if got, ok := f.Columns[k]; !ok || got != v {
				t.Errorf("sheet %d: %s is column %d, want %d", i, k, got, v)
			}
		}
		m.Sheets = append(m.Sheets, f.Sheet)
	}

	read := func() *pipeline.Result {
		a, err := mapped.New(m)
		if err != nil {
			t.Fatal(err)
		}
		res, err := pipeline.Run(context.Background(), a, d, m, pipeline.Options{MaxRows: 100})
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	res := read()
	if len(res.Missing.Branches) != 3 {
		t.Fatalf("branches to choose: %v", res.Missing.Branches)
	}
	m.Branches = map[string]string{"สยาม": "SIAM", "อารีย์": "ARI", "ปิดแล้ว": "-"}
	res = read()
	ds := res.Data
	if len(res.Missing.Branches) != 0 || len(ds.Items) != 3 || len(ds.Categories) != 2 || len(ds.Members) != 1 || len(ds.Tables) != 2 {
		t.Fatalf("missing %v, items %d, categories %d, members %d, tables %d", res.Missing, len(ds.Items), len(ds.Categories), len(ds.Members), len(ds.Tables))
	}
	if ds.Items[0].Price != 3500 || ds.Items[0].CategoryKey != "cat:เครื่องดื่ม" || ds.Items[2].Name != `=HYPERLINK("x")` {
		t.Errorf("items: %+v", ds.Items)
	}
	for _, is := range res.Issues {
		if strings.Contains(is.Key+is.Reason, "0812345678") || strings.Contains(is.Key, "+66") {
			t.Errorf("a phone in a problem: %+v", is)
		}
	}
	// The same file again gives the same keys, so nothing is brought in twice.
	again := read().Data
	if again.Items[0].Key != ds.Items[0].Key || again.Members[0].Key != ds.Members[0].Key || again.Tables[0].Key != ds.Tables[0].Key {
		t.Error("keys changed between reads")
	}
}

func TestChoicesAreChecked(t *testing.T) {
	for name, s := range map[string]mapping.Sheet{
		"nothing chosen":  {File: "1.csv"},
		"no price column": {File: "1.csv", Kind: "items", Columns: map[string]int{"name": 0}},
		"unknown field":   {File: "1.csv", Kind: "items", Columns: map[string]int{"name": 0, "price": 1, "tenant_id": 2}},
		"unknown kind":    {File: "1.csv", Kind: "sales"},
		"bad column":      {File: "1.csv", Kind: "items", Columns: map[string]int{"name": 0, "price": -1}},
		"no branch":       {File: "1.csv", Kind: "tables", Columns: map[string]int{"label": 0}},
	} {
		if _, err := mapped.New(&mapping.Mapping{Sheets: []mapping.Sheet{s}}); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	a, err := mapped.New(&mapping.Mapping{Sheets: []mapping.Sheet{{File: "../../etc/passwd", Kind: "members", Columns: map[string]int{"phone": 0}}}})
	if err != nil {
		t.Fatal(err)
	}
	if f, _ := a.Files("/work"); f[0].Path != "/work/passwd" {
		t.Errorf("left the folder: %s", f[0].Path)
	}
}

func TestLimits(t *testing.T) {
	d := t.TempDir()
	put := func(s string) {
		if err := os.WriteFile(filepath.Join(d, "1.csv"), []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	m := &mapping.Mapping{Sheets: []mapping.Sheet{{File: "1.csv", Kind: "items", Columns: map[string]int{"name": 0, "price": 1}}}}
	run := func() error {
		a, err := mapped.New(m)
		if err != nil {
			t.Fatal(err)
		}
		_, err = pipeline.Run(context.Background(), a, d, m, pipeline.Options{MaxRows: 3})
		return err
	}
	put("name,price\n" + strings.Repeat("a,1\n", 4))
	if err := run(); !errors.Is(err, source.ErrTooManyRows) {
		t.Errorf("rows: %v", err)
	}
	put(strings.Repeat("x,", source.MaxColumns+1) + "x\n")
	if err := run(); !errors.Is(err, source.ErrTooManyColumns) {
		t.Errorf("columns: %v", err)
	}
	put("name,price" + strings.Repeat(",", 5000) + "\na,1\n")
	if err := run(); err != nil {
		t.Errorf("empty columns at the end are fine: %v", err)
	}
}
