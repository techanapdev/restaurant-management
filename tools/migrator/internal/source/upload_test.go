package source_test

import (
	"archive/zip"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/fake"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
)

func write(t *testing.T, name string, b []byte) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(p, b, 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

// book makes a zip with the given parts; n zero bytes in each.
func book(t *testing.T, parts map[string]int) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "book.xlsx")
	f, err := os.Create(p)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	z := zip.NewWriter(f)
	for name, n := range parts {
		w, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		chunk := make([]byte, 1<<20)
		for ; n > 0; n -= len(chunk) {
			if _, err := w.Write(chunk[:min(n, len(chunk))]); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestCheckUpload(t *testing.T) {
	good, err := fake.Template(t.TempDir(), fake.Options{Seed: 1, Days: 1, BillsPerDay: 1, Members: 2})
	if err != nil {
		t.Fatal(err)
	}
	for name, c := range map[string]struct {
		path string
		ok   bool
	}{
		"workbook":            {good, true},
		"csv":                 {write(t, "a.csv", []byte("ชื่อ,ราคา\nชาเย็น,35\n")), true},
		"empty":               {write(t, "a.csv", nil), false},
		"too big":             {write(t, "a.csv", make([]byte, source.WebFileBytes+1)), false},
		"zip named csv":       {write(t, "a.csv", []byte("PK\x03\x04rest")), false},
		"binary named csv":    {write(t, "a.csv", []byte("ab\x00cd")), false},
		"csv named xlsx":      {write(t, "a.xlsx", []byte("a,b\n1,2\n")), false},
		"zip that is no book": {book(t, map[string]int{"readme.txt": 10}), false},
		"macros":              {book(t, map[string]int{"xl/workbook.xml": 10, "xl/vbaProject.bin": 10}), false},
		"zip bomb":            {book(t, map[string]int{"xl/workbook.xml": 10, "xl/worksheets/sheet1.xml": source.WebUnzipped + 1}), false},
	} {
		t.Run(name, func(t *testing.T) {
			err := source.CheckUpload(c.path)
			var ue *source.UserError
			if c.ok && err != nil || !c.ok && !errors.As(err, &ue) {
				t.Fatalf("got %v", err)
			}
		})
	}
}
