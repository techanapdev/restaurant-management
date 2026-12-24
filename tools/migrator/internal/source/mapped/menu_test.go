package mapped_test

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/pipeline"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/mapped"
)

const spice = "ความเผ็ด*: ไม่เผ็ด, เผ็ดน้อย, เผ็ดมาก; ท็อปปิ้ง: ไข่ดาว +10, ไข่เจียว +15 บาท"

// The file the website hands out, filled in, is read without anyone matching columns.
// After changing MenuHeader: migrate template --menu --out ../../apps/web/public/menu-template.xlsx
func TestShopMadeMenu(t *testing.T) {
	d := t.TempDir()
	wb, err := excelize.OpenFile(filepath.Join("..", "..", "..", "..", "..", "apps", "web", "public", "menu-template.xlsx"))
	if err != nil {
		t.Fatal(err)
	}
	defer wb.Close()
	if rows, _ := wb.GetRows("เมนู"); len(rows) != 1 || !slices.Equal(rows[0], mapped.MenuHeader) {
		t.Fatalf("published file: %v", rows)
	}
	for i, r := range [][]any{
		{"จานเดียว", "กะเพรา", 65, spice, "", ""},
		{"จานเดียว", "ผัดซีอิ๊ว", 60, strings.ReplaceAll(spice, "; ", "\n"), "เส้นใหญ่", "N"},
		{"จานเดียว", "ข้าวไข่เจียว", 45, "หมูสับ +10, แหนม +10", "", ""},
		{"เครื่องดื่ม", "ชาเย็น", 40, "ขนาด*: แก้ว, เหยือก +สี่สิบ", "", ""},
		{"เครื่องดื่ม", "น้ำเปล่า", 15},
	} {
		c, _ := excelize.CoordinatesToCellName(1, i+2)
		_ = wb.SetSheetRow("เมนู", c, &r)
	}
	if err := wb.SaveAs(filepath.Join(d, "1.xlsx")); err != nil {
		t.Fatal(err)
	}

	res := readAll(t, d, "1.xlsx", len(mapped.MenuHeader))
	ds := res.Data
	if len(ds.Items) != 5 || len(ds.Categories) != 2 {
		t.Fatalf("items %d, categories %d", len(ds.Items), len(ds.Categories))
	}
	if ds.Items[1].Available || !ds.Items[0].Available || ds.Items[1].Description != "เส้นใหญ่" {
		t.Errorf("items: %+v", ds.Items[:2])
	}
	// Two dishes share the first two groups; the third dish has an unnamed list.
	if len(ds.Groups) != 3 || len(ds.Options) != 7 || len(ds.ItemModifiers) != 5 {
		t.Fatalf("groups %d, options %d, links %d", len(ds.Groups), len(ds.Options), len(ds.ItemModifiers))
	}
	must, top, extra := ds.Groups[0], ds.Groups[1], ds.Groups[2]
	if must.Name != "ความเผ็ด" || must.Min != 1 || must.Max != 1 || top.Min != 0 || top.Max != 2 || extra.Name != "เพิ่มเติม" {
		t.Errorf("groups: %+v", ds.Groups)
	}
	for _, o := range ds.Options {
		if o.Name == "ไข่เจียว" && (o.Delta != 1500 || o.GroupKey != top.Key) {
			t.Errorf("option: %+v", o)
		}
	}
	// A price nobody can read: the dish comes in, without options, and the list says so.
	if len(res.Issues) != 1 || res.Issues[0].Level != canon.Warning || !strings.Contains(res.Issues[0].Reason, "ไม่ใช่ตัวเลข") {
		t.Errorf("issues: %+v", res.Issues)
	}
}

func TestSameGroupNameDifferentPrices(t *testing.T) {
	d := t.TempDir()
	csv := "ชื่อเมนู,ราคา,ตัวเลือก\nลาเต้,60,\"ขนาด*: เล็ก, ใหญ่ +10\"\nมอคค่า,65,\"ขนาด*: เล็ก, ใหญ่ +15\"\nชา,40,: a\nนม,40,ขนาด:\nโกโก้,50,\"ก: x, x\"\n"
	if err := os.WriteFile(filepath.Join(d, "1.csv"), []byte(csv), 0o600); err != nil {
		t.Fatal(err)
	}
	res := readAll(t, d, "1.csv", 3)
	if len(res.Data.Groups) != 2 || len(res.Data.Options) != 4 || len(res.Data.Items) != 5 || len(res.Issues) != 3 {
		t.Errorf("groups %+v, issues %+v", res.Data.Groups, res.Issues)
	}
}

func readAll(t *testing.T, d, name string, columns int) *pipeline.Result {
	t.Helper()
	found, err := mapped.Inspect(context.Background(), d, []string{name})
	if err != nil {
		t.Fatal(err)
	}
	if len(found) != 1 || found[0].Kind != "items" || len(found[0].Columns) != columns {
		t.Fatalf("found %+v", found)
	}
	m := mapping.Empty()
	m.Sheets = []mapping.Sheet{found[0].Sheet}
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
