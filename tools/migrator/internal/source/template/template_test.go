package template_test

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/template"
)

// The workbook the import screen hands out must be the layout we read.
// After changing Sheets: migrate template --out ../../apps/web/public/import-template.xlsx
func TestPublishedTemplateMatches(t *testing.T) {
	path := filepath.Join("..", "..", "..", "..", "..", "apps", "web", "public", "import-template.xlsx")
	if _, err := os.Stat(path); err != nil {
		t.Fatal(err)
	}
	wb, err := excelize.OpenFile(path)
	if err != nil {
		t.Fatal(err)
	}
	defer wb.Close()
	for _, s := range template.Sheets {
		rows, err := wb.GetRows(s.Name)
		if err != nil || len(rows) != 2 {
			t.Fatalf("%s: %d rows, %v", s.Name, len(rows), err)
		}
		var titles, keys []string
		for _, c := range s.Columns {
			keys, titles = append(keys, c[0]), append(titles, c[1])
		}
		if !slices.Equal(rows[0], titles) || !slices.Equal(rows[1], keys) {
			t.Errorf("%s: %v", s.Name, rows)
		}
	}
}
